import { useRef, useState } from 'react'
import { editableAmount, toMinorUnits } from '../../money.js'
import { createPurchase } from './purchasesApi.js'

export default function PurchaseForm({
  accessToken, onCancel, onSaved, draft, submitPurchase = createPurchase,
}) {
  const nextItemKey = useRef(0)
  const [itemKeys, setItemKeys] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const initialCurrency = draft?.currency ?? 'INR'

  function addItem() {
    const key = nextItemKey.current++
    setItemKeys((keys) => [...keys, key])
  }

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const currency = fields.get('currency')?.toUpperCase() ?? initialCurrency
    const total = toMinorUnits(fields.get('total'), currency)
    const items = []

    if (total === null) {
      setError(draft ? `Enter a valid amount in ${currency}.` : 'Enter a total in rupees with up to two decimal places.')
      return
    }

    for (const key of itemKeys) {
      const price = fields.get(`price-${key}`).trim()
      const unitPrice = price ? toMinorUnits(price, currency) : null
      if (price && unitPrice === null) {
        setError(draft ? `Enter valid item prices in ${currency}.` : 'Enter item prices in rupees with up to two decimal places.')
        return
      }
      items.push({
        name: fields.get(`name-${key}`).trim(),
        variant: fields.get(`variant-${key}`).trim() || null,
        quantity: Number(fields.get(`quantity-${key}`)),
        unit_price_minor: unitPrice,
      })
    }

    setError('')
    setSaving(true)
    try {
      const response = await submitPurchase(accessToken, {
        store_name: fields.get('store_name').trim(),
        order_number: fields.get('order_number').trim() || null,
        purchased_on: fields.get('purchased_on'),
        currency,
        total_minor: total,
        items,
      })
      if (response.status === 401) {
        setError('Sign in again to save your purchase.')
        return
      }
      if (draft && response.status === 409) {
        const { detail } = await response.json()
        setError(typeof detail === 'string' ? detail : 'Could not import this receipt. Check your purchase history.')
        return
      }
      if (response.status === 422) {
        setError('Check the purchase details and try again.')
        return
      }
      if (!response.ok) throw new Error('Purchase creation failed')

      onSaved(response.status)
    } catch {
      setError('Could not confirm the save. Check your purchase history before trying again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="mt-5" onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={saving} className="grid min-w-0 gap-4">
        <label className="grid gap-2 text-sm font-medium">
          Store name
          <input name="store_name" className="account-input" defaultValue={draft?.store_name ?? ''} maxLength={120} required />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Order number (optional)
          <input name="order_number" className="account-input" defaultValue={draft?.order_number ?? ''} maxLength={120} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-2 text-sm font-medium">
            Purchase date
            <input name="purchased_on" type="date" className="account-input min-w-0" defaultValue={draft?.purchased_on ?? ''} required />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            {draft ? 'Total paid' : 'Total paid (₹)'}
            <input
              name="total"
              inputMode="decimal"
              className="account-input"
              defaultValue={draft?.total_minor == null ? '' : editableAmount(draft.total_minor, initialCurrency)}
              maxLength={17}
              required
            />
          </label>
        </div>
        {draft && (
          <label className="grid gap-2 text-sm font-medium">
            Currency code
            <input
              name="currency"
              className="account-input uppercase"
              defaultValue={initialCurrency}
              pattern="[A-Za-z]{3}"
              maxLength={3}
              title="Three letters, such as INR or USD"
              required
            />
          </label>
        )}
        {itemKeys.map((key, index) => (
          <fieldset key={key} className="grid min-w-0 gap-4 border border-stone-300 p-3">
            <legend className="px-1 text-sm font-medium">Item {index + 1}</legend>
            <label className="grid gap-2 text-sm font-medium">
              Item name
              <input name={`name-${key}`} className="account-input" maxLength={200} required />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Variant (optional)
              <input name={`variant-${key}`} className="account-input" maxLength={160} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-2 text-sm font-medium">
                Quantity
                <input name={`quantity-${key}`} type="number" min={1} max={2147483647} defaultValue={1} className="account-input" required />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                {draft ? 'Unit price (optional)' : 'Unit price (₹, optional)'}
                <input name={`price-${key}`} inputMode="decimal" className="account-input" maxLength={17} />
              </label>
            </div>
            <button
              type="button"
              onClick={() => setItemKeys((keys) => keys.filter((itemKey) => itemKey !== key))}
              className="w-fit text-sm underline underline-offset-4"
            >
              Remove item {index + 1}
            </button>
          </fieldset>
        ))}
        {itemKeys.length < 100 && (
          <button type="button" onClick={addItem} className="w-fit text-sm underline underline-offset-4">
            Add line item
          </button>
        )}
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-4">
          <button type="submit" className="min-h-12 bg-stone-950 px-5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60">
            {saving ? 'Saving…' : (draft ? 'Import purchase' : 'Save purchase')}
          </button>
          <button type="button" onClick={onCancel} className="text-sm underline underline-offset-4">
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  )
}
