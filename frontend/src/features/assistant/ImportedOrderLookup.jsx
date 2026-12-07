import { useEffect, useRef, useState } from 'react'
import SupportEmailDraft from './SupportEmailDraft.jsx'
import { lookupImportedOrder } from './assistantApi.js'

export default function ImportedOrderLookup({ accessToken }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef(null)

  useEffect(() => () => request.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const fields = new FormData(event.currentTarget)
    const orderNumber = fields.get('order_number').trim()
    if (!orderNumber) {
      setError('Enter the saved order number.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setResult(null)
    setError('')
    setLoading(true)
    try {
      const response = await lookupImportedOrder(accessToken, {
        order_number: orderNumber,
        store_name: fields.get('store_name').trim() || null,
        draft_email: fields.has('draft_email'),
      }, controller.signal)
      const data = await response.json().catch(() => null)
      if (controller.signal.aborted) return
      if (response.ok && typeof data?.answer === 'string') {
        setResult(data)
      } else if (response.status === 401) {
        setError('Sign in again to look up an imported order.')
      } else {
        setError(typeof data?.detail === 'string' ? data.detail : 'Could not look up this order. Try again.')
      }
    } catch {
      if (!controller.signal.aborted) setError('Could not look up this order. Try again.')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <details className="mt-8 border-t border-stone-300 pt-4">
      <summary className="w-fit cursor-pointer text-sm font-medium underline underline-offset-4">Look up a Gmail-imported order</summary>
      <form className="mt-4" onSubmit={submit} aria-busy={loading}>
        <fieldset disabled={loading} className="grid min-w-0 gap-3 text-sm">
          <label className="grid gap-2 font-medium">
            Order number
            <input name="order_number" className="account-input min-w-0" maxLength={120} required />
          </label>
          <label className="grid gap-2 font-medium">
            Store name (optional)
            <input name="store_name" className="account-input min-w-0" maxLength={120} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="draft_email" />
            Draft a support email if a shipment is overdue
          </label>
          <button type="submit" className="min-h-10 w-fit bg-stone-950 px-4 font-medium text-white disabled:opacity-60">
            {loading ? 'Checking order…' : 'Look up order'}
          </button>
        </fieldset>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      {result && (
        <div className="mt-4 space-y-3">
          <p role="status" className="whitespace-pre-wrap wrap-anywhere text-sm text-stone-700">{result.answer}</p>
          {result.draft && <SupportEmailDraft accessToken={accessToken} draft={result.draft} />}
        </div>
      )}
    </details>
  )
}
