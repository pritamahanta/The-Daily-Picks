import { useRef, useState } from 'react'
import { createPurchase } from './purchasesApi.js'

function rupeesToPaise(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) return null

  const paise = Number(match[1] + (match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(paise) ? paise : null
}

export default function PurchaseForm({ accessToken, onCancel, onSaved }) {
  const nextItemKey = useRef(0)
  const [itemKeys, setItemKeys] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function addItem() {
    const key = nextItemKey.current++
    setItemKeys((keys) => [...keys, key])
  }

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const total = rupeesToPaise(fields.get('total'))
    const items = []

    if (total === null) {
      setError('Enter a total in rupees with up to two decimal places.')
      return
    }

    for (const key of itemKeys) {
      const price = fields.get(`price-${key}`).trim()
      const unitPrice = price ? rupeesToPaise(price) : null
      if (price && unitPrice === null) {
        setError('Enter item prices in rupees with up to two decimal places.')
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
      const response = await createPurchase(accessToken, {
        store_name: fields.get('store_name').trim(),
        order_number: fields.get('order_number').trim() || null,
        purchased_on: fields.get('purchased_on'),
        currency: 'INR',
        total_minor: total,
        items,
      })
      if (response.status === 401) {
        setError('Sign in again to save your purchase.')
        return
      }
      if (response.status === 422) {
        setError('Check the purchase details and try again.')
        return
      }
      if (!response.ok) throw new Error('Purchase creation failed')

      onSaved()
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
          <input name="store_name" className="account-input" maxLength={120} required />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Order number (optional)
          <input name="order_number" className="account-input" maxLength={120} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-2 text-sm font-medium">
            Purchase date
            <input name="purchased_on" type="date" className="account-input min-w-0" required />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Total paid (₹)
            <input name="total" inputMode="decimal" className="account-input" maxLength={17} required />
          </label>
        </div>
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
                Unit price (₹, optional)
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
            {saving ? 'Saving…' : 'Save purchase'}
          </button>
          <button type="button" onClick={onCancel} className="text-sm underline underline-offset-4">
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  )
}
