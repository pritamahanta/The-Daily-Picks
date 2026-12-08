import { useEffect, useState } from 'react'
import { getReceiptReviewCount } from './receiptsApi.js'

export default function ReceiptReviewSummary({ accessToken, refreshKey }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadCount() {
      try {
        const response = await getReceiptReviewCount(accessToken, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setResult({ error: 'Sign in again to check your receipts.' })
          return
        }
        if (!response.ok) throw new Error('Receipt count request failed')

        const { pending_count: count } = await response.json()
        if (!controller.signal.aborted) setResult({ count })
      } catch {
        if (!controller.signal.aborted) setResult({ error: 'Could not check your receipts.', retryable: true })
      }
    }

    loadCount()
    return () => controller.abort()
  }, [accessToken, refreshKey, attempt])

  return (
    <section aria-labelledby="receipt-review-heading" className="min-w-0 border border-stone-300 bg-[#fbf8f0] p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="receipt-review-heading" className="font-serif text-2xl tracking-tight">Receipts to review</h2>
        <a href="#/receipts?view=pending" className="text-sm font-medium text-[#853b32] underline underline-offset-4">Review receipts</a>
      </div>
      {result?.error ? (
        <div className="mt-3 flex flex-wrap items-baseline gap-3 text-sm">
          <p role="alert" className="text-red-800">{result.error}</p>
          {result.retryable && (
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                setResult(null)
                setAttempt((previous) => previous + 1)
              }}
            >
              Retry
            </button>
          )}
        </div>
      ) : (
        <p role="status" className="mt-3 text-sm text-stone-700">
          {result === null && 'Checking receipts…'}
          {result?.count === 0 && 'No receipts waiting for review.'}
          {result?.count === 1 && '1 receipt waiting for review.'}
          {result?.count > 1 && `${result.count} receipts waiting for review.`}
        </p>
      )}
    </section>
  )
}
