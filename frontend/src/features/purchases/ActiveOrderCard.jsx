import { useState } from 'react'
import { formatDate } from '../../formatDate.js'
import { formatTotal } from '../../money.js'
import PurchaseRefunds from '../refunds/PurchaseRefunds.jsx'
import PurchaseShipments from '../shipments/PurchaseShipments.jsx'

const trackingPages = {
  // Published by the retailers in their order, FAQ, or delivery pages.
  bonkerscorner: { url: 'https://www.bonkerscorner.com/account', label: 'Open retailer account' },
  libas: { url: 'https://libas.clickpost.in/en', label: 'Track at Libas' },
  houseofchikankari: { url: 'https://www.houseofchikankari.in/apps/track123', label: 'Track at retailer' },
}

function storeKey(name) {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  return key === 'bonkers' ? 'bonkerscorner' : key
}

export function orderPhotoKey(store, name) {
  return storeKey(store) + ':' + name.normalize('NFKC').toLowerCase()
    .replace(/\s*\(pre[- ]?order\)\s*$/i, '').replace(/\s+/g, ' ').trim()
}

function orderStage(purchase) {
  const { pending_shipments: pending, shipped_shipments: shipped, delivered_shipments: delivered,
    pending_refunds: refunds } = purchase
  if (delivered && (pending || shipped)) return 'Partially delivered'
  if (shipped) return 'Shipped'
  if (pending) return 'Awaiting shipment'
  if (refunds) return 'Refund pending'
  return 'Order recorded'
}

function OrderItemPhoto({ source }) {
  const [failedSource, setFailedSource] = useState(null)
  const visible = source && source !== failedSource
  return (
    <span aria-hidden="true" className="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded bg-[#eee8de] sm:h-16 sm:w-12">
      {visible ? (
        <img src={source} alt="" loading="lazy" referrerPolicy="no-referrer"
          className="size-full object-cover" onError={() => setFailedSource(source)} />
      ) : (
        <span className="relative mt-1 size-4 rounded-sm border border-stone-400 before:absolute before:-top-1.5 before:left-1/2 before:h-1.5 before:w-2 before:-translate-x-1/2 before:rounded-t-full before:border before:border-b-0 before:border-stone-400" />
      )}
    </span>
  )
}

export default function ActiveOrderCard({ purchase, photos, accessToken, onOrderChanged, onSpendingChanged }) {
  const [open, setOpen] = useState(false)
  const { id, items, currency, store_name: store, order_number: number, purchased_on: date,
    total_minor: total, expected_completion_on: completion, earliest_expected_delivery_on: nextDelivery,
    pending_refunds: pendingRefunds } = purchase
  const expected = completion ?? nextDelivery
  const late = expected && new Date(expected + 'T00:00:00').getTime() < new Date().setHours(0, 0, 0, 0)
  const photoFor = (item) => photos.get(orderPhotoKey(store, item.name))
  const retailer = storeKey(store)
  const trackedAt = Object.hasOwn(trackingPages, retailer) ? trackingPages[retailer] : null

  const status = orderStage(purchase)
  const statusTone = purchase.shipped_shipments || purchase.delivered_shipments
    ? 'bg-[#edf2e6] text-[#304725]'
    : 'bg-[#f1ebe0] text-stone-700'

  return (
    <li className="overflow-hidden rounded-lg border border-stone-300 bg-[#fffcf6]">
      <article aria-labelledby={`order-title-${id}`}>
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            <h3 id={`order-title-${id}`} className="text-sm font-semibold wrap-anywhere">
              {number || store}
            </h3>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-stone-600">
              {number && <span>{store}</span>}
              <time dateTime={date}>{formatDate(date)}</time>
              <span className="font-medium tabular-nums text-stone-800">Total {formatTotal(total, currency)}</span>
            </p>
          </div>
          <span className={'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ' + statusTone}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{status}
          </span>
        </header>

        {items.length > 0 ? (
          <ul className="divide-y divide-stone-200 px-4 py-1 sm:px-5">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <OrderItemPhoto source={photoFor(item)} />
                <div className="min-w-0">
                  <p className="text-sm font-medium wrap-anywhere">{item.name}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-700">
                    {item.unit_price_minor != null && (
                      <span className="tabular-nums">{formatTotal(item.unit_price_minor, currency)}</span>
                    )}
                    <span>Qty: {item.quantity}</span>
                    {item.variant && <span className="wrap-anywhere">{item.variant}</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-stone-600 sm:px-5">Item details are unavailable.</p>
        )}

        <button type="button" aria-expanded={open} aria-controls={`order-status-${id}`}
          aria-label={`${open ? 'Hide status' : 'Check status'} for ${number || store}`}
          onClick={() => setOpen((current) => !current)}
          className="block min-h-11 w-full border-t border-stone-200 bg-[#f0f1e9] px-4 py-2 text-center text-sm font-semibold text-[#304725] hover:bg-[#e8ecdf]">
          {open ? 'Hide status' : 'Check status'}
        </button>

        <div id={`order-status-${id}`} hidden={!open}>
          {open && (
            <div className="space-y-3 border-t border-stone-200 px-4 py-4 sm:px-5">
              {expected && (
                <p className={'text-sm ' + (late ? 'text-red-800' : 'text-stone-700')}>
                  {late ? 'Overdue · ' : ''}{completion ? 'Expected delivery ' : 'Next delivery '}
                  <time dateTime={expected}>{formatDate(expected)}</time>
                </p>
              )}
              <PurchaseShipments purchaseId={id} accessToken={accessToken} onOrderChanged={onOrderChanged}
                trackingPage={trackedAt} inline />
              {pendingRefunds > 0 && (
                <PurchaseRefunds purchaseId={id} accessToken={accessToken} currency={currency}
                  onSpendingChanged={onSpendingChanged} onOrderChanged={onOrderChanged} summary="Refund details" />
              )}
            </div>
          )}
        </div>
      </article>
    </li>
  )
}
