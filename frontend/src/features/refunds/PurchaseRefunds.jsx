import { useEffect, useState } from 'react'
import { formatDate } from '../../formatDate.js'
import { formatTotal } from '../../money.js'
import RefundForm from './RefundForm.jsx'
import { listRefunds } from './refundsApi.js'

const statusLabels = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
}

function RefundList({ purchaseId, accessToken, currency, onSpendingChanged, onOrderChanged }) {
  const [refunds, setRefunds] = useState(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState(null)

  function refundSaved(saved) {
    setRefunds((rows) => editor.refund
      ? rows.map((row) => row.id === saved.id ? saved : row)
      : [...rows, saved])
    setEditor(null)
    if (saved.status === 'confirmed') onSpendingChanged()
    else onOrderChanged?.()
  }

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await listRefunds(accessToken, purchaseId, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setError('Sign in again to see your refunds.')
          return
        }
        if (!response.ok) throw new Error('Refund list failed')

        const rows = await response.json()
        if (!controller.signal.aborted) setRefunds(rows)
      } catch {
        if (!controller.signal.aborted) setError('Could not load refunds.')
      }
    }

    load()
    return () => controller.abort()
  }, [purchaseId, accessToken, loadAttempt])

  function retry() {
    setError('')
    setLoadAttempt((previous) => previous + 1)
  }

  if (error) {
    return (
      <div className="mt-3 flex flex-wrap gap-3">
        <p role="alert" className="text-red-800">{error}</p>
        <button type="button" onClick={retry} className="underline underline-offset-4">Retry</button>
      </div>
    )
  }
  if (!refunds) return <p role="status" className="mt-3 text-stone-700">Loading refunds…</p>
  return (
    <>
      {refunds.length === 0 ? (
        <p className="mt-3 text-stone-700">No refunds recorded.</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-300 border-y border-stone-300">
          {refunds.map((refund) => (
            <li key={refund.id} className="space-y-1.5 py-3">
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <p className="break-all font-medium tabular-nums">{formatTotal(refund.amount_minor, currency)}</p>
                <p className="text-stone-700">{statusLabels[refund.status]}</p>
              </div>
              {refund.refund_reference && (
                <p className="break-all text-stone-700">Reference {refund.refund_reference}</p>
              )}
              {refund.requested_on && (
                <p className="text-stone-700">
                  Requested <time dateTime={refund.requested_on}>{formatDate(refund.requested_on)}</time>
                </p>
              )}
              {refund.refunded_on && (
                <p className="text-stone-700">
                  Refunded <time dateTime={refund.refunded_on}>{formatDate(refund.refunded_on)}</time>
                </p>
              )}
              {refund.status === 'pending' && !editor && (
                <button
                  type="button"
                  onClick={() => setEditor({ refund })}
                  className="underline underline-offset-4"
                >
                  Update status
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editor ? (
        <RefundForm
          accessToken={accessToken}
          purchaseId={purchaseId}
          currency={currency}
          refund={editor.refund}
          onSaved={refundSaved}
          onCancel={() => setEditor(null)}
        />
      ) : (
        <button
          type="button"
          className="mt-3 font-medium underline underline-offset-4"
          onClick={() => setEditor({ refund: null })}
        >
          Record refund
        </button>
      )}
    </>
  )
}

export default function PurchaseRefunds({ purchaseId, accessToken, currency, onSpendingChanged, onOrderChanged, summary = 'View refunds' }) {
  const [open, setOpen] = useState(false)

  return (
    <details className="mt-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer underline underline-offset-4">{summary}</summary>
      {open && (
        <RefundList
          purchaseId={purchaseId}
          accessToken={accessToken}
          currency={currency}
          onSpendingChanged={onSpendingChanged}
          onOrderChanged={onOrderChanged}
        />
      )}
    </details>
  )
}
