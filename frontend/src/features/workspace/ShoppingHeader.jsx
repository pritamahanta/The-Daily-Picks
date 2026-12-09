import { useEffect, useState } from 'react'

const iconPaths = {
  search: 'M20 20l-4.3-4.3M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  saved: 'M20.6 5.7a4.8 4.8 0 0 0-6.8 0L12 7.5l-1.8-1.8a4.8 4.8 0 0 0-6.8 6.8L12 21l8.6-8.5a4.8 4.8 0 0 0 0-6.8Z',
  stores: 'M3 10l2-5h14l2 5M3 10v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0v-2H3Zm2 5v5h14v-5M10 20v-4h4v4',
  connections: 'M9 8V3m6 5V3M7 8h10v3a5 5 0 0 1-10 0V8Zm5 8v5',
  signOut: 'M10 17v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2m4 1 4 4-4 4m4-4H8',
}

function HeaderIcon({ name }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-[19px]"
      fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  )
}

export default function ShoppingHeader({ links, active, currentPage = active, overlay = false, onSignOut, onAsk, askOpen, askTrigger, searchTerm = '' }) {
  const [scrolled, setScrolled] = useState(false)
  const [searchText, setSearchText] = useState(searchTerm)

  useEffect(() => {
    setSearchText(searchTerm)
  }, [searchTerm])

  useEffect(() => {
    if (!overlay) return
    function update() {
      setScrolled(window.scrollY > 36)
    }
    window.addEventListener('scroll', update, { passive: true })
    update()
    return () => window.removeEventListener('scroll', update)
  }, [overlay])

  function search(event) {
    event.preventDefault()
    const term = new FormData(event.currentTarget).get('q').trim()
    window.location.hash = term ? `#/explore?${new URLSearchParams({ q: term })}` : '#/explore'
  }

  return (
    <header className="shopping-header" data-home={overlay} data-overlay={overlay && !scrolled}>
      <div className="shopping-header-inner mx-auto w-full max-w-7xl px-4 sm:px-8">
        <nav aria-label="Shopping" className="shopping-nav flex min-w-0 flex-wrap justify-center gap-x-4 lg:justify-start">
          {links.map(({ href, label }) => (
            <a key={href} href={href} aria-current={active === href ? 'page' : undefined}
              className="inline-flex min-h-9 items-center text-xs font-semibold underline-offset-4 hover:underline aria-[current=page]:underline">
              {label}
            </a>
          ))}
          {onAsk && (
            <button ref={askTrigger} type="button" aria-haspopup="dialog" aria-expanded={askOpen} aria-controls="ask-workspace"
              onClick={onAsk} className="inline-flex min-h-9 items-center text-xs font-semibold underline-offset-4 hover:underline aria-expanded:underline">
              Ask
            </button>
          )}
        </nav>
        <a href="#/" className="shopping-wordmark px-1 py-1 text-3xl leading-none tracking-tight sm:text-[2.1rem]">
          The Daily Picks
        </a>
        <div className="shopping-tools flex min-w-0 items-center justify-between gap-1.5 lg:justify-end">
          <form role="search" onSubmit={search} className="shopping-search flex min-w-0 grow items-center lg:max-w-48">
            <button type="submit" className="shopping-icon shrink-0" aria-label="Search" title="Search">
              <HeaderIcon name="search" />
            </button>
            <input
              className="min-h-10 min-w-0 grow bg-transparent pr-2 text-xs outline-none placeholder:text-[#363534]"
              type="search"
              name="q"
              aria-label="Search clothing"
              placeholder="Search clothing…"
              maxLength={120}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </form>
          {onSignOut && (
            <div className="flex shrink-0 items-center">
              <a href="#/saved" className="shopping-icon" aria-label="Saved items" title="Saved items"
                aria-current={currentPage === '#/saved' ? 'page' : undefined}>
                <HeaderIcon name="saved" />
              </a>
              <a href="#/stores" className="shopping-icon" aria-label="My Stores" title="My Stores"
                aria-current={currentPage === '#/stores' ? 'page' : undefined}>
                <HeaderIcon name="stores" />
              </a>
              <a href="#/connections" className="shopping-icon" aria-label="Connections" title="Connections"
                aria-current={active === '#/connections' ? 'page' : undefined}>
                <HeaderIcon name="connections" />
              </a>
              <button type="button" onClick={onSignOut} className="shopping-icon" aria-label="Sign out" title="Sign out">
                <HeaderIcon name="signOut" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
