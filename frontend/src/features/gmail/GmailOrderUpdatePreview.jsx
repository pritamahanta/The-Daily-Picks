import { useState } from 'react'
import PurchaseRefunds from '../refunds/PurchaseRefunds.jsx'
import PurchaseShipments from '../shipments/PurchaseShipments.jsx'
import { statusLabels } from '../shipments/shipmentStatus.js'
import { gmailRequest } from './gmailApi.js'

const previewTypes = {
  shipment: {
    label: 'shipment',
    statusLabels,
    statusLead: 'Gmail suggests',
    guidance: 'Check the original email before updating a shipment.',
    Editor: PurchaseShipments,
  },
  refund: {
    label: 'refund and cancellation',
    statusLabels: { order_cancelled: 'Order cancelled', refund_reported: 'Refund reported' },
    statusLead: 'Gmail notices ·',
    guidance: 'Check your payment method for the refund before marking it confirmed.',
    Editor: PurchaseRefunds,
  },
}

export default function GmailOrderUpdatePreview({ accessToken, type, onSpendingChanged }) {
  const [purchases, setPurchases] = useState(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const preview = previewTypes[type]
  const { Editor } = preview
  const errorMessage = `Could not check Gmail ${preview.label} notices.`

  async function checkNotices() {
    setChecking(true)
    setPurchases(null)
    setError('')
    try {
      const response = await gmailRequest(accessToken, `preview-${type}-updates`, { method: 'POST' })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setError(typeof data?.detail === 'string' ? data.detail : errorMessage)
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
      setError(`${errorMessage} Try again.`)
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
        {checking ? `Checking ${preview.label} emails…` : `Check ${preview.label} emails`}
      </button>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {purchases?.length === 0 && (
        <p role="status" className="text-stone-700">No {preview.label} emails matched your saved purchases.</p>
      )}
      {purchases?.length > 0 && (
        <>
          <p role="status" className="text-stone-700">{preview.guidance}</p>
          <ul className="divide-y divide-stone-300 border-y border-stone-300">
            {purchases.map((purchase) => (
              <li key={purchase.purchase_id} className="py-3">
                <p className="wrap-anywhere font-medium">{purchase.store_name} · Order {purchase.order_number}</p>
                <p className="mt-1 text-stone-700">
                  {preview.statusLead} {purchase.statuses.map((status) => preview.statusLabels[status]).join(', ')}.
                </p>
                <Editor
                  purchaseId={purchase.purchase_id}
                  accessToken={accessToken}
                  currency={purchase.currency}
                  onSpendingChanged={onSpendingChanged}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
