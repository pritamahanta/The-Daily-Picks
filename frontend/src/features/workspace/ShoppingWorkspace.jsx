import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import AskPanel from '../assistant/AskPanel.jsx'
import MonthlySpending from '../purchases/MonthlySpending.jsx'
import PurchasesPanel from '../purchases/PurchasesPanel.jsx'
import ReceiptInbox from '../receipts/ReceiptInbox.jsx'
import ReceiptReviewSummary from '../receipts/ReceiptReviewSummary.jsx'
import StoresPanel from '../stores/StoresPanel.jsx'

const pages = [
  { href: '#/overview', label: 'Overview' },
  { href: '#/purchases', label: 'Purchases' },
  { href: '#/receipts', label: 'Receipt inbox' },
  { href: '#/stores', label: 'Stores' },
  { href: '#/ask', label: 'Ask' },
]

function currentLocation() {
  return window.location.hash
}

function subscribeToPageChange(notify) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export default function ShoppingWorkspace({ session, onSignOut }) {
  const location = useSyncExternalStore(subscribeToPageChange, currentLocation)
  const [path, query] = location.split('?')
  const page = pages.find(({ href }) => href === path) ?? pages[0]
  const heading = useRef(null)
  const [purchaseVersion, setPurchaseVersion] = useState(0)
  const [receiptVersion, setReceiptVersion] = useState(0)
  const { accessToken, user } = session
  const receiptRefreshKey = `${purchaseVersion}:${receiptVersion}`

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  function purchaseChanged() {
    setPurchaseVersion((version) => version + 1)
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4 border-b border-stone-300 py-3">
        <nav aria-label="Shopping" className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
          {pages.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              aria-current={page.href === href ? 'page' : undefined}
              className="inline-flex min-h-10 items-center text-sm text-stone-700 hover:text-stone-950 aria-[current=page]:font-semibold aria-[current=page]:text-stone-950 aria-[current=page]:underline aria-[current=page]:underline-offset-8"
            >
              {label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-10 shrink-0 border border-stone-400 px-3 text-sm hover:border-stone-950"
        >
          Sign out
        </button>
      </div>

      <main className="mx-auto w-full min-w-0 max-w-2xl py-9 sm:py-14" aria-labelledby="page-heading">
        <h1 ref={heading} tabIndex={-1} id="page-heading" className="mb-7 w-fit font-serif text-4xl tracking-tight sm:text-5xl">
          {page.label}
        </h1>
        {page.href === '#/overview' && (
          <>
            <p className="break-all text-sm text-stone-700">{user.email}</p>
            <MonthlySpending accessToken={accessToken} refreshKey={purchaseVersion} />
            <ReceiptReviewSummary accessToken={accessToken} refreshKey={receiptRefreshKey} />
          </>
        )}
        {page.href === '#/purchases' && (
          <PurchasesPanel
            accessToken={accessToken}
            refreshKey={purchaseVersion}
            onPurchaseChanged={purchaseChanged}
          />
        )}
        {page.href === '#/receipts' && (
          <ReceiptInbox
            accessToken={accessToken}
            refreshKey={receiptRefreshKey}
            pendingOnly={new URLSearchParams(query).get('view') === 'pending'}
            onPurchaseImported={purchaseChanged}
            onArchiveChanged={() => setReceiptVersion((version) => version + 1)}
          />
        )}
        {page.href === '#/stores' && <StoresPanel accessToken={accessToken} />}
        {page.href === '#/ask' && <AskPanel accessToken={accessToken} />}
      </main>
    </>
  )
}
