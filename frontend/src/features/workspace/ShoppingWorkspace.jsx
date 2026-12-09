import { useEffect, useRef, useState } from 'react'
import AskWorkspace from '../assistant/AskWorkspace.jsx'
import SavedProductsPanel from '../collections/SavedProductsPanel.jsx'
import ExplorePage from '../explore/ExplorePage.jsx'
import HomeFooter from '../home/HomeFooter.jsx'
import HomeHero from '../home/HomeHero.jsx'
import MonthlySpending from '../purchases/MonthlySpending.jsx'
import PurchasesPanel from '../purchases/PurchasesPanel.jsx'
import ConnectionsPanel from '../gmail/ConnectionsPanel.jsx'
import StoresPanel from '../stores/StoresPanel.jsx'
import ShoppingHeader from './ShoppingHeader.jsx'
import useShoppingLocation from './useShoppingLocation.js'

const primaryPages = [
  { href: '#/', label: 'Home' },
  { href: '#/explore', label: 'Explore' },
  { href: '#/orders', label: 'Orders', title: 'My Orders' },
  { href: '#/history', label: 'History' },
]

const pages = [
  ...primaryPages,
  { href: '#/connections', label: 'Connections' },
  { href: '#/connections/gmail', label: 'Gmail', parent: '#/connections' },
  { href: '#/stores', label: 'My Stores', parent: '#/explore' },
  { href: '#/saved', label: 'Saved items', parent: '#/explore' },
]

const homeLinks = [
  { href: '#/orders', title: 'Track orders', detail: 'Check shipments and pending refunds.' },
  { href: '#/history', title: 'Purchase history', detail: 'Review completed orders and monthly spending.' },
]

function resolvePath(path, view) {
  if (path === '#/purchases') return view === 'active' ? '#/orders' : '#/history'
  if (path === '#/receipts') return '#/orders'
  if (path === '#/overview') return '#/history'
  if (path === '#/collections') return '#/saved'
  if (path === '#/preferences' || path === '#/ask') return '#/explore'
  return path
}

export default function ShoppingWorkspace({ session, onSignOut }) {
  const { path, query } = useShoppingLocation()
  const view = query.get('view')
  const page = pages.find(({ href }) => href === resolvePath(path, view)) ?? pages[0]
  const home = page.href === '#/'
  const orders = page.href === '#/orders'
  const history = page.href === '#/history'
  const heading = useRef(null)
  const askTrigger = useRef(null)
  const askOpener = useRef(null)
  const [askOpen, setAskOpen] = useState(path === '#/ask')
  const [purchaseVersion, setPurchaseVersion] = useState(0)
  const { accessToken } = session

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  useEffect(() => {
    if (path === '#/ask') setAskOpen(true)
  }, [path])

  useEffect(() => {
    if (!orders && !history) return
    function refreshVisibleOrders() {
      if (document.visibilityState === 'visible') {
        setPurchaseVersion((version) => version + 1)
      }
    }
    const timer = window.setInterval(refreshVisibleOrders, 20_000)
    document.addEventListener('visibilitychange', refreshVisibleOrders)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshVisibleOrders)
    }
  }, [orders, history])

  function toggleAsk(event) {
    askOpener.current = event.currentTarget
    setAskOpen((open) => !open)
  }

  function purchaseChanged() {
    setPurchaseVersion((version) => version + 1)
  }

  return (
    <>
      <ShoppingHeader
        links={primaryPages}
        active={page.parent ?? page.href}
        currentPage={page.href}
        overlay={home}
        onSignOut={onSignOut}
        onAsk={toggleAsk}
        askOpen={askOpen}
        askTrigger={askTrigger}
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
            <button type="button" onClick={toggleAsk} aria-haspopup="dialog" aria-expanded={askOpen} aria-controls="ask-workspace"
              className="group block bg-[#f7f4ed] px-5 py-6 text-left hover:bg-[#eee7db] sm:px-8 sm:py-8">
              <span className="font-serif text-2xl tracking-tight underline-offset-4 group-hover:underline">Ask about an order</span>
              <span className="mt-1 block text-sm leading-relaxed text-stone-700">Check delivery status or draft a support email.</span>
            </button>
          </nav>
        </main>
      ) : page.href === '#/explore' ? (
        <ExplorePage headingRef={heading} query={query} accessToken={accessToken} openFilters={path === '#/preferences'} />
      ) : (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 py-8 sm:px-10 sm:py-12" aria-labelledby="page-heading">
          {page.href === '#/connections/gmail' && (
            <a href="#/connections" className="mb-4 inline-flex min-h-9 items-center gap-2 text-sm text-stone-700 underline-offset-4 hover:underline">
              <span aria-hidden="true">‹</span> Connections
            </a>
          )}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-stone-300 pb-5 sm:mb-8 sm:pb-6">
            <h1 ref={heading} tabIndex={-1} id="page-heading" className="font-serif text-5xl leading-none tracking-[-0.055em] sm:text-7xl">
              {page.title ?? page.label}
            </h1>
          </div>
          {orders && (
            <PurchasesPanel accessToken={accessToken} view="active" refreshKey={purchaseVersion} onPurchaseChanged={purchaseChanged} />
          )}
          {history && (
            <div className="grid gap-7">
              <MonthlySpending accessToken={accessToken} refreshKey={purchaseVersion} />
              <PurchasesPanel accessToken={accessToken} view="completed" refreshKey={purchaseVersion} onPurchaseChanged={purchaseChanged} />
            </div>
          )}
          {page.href === '#/stores' && <StoresPanel accessToken={accessToken} />}
          {page.href === '#/saved' && <SavedProductsPanel accessToken={accessToken} />}
          {page.href === '#/connections' && <ConnectionsPanel />}
          {page.href === '#/connections/gmail' && <ConnectionsPanel gmail accessToken={accessToken} />}
        </main>
      )}
      {home && <HomeFooter />}
      <AskWorkspace accessToken={accessToken} open={askOpen} onClose={() => setAskOpen(false)} trigger={askTrigger} opener={askOpener} />
    </>
  )
}
