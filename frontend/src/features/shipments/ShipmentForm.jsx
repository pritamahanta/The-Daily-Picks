import { useState } from 'react'
import { statusLabels } from './shipmentStatus.js'
import { saveShipment } from './shipmentsApi.js'

export default function ShipmentForm({ accessToken, purchaseId, shipment, onCancel, onSaved }) {
  const [status, setStatus] = useState(shipment?.status ?? 'pending')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const values = {
      status,
      carrier: fields.get('carrier').trim() || null,
      tracking_number: fields.get('tracking_number').trim() || null,
      tracking_url: fields.get('tracking_url').trim() || null,
      expected_delivery_on: fields.get('expected_delivery_on') || null,
      shipped_on: fields.get('shipped_on') || null,
      delivered_on: fields.get('delivered_on') || null,
    }
    if (values.shipped_on && values.delivered_on && values.delivered_on < values.shipped_on) {
      setError('The delivery date cannot be before the shipping date.')
      return
    }

    const changes = shipment
      ? Object.fromEntries(Object.entries(values).filter(([field, value]) => shipment[field] !== value))
      : values

    setSaving(true)
    setError('')
    try {
      const response = await saveShipment(accessToken, purchaseId, shipment?.id, changes)
      if (response.status === 401) {
        setError('Sign in again to save this shipment.')
        return
      }
      if (response.status === 422) {
        setError('Check the tracking link and shipment dates.')
        return
      }
      if (!response.ok) throw new Error('Shipment save failed')

      onSaved(await response.json())
    } catch {
      setError('Could not confirm the save. Reopen shipments to check before trying again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="mt-4" onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={saving} className="grid min-w-0 gap-3 border border-stone-300 p-3">
        <legend className="px-1 font-medium">{shipment ? 'Edit shipment' : 'New shipment'}</legend>
        <label className="grid gap-2 font-medium">
          Shipment status
          <select className="account-input" value={status} onChange={(event) => setStatus(event.target.value)}>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 font-medium">
          Carrier (optional)
          <input name="carrier" className="account-input" defaultValue={shipment?.carrier ?? ''} maxLength={120} />
        </label>
        <label className="grid gap-2 font-medium">
          Tracking number (optional)
          <input name="tracking_number" className="account-input" defaultValue={shipment?.tracking_number ?? ''} maxLength={120} />
        </label>
        <label className="grid gap-2 font-medium">
          Tracking link (optional)
          <input name="tracking_url" type="url" className="account-input" defaultValue={shipment?.tracking_url ?? ''} maxLength={2048} />
        </label>
        <label className="grid min-w-0 gap-2 font-medium">
          Expected delivery date (optional)
          <input
            name="expected_delivery_on"
            type="date"
            className="account-input min-w-0"
            defaultValue={shipment?.expected_delivery_on ?? ''}
            max="9999-12-31"
          />
        </label>
        {status !== 'pending' && (
          <label className="grid min-w-0 gap-2 font-medium">
            Shipping date (optional)
            <input name="shipped_on" type="date" className="account-input min-w-0" defaultValue={shipment?.shipped_on ?? ''} max="9999-12-31" />
          </label>
        )}
        {status === 'delivered' && (
          <label className="grid min-w-0 gap-2 font-medium">
            Delivery date (optional)
            <input name="delivered_on" type="date" className="account-input min-w-0" defaultValue={shipment?.delivered_on ?? ''} max="9999-12-31" />
          </label>
        )}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="min-h-11 bg-stone-950 px-4 font-medium text-white hover:bg-stone-800 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save shipment'}
          </button>
          <button type="button" onClick={onCancel} className="underline underline-offset-4">Cancel</button>
        </div>
      </fieldset>
    </form>
  )
}
