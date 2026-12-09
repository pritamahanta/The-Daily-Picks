import { useEffect, useRef, useState } from 'react'
import AskPanel from '../assistant/AskPanel.jsx'
import SavedProductsPanel from '../collections/SavedProductsPanel.jsx'
import ExplorePage from '../explore/ExplorePage.jsx'
import HomeFooter from '../home/HomeFooter.jsx'
import HomeHero from '../home/HomeHero.jsx'
import PreferencesPanel from '../preferences/PreferencesPanel.jsx'
import MonthlySpending from '../purchases/MonthlySpending.jsx'
import PurchasesPanel from '../purchases/PurchasesPanel.jsx'
import GmailConnectionControls from '../gmail/GmailConnectionControls.jsx'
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
  if (path === '#/receipts') return '#/orders'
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
  const heading = useRef(null)
  const [purchaseVersion, setPurchaseVersion] = useState(0)
  const [emailSettingsOpen, setEmailSettingsOpen] = useState(false)
  const { accessToken } = session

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
          {page.href === '#/preferences' && (
            <>
              <PreferencesPanel accessToken={accessToken} />
              <details className="mt-6 border-t border-stone-300 pt-4"
                onToggle={(event) => setEmailSettingsOpen(event.currentTarget.open)}>
                <summary className="w-fit cursor-pointer text-sm font-medium">Email order updates</summary>
                {emailSettingsOpen && (
                  <div className="mt-3">
                    <GmailConnectionControls accessToken={accessToken} purpose="receipts" />
                  </div>
                )}
              </details>
            </>
          )}
          {page.href === '#/ask' && <div className="max-w-2xl"><AskPanel accessToken={accessToken} /></div>}
        </main>
      )}
      {home && <HomeFooter />}
    </>
  )
}
