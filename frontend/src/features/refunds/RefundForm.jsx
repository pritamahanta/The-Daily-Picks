import { useState } from 'react'
import { toMinorUnits } from '../../money.js'
import { saveRefund } from './refundsApi.js'

export default function RefundForm({ accessToken, purchaseId, currency, refund, onCancel, onSaved }) {
  const [status, setStatus] = useState(refund ? 'confirmed' : 'pending')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const requestedOn = refund ? refund.requested_on : fields.get('requested_on') || null
    const refundedOn = fields.get('refunded_on') || null
    const payload = { status, refunded_on: refundedOn }

    if (requestedOn && refundedOn && refundedOn < requestedOn) {
      setError('The refund date cannot be before the request date.')
      return
    }

    if (!refund) {
      const amount = toMinorUnits(fields.get('amount'), currency)
      if (amount === null || amount <= 0) {
        setError(`Enter a positive amount using the decimal places allowed for ${currency}.`)
        return
      }
      payload.amount_minor = amount
      payload.requested_on = requestedOn
      payload.refund_reference = fields.get('refund_reference').trim() || null
    }

    setError('')
    setSaving(true)
    try {
      const response = await saveRefund(accessToken, purchaseId, refund?.id, payload)
      if (response.status === 401) {
        setError('Sign in again to save this refund.')
        return
      }
      if (response.status === 409) {
        const conflict = await response.json()
        setError(typeof conflict.detail === 'string' ? conflict.detail : 'This refund could not be saved.')
        return
      }
      if (response.status === 422) {
        setError('Check the refund amount and dates.')
        return
      }
      if (!response.ok) throw new Error('Refund save failed')

      onSaved(await response.json())
    } catch {
      setError('Could not confirm the save. Reopen refunds to check before trying again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="mt-4" onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={saving} className="grid min-w-0 gap-3 border border-stone-300 p-3">
        <legend className="px-1 font-medium">{refund ? 'Update refund status' : 'New refund'}</legend>
        {!refund && (
          <>
            <label className="grid gap-2 font-medium">
              Refund amount ({currency})
              <input name="amount" inputMode="decimal" className="account-input" maxLength={20} required />
            </label>
            <label className="grid gap-2 font-medium">
              Refund reference (optional)
              <input name="refund_reference" className="account-input" maxLength={120} />
            </label>
            <label className="grid min-w-0 gap-2 font-medium">
              Request date (optional)
              <input name="requested_on" type="date" className="account-input min-w-0" max="9999-12-31" />
            </label>
          </>
        )}
        <label className="grid gap-2 font-medium">
          Refund status
          <select className="account-input" value={status} onChange={(event) => setStatus(event.target.value)}>
            {!refund && <option value="pending">Pending</option>}
            <option value="confirmed">Confirmed</option>
            {refund && <option value="cancelled">Cancelled</option>}
          </select>
        </label>
        {status === 'confirmed' && (
          <label className="grid min-w-0 gap-2 font-medium">
            Refund date
            <input name="refunded_on" type="date" className="account-input min-w-0" max="9999-12-31" required />
          </label>
        )}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="min-h-11 bg-stone-950 px-4 font-medium text-white hover:bg-stone-800 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save refund'}
          </button>
          <button type="button" onClick={onCancel} className="underline underline-offset-4">Back</button>
        </div>
      </fieldset>
    </form>
  )
}
