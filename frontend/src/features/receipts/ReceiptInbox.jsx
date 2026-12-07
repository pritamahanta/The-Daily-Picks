import { useEffect, useState } from 'react'
import ForwardingAddress from './ForwardingAddress.jsx'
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

function ReceiptList({ accessToken }) {
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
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
  }, [accessToken, offset, requestKey])

  function refresh() {
    setOffset(0)
    setAttempt((previous) => previous + 1)
  }

  return (
    <div className="mt-4 text-sm">
      <button type="button" className="underline underline-offset-4" onClick={refresh}>Refresh inbox</button>
      {!current && <p role="status" className="mt-3 text-stone-700">Loading receipts…</p>}
      {current?.error && <p role="alert" className="mt-3 text-red-800">{current.error}</p>}
      {rows?.length === 0 && (
        <p className="mt-3 text-stone-700">
          {offset === 0 ? 'No receipts received yet.' : 'No receipts on this page.'}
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
            </li>
          ))}
        </ul>
      )}
      {(offset > 0 || rows?.length > PAGE_SIZE) && (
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

export default function ReceiptInbox({ accessToken }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="mt-9 border-t border-stone-300 pt-7" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer text-xl font-medium">Receipt inbox</summary>
      {open && (
        <>
          <ForwardingAddress accessToken={accessToken} />
          <ReceiptList accessToken={accessToken} />
        </>
      )}
    </details>
  )
}
