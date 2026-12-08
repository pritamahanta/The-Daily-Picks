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
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-stone-400/60 px-1 sm:px-0">
        <nav aria-label="Shopping" className="flex min-w-0 flex-wrap gap-x-4 sm:gap-x-7">
          {pages.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              aria-current={page.href === href ? 'page' : undefined}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent text-sm font-medium text-stone-700 hover:text-[#853b32] aria-[current=page]:border-[#853b32] aria-[current=page]:text-[#853b32] sm:min-h-13"
            >
              {label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          onClick={onSignOut}
          className="my-1 inline-flex min-h-11 shrink-0 items-center text-sm text-stone-700 underline-offset-4 hover:text-[#853b32] hover:underline"
        >
          Sign out
        </button>
      </div>

      <main className="mx-auto w-full min-w-0 max-w-5xl py-8 sm:py-12" aria-labelledby="page-heading">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-stone-300 pb-5 sm:mb-8 sm:pb-6">
          <h1 ref={heading} tabIndex={-1} id="page-heading" className="font-serif text-5xl leading-none tracking-[-0.055em] sm:text-7xl">
            {page.label}
          </h1>
          {page.href === '#/overview' && <p className="wrap-anywhere text-sm text-stone-700">{user.email}</p>}
        </div>
        {page.href === '#/overview' && (
          <div className="grid items-start gap-4 md:grid-cols-[1.3fr_1fr] md:gap-6">
            <MonthlySpending accessToken={accessToken} refreshKey={purchaseVersion} />
            <ReceiptReviewSummary accessToken={accessToken} refreshKey={receiptRefreshKey} />
          </div>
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
            onInboxChanged={() => setReceiptVersion((version) => version + 1)}
          />
        )}
        {page.href === '#/stores' && <StoresPanel accessToken={accessToken} />}
        {page.href === '#/ask' && <div className="max-w-2xl"><AskPanel accessToken={accessToken} /></div>}
      </main>
    </>
  )
}
