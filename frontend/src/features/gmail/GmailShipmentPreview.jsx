import { useState } from 'react'
import PurchaseShipments from '../shipments/PurchaseShipments.jsx'
import { statusLabels } from '../shipments/shipmentStatus.js'
import { gmailRequest } from './gmailApi.js'

export default function GmailShipmentPreview({ accessToken }) {
  const [purchases, setPurchases] = useState(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  async function checkNotices() {
    setChecking(true)
    setPurchases(null)
    setError('')
    try {
      const response = await gmailRequest(accessToken, 'preview-shipment-updates', { method: 'POST' })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setError(typeof data?.detail === 'string' ? data.detail : 'Could not check Gmail shipment notices.')
        return
      }
      const byPurchase = new Map()
      for (const notice of await response.json()) {
        const purchase = byPurchase.get(notice.purchase_id)
        if (purchase) {
          purchase.statuses.push(notice.suggested_status)
        } else {
          byPurchase.set(notice.purchase_id, { ...notice, statuses: [notice.suggested_status] })
        }
      }
      setPurchases([...byPurchase.values()])
    } catch {
      setError('Could not check Gmail shipment notices. Try again.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="space-y-3 border-t border-stone-300 pt-3">
      <button
        type="button"
        onClick={checkNotices}
        disabled={checking}
        className="font-medium underline underline-offset-4 disabled:opacity-60"
      >
        {checking ? 'Checking shipment emails…' : 'Check shipment emails'}
      </button>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {purchases?.length === 0 && <p role="status" className="text-stone-700">No shipment emails matched your saved purchases.</p>}
      {purchases?.length > 0 && (
        <>
          <p role="status" className="text-stone-700">Check the original email before updating a shipment.</p>
          <ul className="divide-y divide-stone-300 border-y border-stone-300">
            {purchases.map((purchase) => (
              <li key={purchase.purchase_id} className="py-3">
                <p className="wrap-anywhere font-medium">{purchase.store_name} · Order {purchase.order_number}</p>
                <p className="mt-1 text-stone-700">
                  Gmail suggests {purchase.statuses.map((status) => statusLabels[status]).join(', ')}.
                </p>
                <PurchaseShipments purchaseId={purchase.purchase_id} accessToken={accessToken} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
