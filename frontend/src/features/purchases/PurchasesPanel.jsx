import { useEffect, useState } from 'react'
import { formatDate } from '../../formatDate.js'
import PurchaseRefunds from '../refunds/PurchaseRefunds.jsx'
import PurchaseShipments from '../shipments/PurchaseShipments.jsx'
import { formatTotal } from '../../money.js'
import PurchaseForm from './PurchaseForm.jsx'
import { listPurchases } from './purchasesApi.js'

const PAGE_SIZE = 10

function OrderStatus({ purchase }) {
  const { pending_shipments, shipped_shipments, delivered_shipments, pending_refunds,
    expected_completion_on: completion, earliest_expected_delivery_on: nextDelivery } = purchase
  const expected = completion ?? nextDelivery
  const summaries = [
    pending_shipments > 0 && `${pending_shipments} awaiting shipment`,
    shipped_shipments > 0 && `${shipped_shipments} in transit`,
    delivered_shipments > 0 && `${delivered_shipments} delivered`,
    pending_refunds > 0 && `${pending_refunds} pending ${pending_refunds === 1 ? 'refund' : 'refunds'}`,
  ].filter(Boolean)
  const overdue = expected && new Date(`${expected}T00:00:00`).getTime() < new Date().setHours(0, 0, 0, 0)

  return (
    <div className="mt-2 text-sm">
      <p className="font-medium">{summaries.join(' · ') || 'Order recorded · Awaiting a shipment update'}</p>
      {expected ? (
        <p className={overdue ? 'mt-1 text-red-800' : 'mt-1 text-stone-700'}>
          {overdue && 'Overdue · '}
          {completion ? 'Expected completion ' : 'Next expected delivery '}
          <time dateTime={expected}>{formatDate(expected)}</time>
        </p>
      ) : (
        <p className="mt-1 text-stone-700">
          {pending_refunds ? 'Refund completion date unavailable' : 'Expected delivery date unavailable'}
        </p>
      )}
    </div>
  )
}

function PurchaseRow({ purchase, accessToken, onSpendingChanged, onOrderChanged, showStatus }) {
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="break-words text-sm font-medium">{purchase.store_name}</p>
        <p className="text-sm font-medium tabular-nums">
          {formatTotal(purchase.total_minor, purchase.currency)}
        </p>
      </div>
      <p className="mt-1 break-words text-xs text-stone-700">
        <time dateTime={purchase.purchased_on}>{formatDate(purchase.purchased_on)}</time>
        {purchase.order_number && <> · Order {purchase.order_number}</>}
      </p>
      {showStatus && <OrderStatus purchase={purchase} />}
      {purchase.items.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="w-fit cursor-pointer underline underline-offset-4">
            View items ({purchase.items.length})
          </summary>
          <ul className="mt-2 space-y-1.5 pl-4 text-stone-700">
            {purchase.items.map((item) => (
              <li key={item.id} className="break-words">
                {item.quantity} × {item.name}{item.variant && <> · {item.variant}</>}
                {item.unit_price_minor !== null && <> · {formatTotal(item.unit_price_minor, purchase.currency)} each</>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {showStatus && (
        <PurchaseShipments purchaseId={purchase.id} accessToken={accessToken} onOrderChanged={onOrderChanged} />
      )}
      <PurchaseRefunds
        purchaseId={purchase.id}
        accessToken={accessToken}
        currency={purchase.currency}
        onSpendingChanged={onSpendingChanged}
        onOrderChanged={onOrderChanged}
      />
    </li>
  )
}

function PurchaseList({ accessToken, refreshKey, onPurchaseChanged, view }) {
  const activeOnly = view === 'active'
  const showAll = view === 'all'
  const [offset, setOffset] = useState(0)
  const [purchases, setPurchases] = useState(null)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await listPurchases(accessToken, {
          limit: PAGE_SIZE + 1,
          offset,
          signal: controller.signal,
          view,
        })
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setError('Sign in again to see your purchases.')
          return
        }
        if (!response.ok) throw new Error('Purchase list failed')

        const rows = await response.json()
        if (!controller.signal.aborted) {
          if (offset > 0 && rows.length === 0) {
            setPurchases(null)
            setOffset(offset - PAGE_SIZE)
            return
          }
          setPurchases(rows)
          setError('')
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not load your purchases.')
      }
    }

    load()
    return () => controller.abort()
  }, [accessToken, offset, loadAttempt, refreshKey, view])

  function openPage(nextOffset) {
    setError('')
    setPurchases(null)
    setOffset(nextOffset)
  }

  function retry() {
    setError('')
    reloadPurchases()
  }

  function purchaseSaved() {
    setFormOpen(false)
    setSavedMessage('Purchase saved.')
    openPage(0)
    onPurchaseChanged()
  }

  function reloadPurchases() {
    setLoadAttempt((previous) => previous + 1)
  }

  let emptyMessage = offset === 0 ? 'No purchases yet.' : 'No purchases on this page.'
  if (activeOnly) emptyMessage = 'No ongoing orders.'
  if (view === 'completed') emptyMessage = 'No completed orders recorded yet.'

  return (
    <section aria-labelledby="purchases-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="purchases-heading" className="text-lg font-medium">
          {activeOnly ? 'In progress' : showAll ? 'All purchases' : 'Completed orders'}
        </h2>
        {activeOnly && !formOpen && (
          <button
            type="button"
            onClick={() => {
              setSavedMessage('')
              setFormOpen(true)
            }}
            className="text-sm font-medium underline underline-offset-4"
          >
            Add order
          </button>
        )}
      </div>
      {formOpen && (
        <PurchaseForm
          accessToken={accessToken}
          onCancel={() => setFormOpen(false)}
          onSaved={purchaseSaved}
        />
      )}
      {savedMessage && <p role="status" className="mt-4 text-sm text-stone-700">{savedMessage}</p>}
      {error && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-red-800">{error}</p>
          <button type="button" onClick={retry} className="underline underline-offset-4">Retry</button>
        </div>
      )}
      {!error && purchases === null && (
        <p role="status" className="mt-4 text-sm text-stone-700">Loading purchases…</p>
      )}
      {purchases?.length === 0 && (
        <p className="mt-4 text-sm text-stone-700">
          {emptyMessage}
        </p>
      )}
      {purchases?.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-300">
          {purchases.slice(0, PAGE_SIZE).map((purchase) => (
            <PurchaseRow
              key={purchase.id}
              purchase={purchase}
              accessToken={accessToken}
              onSpendingChanged={onPurchaseChanged}
              onOrderChanged={showAll ? undefined : reloadPurchases}
              showStatus={activeOnly}
            />
          ))}
        </ul>
      )}
      {(offset > 0 || purchases?.length > PAGE_SIZE) && (
        <nav aria-label={activeOnly ? 'Active order pages' : 'Purchase history pages'} className="mt-3 flex gap-5 text-sm">
          <button
            type="button"
            onClick={() => openPage(offset - PAGE_SIZE)}
            disabled={offset === 0}
            className="underline underline-offset-4 disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => openPage(offset + PAGE_SIZE)}
            disabled={!(purchases?.length > PAGE_SIZE)}
            className="underline underline-offset-4 disabled:opacity-50"
          >
            Next
          </button>
        </nav>
      )}
    </section>
  )
}

export default function PurchasesPanel({ view, ...listProps }) {
  return <PurchaseList key={view} view={view} {...listProps} />
}
