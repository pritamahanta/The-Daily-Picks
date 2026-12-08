import { useEffect, useRef, useState } from 'react'
import AskPanel from '../assistant/AskPanel.jsx'
import SavedProductsPanel from '../collections/SavedProductsPanel.jsx'
import ExplorePage from '../explore/ExplorePage.jsx'
import HomeFooter from '../home/HomeFooter.jsx'
import HomeHero from '../home/HomeHero.jsx'
import PreferencesPanel from '../preferences/PreferencesPanel.jsx'
import MonthlySpending from '../purchases/MonthlySpending.jsx'
import PurchasesPanel from '../purchases/PurchasesPanel.jsx'
import ReceiptInbox from '../receipts/ReceiptInbox.jsx'
import ReceiptReviewSummary from '../receipts/ReceiptReviewSummary.jsx'
import StoresPanel from '../stores/StoresPanel.jsx'
import ShoppingHeader from './ShoppingHeader.jsx'
import useShoppingLocation from './useShoppingLocation.js'

const primaryPages = [
  { href: '#/', label: 'Home' },
  { href: '#/explore', label: 'Explore' },
  { href: '#/orders', label: 'Orders' },
  { href: '#/history', label: 'History' },
  { href: '#/ask', label: 'Ask' },
]

const pages = [
  ...primaryPages,
  { href: '#/receipts', label: 'Receipt inbox', parent: '#/orders' },
  { href: '#/stores', label: 'My Stores', parent: '#/explore' },
  { href: '#/preferences', label: 'Preferences', parent: '#/explore' },
  { href: '#/saved', label: 'Saved items', parent: '#/explore' },
]

const homeLinks = [
  { href: '#/orders', title: 'Track orders', detail: 'Check shipments and pending refunds.' },
  { href: '#/history', title: 'Purchase history', detail: 'Review completed orders and monthly spending.' },
  { href: '#/ask', title: 'Ask about an order', detail: 'Check delivery status or draft a support email.' },
]

function resolvePath(path, view) {
  if (path === '#/purchases') return view === 'active' ? '#/orders' : '#/history'
  if (path === '#/overview') return '#/history'
  if (path === '#/collections') return '#/saved'
  return path
}

export default function ShoppingWorkspace({ session, onSignOut }) {
  const { path, query } = useShoppingLocation()
  const view = query.get('view')
  const page = pages.find(({ href }) => href === resolvePath(path, view)) ?? pages[0]
  const home = page.href === '#/'
  const orders = page.href === '#/orders'
  const history = page.href === '#/history'
  const showAll = path === '#/purchases' || view === 'all'
  const historyLink = 'pb-2 aria-[current=page]:border-b-2 aria-[current=page]:font-medium'
  const heading = useRef(null)
  const [purchaseVersion, setPurchaseVersion] = useState(0)
  const [receiptVersion, setReceiptVersion] = useState(0)
  const { accessToken } = session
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
      <ShoppingHeader
        links={primaryPages}
        active={page.parent ?? page.href}
        overlay={home}
        onSignOut={onSignOut}
        searchTerm={page.href === '#/explore' ? query.get('q')?.trim().slice(0, 120) : undefined}
      />

      {home ? (
        <main aria-labelledby="home-heading">
          <HomeHero headingRef={heading} />
          <nav aria-label="Home shortcuts" className="mx-auto grid max-w-7xl gap-px bg-stone-300 sm:grid-cols-3">
            {homeLinks.map(({ href, title, detail }) => (
              <a key={href} href={href} className="group block bg-[#f7f4ed] px-5 py-6 hover:bg-[#eee7db] sm:px-8 sm:py-8">
                <span className="font-serif text-2xl tracking-tight underline-offset-4 group-hover:underline">{title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-stone-700">{detail}</span>
              </a>
            ))}
          </nav>
        </main>
      ) : page.href === '#/explore' ? (
        <ExplorePage headingRef={heading} query={query} accessToken={accessToken} />
      ) : (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 py-8 sm:px-10 sm:py-12" aria-labelledby="page-heading">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-stone-300 pb-5 sm:mb-8 sm:pb-6">
            <h1 ref={heading} tabIndex={-1} id="page-heading" className="font-serif text-5xl leading-none tracking-[-0.055em] sm:text-7xl">
              {page.label}
            </h1>
            {orders && (
              <a href="#/receipts" className="text-sm font-medium underline underline-offset-4">Receipt inbox</a>
            )}
          </div>
          {orders && (
            <div className="grid gap-7">
              <PurchasesPanel accessToken={accessToken} view="active" refreshKey={purchaseVersion} onPurchaseChanged={purchaseChanged} />
              <ReceiptReviewSummary accessToken={accessToken} refreshKey={receiptRefreshKey} />
            </div>
          )}
          {history && (
            <div className="grid gap-7">
              <MonthlySpending accessToken={accessToken} refreshKey={purchaseVersion} />
              <div>
                <nav aria-label="History views" className="mb-5 flex flex-wrap gap-x-5 gap-y-2 border-b border-stone-300 text-sm">
                  <a href="#/history" aria-current={showAll ? undefined : 'page'} className={historyLink}>Completed</a>
                  <a href="#/history?view=all" aria-current={showAll ? 'page' : undefined} className={historyLink}>All purchases</a>
                </nav>
                <PurchasesPanel
                  accessToken={accessToken}
                  view={showAll ? 'all' : 'completed'}
                  refreshKey={purchaseVersion}
                  onPurchaseChanged={purchaseChanged}
                />
              </div>
            </div>
          )}
          {page.href === '#/receipts' && (
            <ReceiptInbox
              accessToken={accessToken}
              refreshKey={receiptRefreshKey}
                pendingOnly={query.get('view') === 'pending'}
              onPurchaseImported={purchaseChanged}
              onInboxChanged={() => setReceiptVersion((version) => version + 1)}
            />
          )}
          {page.href === '#/stores' && <StoresPanel accessToken={accessToken} />}
          {page.href === '#/saved' && <SavedProductsPanel accessToken={accessToken} />}
          {page.href === '#/preferences' && <PreferencesPanel accessToken={accessToken} />}
          {page.href === '#/ask' && <div className="max-w-2xl"><AskPanel accessToken={accessToken} /></div>}
        </main>
      )}
      {home && <HomeFooter />}
    </>
  )
}
