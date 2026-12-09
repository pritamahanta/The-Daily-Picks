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
  if (shipped) return 'In transit'
  if (pending) return 'Awaiting shipment'
  if (refunds) return 'Refund pending'
  return 'Order recorded'
}

function OrderItemPhoto({ source }) {
  const [failedSource, setFailedSource] = useState(null)
  const visible = source && source !== failedSource
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md bg-[#eee8de] sm:size-12">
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
  const remaining = items.length - 2
  const photoFor = (item) => photos.get(orderPhotoKey(store, item.name))
  const retailer = storeKey(store)
  const trackedAt = Object.hasOwn(trackingPages, retailer) ? trackingPages[retailer] : null

  return (
    <li>
      <details className="group overflow-hidden rounded-xl border border-stone-300 bg-[#fffcf6]"
        onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="block cursor-pointer list-none p-4 hover:bg-[#f4efe5] sm:p-5 [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-semibold wrap-anywhere">{store}</span>
            <span className="flex items-center gap-3">
              <span className="font-semibold tabular-nums">{formatTotal(total, currency)}</span>
              <span aria-hidden="true" className="inline-block text-stone-500 transition-transform group-open:rotate-180 motion-reduce:transition-none">⌄</span>
            </span>
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="rounded-full bg-[#e8ecdf] px-2.5 py-1 font-medium text-[#304725]">{orderStage(purchase)}</span>
            <time dateTime={date} className="text-stone-700">{formatDate(date)}</time>
            {expected && (
              <span className={late ? 'text-red-800' : 'text-stone-700'}>
                {late ? 'Overdue · ' : ''}{completion ? 'Expected ' : 'Next delivery '}
                <time dateTime={expected}>{formatDate(expected)}</time>
              </span>
            )}
          </span>
          {items.length > 0 && (
            <span className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
              {items.slice(0, 2).map((item) => (
                <span key={item.id} className="flex min-w-0 max-w-full items-center gap-2 text-sm">
                  <OrderItemPhoto source={photoFor(item)} />
                  <span className="max-w-40 truncate sm:max-w-48">{item.name}</span>
                </span>
              ))}
              {remaining > 0 && <span className="text-xs text-stone-600">+{remaining} more</span>}
            </span>
          )}
        </summary>
        {open && (
          <div className="space-y-5 border-t border-stone-200 px-4 py-4 sm:px-5">
            {number && <p className="text-sm font-medium wrap-anywhere">Order {number}</p>}
            <PurchaseShipments purchaseId={id} accessToken={accessToken} onOrderChanged={onOrderChanged}
              trackingPage={trackedAt} inline />
            {items.length > 0 && (
              <section aria-label="Order items">
                <h3 className="mb-2 text-sm font-semibold">Items</h3>
                <ul className="divide-y divide-stone-200">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
                      <OrderItemPhoto source={photoFor(item)} />
                      <div className="min-w-0 flex-1">
                        <p className="wrap-anywhere font-medium">{item.name}</p>
                        <p className="text-xs text-stone-700">Qty {item.quantity}{item.variant && <> · {item.variant}</>}</p>
                      </div>
                      {item.unit_price_minor != null && (
                        <p className="shrink-0 tabular-nums">{formatTotal(item.unit_price_minor, currency)} each</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {pendingRefunds > 0 && (
              <PurchaseRefunds purchaseId={id} accessToken={accessToken} currency={currency}
                onSpendingChanged={onSpendingChanged} onOrderChanged={onOrderChanged} summary="Refund details" />
            )}
          </div>
        )}
      </details>
    </li>
  )
}
