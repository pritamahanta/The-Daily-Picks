import { useEffect, useState } from 'react'
import { formatDate } from '../../formatDate.js'
import PurchaseRefunds from '../refunds/PurchaseRefunds.jsx'
import PurchaseShipments from '../shipments/PurchaseShipments.jsx'
import MonthlySpending from './MonthlySpending.jsx'
import { formatTotal } from '../../money.js'
import PurchaseForm from './PurchaseForm.jsx'
import { listPurchases } from './purchasesApi.js'

const PAGE_SIZE = 10

function PurchaseRow({ purchase, accessToken, onSpendingChanged }) {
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
      <PurchaseShipments purchaseId={purchase.id} accessToken={accessToken} />
      <PurchaseRefunds
        purchaseId={purchase.id}
        accessToken={accessToken}
        currency={purchase.currency}
        onSpendingChanged={onSpendingChanged}
      />
    </li>
  )
}

export default function PurchasesPanel({ accessToken, refreshKey }) {
  const [offset, setOffset] = useState(0)
  const [purchases, setPurchases] = useState(null)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [spendingVersion, setSpendingVersion] = useState(0)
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
        })
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setError('Sign in again to see your purchases.')
          return
        }
        if (!response.ok) throw new Error('Purchase list failed')

        const rows = await response.json()
        if (!controller.signal.aborted) {
          setPurchases(rows)
          setError('')
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not load your purchases.')
      }
    }

    load()
    return () => controller.abort()
  }, [accessToken, offset, loadAttempt, refreshKey])

  function openPage(nextOffset) {
    setError('')
    setPurchases(null)
    setOffset(nextOffset)
  }

  function retry() {
    setError('')
    setLoadAttempt((previous) => previous + 1)
  }

  function purchaseSaved() {
    setFormOpen(false)
    setSavedMessage('Purchase saved.')
    openPage(0)
    setLoadAttempt((previous) => previous + 1)
  }

  return (
    <section className="mt-9 border-t border-stone-300 pt-7" aria-labelledby="purchases-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="purchases-heading" className="text-xl font-medium">Purchase history</h3>
        {!formOpen && (
          <button
            type="button"
            onClick={() => {
              setSavedMessage('')
              setFormOpen(true)
            }}
            className="text-sm font-medium underline underline-offset-4"
          >
            Add purchase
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
      <MonthlySpending accessToken={accessToken} refreshKey={`${loadAttempt}:${spendingVersion}:${refreshKey}`} />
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
          {offset === 0 ? 'No purchases yet.' : 'No purchases on this page.'}
        </p>
      )}
      {purchases?.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-300">
          {purchases.slice(0, PAGE_SIZE).map((purchase) => (
            <PurchaseRow
              key={purchase.id}
              purchase={purchase}
              accessToken={accessToken}
              onSpendingChanged={() => setSpendingVersion((version) => version + 1)}
            />
          ))}
        </ul>
      )}
      {(offset > 0 || purchases?.length > PAGE_SIZE) && (
        <nav aria-label="Purchase history pages" className="mt-3 flex gap-5 text-sm">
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
