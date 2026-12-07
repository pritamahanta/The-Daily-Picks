import { useEffect, useState } from 'react'
import ForwardingAddress from './ForwardingAddress.jsx'
import ReceiptReview from './ReceiptReview.jsx'
import { listReceipts } from './receiptsApi.js'

const PAGE_SIZE = 10
const statusLabels = {
  received: 'Received',
  needs_review: 'Needs review',
  imported: 'Imported',
}
const receivedAtFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function ReceiptList({ accessToken, pendingOnly, onPurchaseImported }) {
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const [reviewId, setReviewId] = useState(null)
  const [importMessage, setImportMessage] = useState('')
  const requestKey = `${offset}:${attempt}`
  const current = result?.requestKey === requestKey ? result : null
  const rows = current?.rows

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await listReceipts(accessToken, {
          limit: PAGE_SIZE + 1,
          offset,
          pendingOnly,
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setResult({ requestKey, error: 'Sign in again to see your receipts.' })
          return
        }
        if (!response.ok) throw new Error('Receipt list failed')

        const receipts = await response.json()
        if (!controller.signal.aborted) setResult({ requestKey, rows: receipts })
      } catch {
        if (!controller.signal.aborted) {
          setResult({ requestKey, error: 'Could not load your receipts.' })
        }
      }
    }

    load()
    return () => controller.abort()
  }, [accessToken, offset, pendingOnly, requestKey])

  function refresh() {
    setOffset(0)
    setAttempt((previous) => previous + 1)
  }

  function closeReview() {
    setReviewId(null)
    setAttempt((previous) => previous + 1)
  }

  const emptyMessage = pendingOnly ? 'No receipts waiting for review.' : 'No receipts received yet.'

  return (
    <div className="mt-4 text-sm">
      {!reviewId && (
        <button type="button" className="underline underline-offset-4" onClick={refresh}>Refresh inbox</button>
      )}
      {importMessage && <p role="status" className="mt-3 text-stone-700">{importMessage}</p>}
      {!current && <p role="status" className="mt-3 text-stone-700">Loading receipts…</p>}
      {current?.error && <p role="alert" className="mt-3 text-red-800">{current.error}</p>}
      {rows?.length === 0 && (
        <p className="mt-3 text-stone-700">
          {offset === 0 ? emptyMessage : 'No receipts on this page.'}
        </p>
      )}
      {rows?.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-300 border-y border-stone-300">
          {rows.slice(0, PAGE_SIZE).map((receipt) => (
            <li key={receipt.id} className="space-y-1.5 py-3">
              <p className="break-words font-medium">{receipt.subject || '(No subject)'}</p>
              <p className="break-all text-stone-700">{receipt.sender_email}</p>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-stone-700">
                <time dateTime={receipt.received_at}>{receivedAtFormat.format(new Date(receipt.received_at))}</time>
                <span>{statusLabels[receipt.status]}</span>
              </div>
              {!reviewId && receipt.status !== 'imported' && (
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => {
                    setImportMessage('')
                    setReviewId(receipt.id)
                  }}
                >
                  Review receipt
                </button>
              )}
              {reviewId === receipt.id && (
                <ReceiptReview
                  accessToken={accessToken}
                  receiptId={receipt.id}
                  onCancel={closeReview}
                  onImported={(status) => {
                    setImportMessage(status === 200
                      ? 'Receipt linked to an existing purchase.'
                      : 'Receipt imported into purchase history.')
                    if (pendingOnly && offset > 0 && rows.length === 1) setOffset(offset - PAGE_SIZE)
                    closeReview()
                    onPurchaseImported()
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {!reviewId && (offset > 0 || rows?.length > PAGE_SIZE) && (
        <nav aria-label="Receipt inbox pages" className="mt-3 flex gap-5">
          <button
            type="button"
            onClick={() => setOffset(offset - PAGE_SIZE)}
            disabled={offset === 0}
            className="underline underline-offset-4 disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => setOffset(offset + PAGE_SIZE)}
            disabled={!(rows?.length > PAGE_SIZE)}
            className="underline underline-offset-4 disabled:opacity-50"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  )
}

export default function ReceiptInbox({ accessToken, pendingOnly, onPurchaseImported }) {
  return (
    <>
      <ForwardingAddress accessToken={accessToken} />
      <nav aria-label="Receipt view" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-b border-stone-300 pb-3 text-sm">
        <a
          href="#/receipts"
          aria-current={pendingOnly ? undefined : 'true'}
          className="text-stone-700 hover:underline aria-[current=true]:font-semibold aria-[current=true]:text-stone-950 aria-[current=true]:underline underline-offset-4"
        >
          All receipts
        </a>
        <a
          href="#/receipts?view=pending"
          aria-current={pendingOnly ? 'true' : undefined}
          className="text-stone-700 hover:underline aria-[current=true]:font-semibold aria-[current=true]:text-stone-950 aria-[current=true]:underline underline-offset-4"
        >
          To review
        </a>
      </nav>
      <ReceiptList
        key={pendingOnly ? 'pending' : 'all'}
        accessToken={accessToken}
        pendingOnly={pendingOnly}
        onPurchaseImported={onPurchaseImported}
      />
    </>
  )
}
