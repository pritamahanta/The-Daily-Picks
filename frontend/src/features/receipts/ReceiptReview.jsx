import { useEffect, useState } from 'react'
import PurchaseForm from '../purchases/PurchaseForm.jsx'
import { approveReceipt, extractReceipt } from './receiptsApi.js'

export default function ReceiptReview({ accessToken, receiptId, fromGmail, onCancel, onImported }) {
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadDraft() {
      try {
        const response = await extractReceipt(accessToken, receiptId, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setResult({ error: 'Sign in again to review this receipt.' })
          return
        }
        if (response.status === 409) {
          const { detail } = await response.json()
          if (!controller.signal.aborted) {
            setResult({ error: typeof detail === 'string' ? detail : 'Could not review this receipt.' })
          }
          return
        }
        if (!response.ok) throw new Error('Receipt extraction failed')

        const receipt = await response.json()
        if (!controller.signal.aborted) setResult({ receipt })
      } catch {
        if (!controller.signal.aborted) setResult({ error: 'Could not load this receipt for review.' })
      }
    }

    loadDraft()
    return () => controller.abort()
  }, [accessToken, receiptId])

  if (!result?.receipt) {
    return (
      <div className="mt-3 space-y-3">
        {result?.error
          ? <p role="alert" className="text-red-800">{result.error}</p>
          : <p role="status" className="text-stone-700">Loading receipt…</p>}
        <button type="button" className="underline underline-offset-4" onClick={onCancel}>Cancel review</button>
      </div>
    )
  }

  const { body_text, draft, missing_fields } = result.receipt

  return (
    <div className="mt-4 min-w-0 border-t border-stone-300 pt-4">
      <p className="text-stone-700">
        {missing_fields.length
          ? 'Check the details and fill in any missing information before importing.'
          : 'Check the details before importing.'}
      </p>
      {!fromGmail && (
        <details className="mt-3">
          <summary className="w-fit cursor-pointer underline underline-offset-4">View original email</summary>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere border border-stone-300 p-3 text-xs">
            {body_text || 'No plain-text email body was received.'}
          </pre>
        </details>
      )}
      <PurchaseForm
        accessToken={accessToken}
        draft={draft}
        submitPurchase={(token, purchase) => approveReceipt(token, receiptId, purchase)}
        onCancel={onCancel}
        onSaved={onImported}
      />
    </div>
  )
}
