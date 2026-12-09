import { useEffect, useState } from 'react'
import { formatTotal } from '../../money.js'
import { getMonthlySpending } from './purchasesApi.js'

function currentMonth() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

export default function MonthlySpending({ accessToken, refreshKey }) {
  const [month, setMonth] = useState(currentMonth)
  const [retryCount, setRetryCount] = useState(0)
  const [result, setResult] = useState(null)

  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && !month.startsWith('0000')
  const requestKey = `${month}:${refreshKey}:${retryCount}`
  const selectedResult = result?.requestKey === requestKey ? result : null

  useEffect(() => {
    if (!validMonth) return

    const controller = new AbortController()

    async function load() {
      try {
        const response = await getMonthlySpending(accessToken, month, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setResult({ requestKey, error: 'Sign in again to see your spending.' })
          return
        }
        if (!response.ok) throw new Error('Spending request failed')

        const { totals } = await response.json()
        if (!controller.signal.aborted) setResult({ requestKey, totals })
      } catch {
        if (!controller.signal.aborted) {
          setResult({ requestKey, error: 'Could not load your spending.' })
        }
      }
    }

    load()
    return () => controller.abort()
  }, [accessToken, month, requestKey, validMonth])

  return (
    <section className="min-w-0 border border-stone-300 bg-[#eee7db] p-5 sm:p-6" aria-labelledby="spending-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="spending-heading" className="font-serif text-2xl tracking-tight">Monthly spending on completed orders</h2>
        <input
          aria-label="Spending month"
          type="month"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          placeholder="YYYY-MM"
          min="0001-01"
          max="9999-12"
          className="max-w-full min-w-0 border border-stone-400 bg-transparent p-2 text-sm"
        />
      </div>
      {!validMonth && <p className="mt-3 text-sm text-stone-700">Choose a month (YYYY-MM).</p>}
      {validMonth && !selectedResult && (
        <p role="status" className="mt-3 text-sm text-stone-700">Loading spending…</p>
      )}
      {selectedResult?.error && (
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <p role="alert" className="text-red-800">{selectedResult.error}</p>
          <button type="button" onClick={() => setRetryCount((count) => count + 1)} className="underline underline-offset-4">
            Retry
          </button>
        </div>
      )}
      {selectedResult?.totals?.length === 0 && (
        <p className="mt-3 text-sm text-stone-700">No completed orders placed this month.</p>
      )}
      {selectedResult?.totals?.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-300">
          {selectedResult.totals.map((total) => (
            <li key={total.currency} className="py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="break-all font-serif text-3xl tracking-tight tabular-nums">
                  {formatTotal(total.net_spent_minor ?? total.total_paid_minor, total.currency)}
                </span>
                <span className="text-xs text-stone-700">
                  {total.currency} · {total.purchase_count} {total.purchase_count === 1 ? 'purchase' : 'purchases'}
                </span>
              </div>
              {total.total_refunded_minor && total.total_refunded_minor !== '0' && (
                <p className="mt-1 text-xs text-stone-700">
                  Paid {formatTotal(total.total_paid_minor, total.currency)}
                  {' · Refunded '}{formatTotal(total.total_refunded_minor, total.currency)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
