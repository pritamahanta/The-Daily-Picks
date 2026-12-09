import { useEffect, useState } from 'react'

export default function ShoppingHeader({ links, active, overlay = false, onSignOut, searchTerm = '' }) {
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
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-5 px-4 sm:px-10">
        <nav aria-label="Shopping" className="flex min-w-0 flex-wrap gap-x-4 sm:gap-x-6">
          {links.map(({ href, label }) => (
            <a key={href} href={href} aria-current={active === href ? 'page' : undefined}
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline aria-[current=page]:underline">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4">
          <form role="search" onSubmit={search} className="flex max-w-full items-center gap-2">
            <input
              className="shopping-search"
              type="search"
              name="q"
              aria-label="Search clothing"
              placeholder="Search clothing…"
              maxLength={120}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <button type="submit" className="min-h-11 text-sm underline-offset-4 hover:underline">Search</button>
          </form>
          {onSignOut && (
            <div className="ml-auto flex items-center gap-4">
              <a href="#/connections" aria-current={active === '#/connections' ? 'page' : undefined}
                className="inline-flex min-h-9 items-center rounded-md border border-current px-3 text-sm font-medium underline-offset-4 hover:underline aria-[current=page]:underline">
                Connections
              </a>
              <button type="button" onClick={onSignOut} className="min-h-11 text-sm underline-offset-4 hover:underline">Sign out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
