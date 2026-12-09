import { useEffect, useRef, useState } from 'react'
import PreferencesPanel from '../preferences/PreferencesPanel.jsx'

function FilterSection({ title, children }) {
  return (
    <details open className="group">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-3 rotate-[-90deg] group-open:rotate-0" fill="none"
          stroke="currentColor" strokeWidth="1.5">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  )
}

export default function ExploreFilters({
  accessToken, stores, unavailable, selectedStores, allStoresSelected, onStoresChange, order, onOrderChange,
  onPreferencesSaved, openByDefault,
}) {
  const drawer = useRef(null)
  const [open, setOpen] = useState(false)

  function showDrawer() {
    if (!drawer.current.open) drawer.current.showModal()
    setOpen(true)
  }

  useEffect(() => {
    if (openByDefault) showDrawer()
  }, [openByDefault])

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls="explore-filters"
        aria-label="Filters and shopping preferences" onClick={showDrawer}
        className="fixed top-1/2 left-0 z-10 flex -translate-y-1/2 items-center gap-2 rounded-e-lg bg-[#2b3424] px-1.5 py-3 text-xs font-medium text-white [writing-mode:vertical-rl] hover:bg-[#3c4733]">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-7 0v6" />
        </svg>
        Filters
      </button>
      <dialog id="explore-filters" ref={drawer} aria-labelledby="explore-filters-heading" className="explore-drawer"
        onClick={(event) => { if (event.target === event.currentTarget) drawer.current.close() }}
        onClose={() => setOpen(false)}>
        <div className="min-h-full">
          <div className="sticky top-0 z-10 flex min-h-12 items-center justify-end bg-[#fffcf6] px-3">
            <h2 id="explore-filters-heading" className="sr-only">Explore filters</h2>
            <button type="button" aria-label="Close filters" onClick={() => drawer.current.close()}
              className="inline-grid size-8 place-items-center rounded-sm border border-stone-300 hover:bg-[#eee8de]">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="grid gap-5 px-4 pb-6">
            <FilterSection title="Stores">
              <fieldset className="grid gap-0.5">
                <legend className="sr-only">Filter by store</legend>
                <button type="button" aria-pressed={allStoresSelected} onClick={() => onStoresChange([])}
                  className="mb-1 min-h-8 justify-self-start rounded-sm border border-stone-300 px-2 text-sm aria-pressed:border-stone-700 aria-pressed:bg-[#eee8de]">
                  All stores
                </button>
                {stores.map((name) => {
                  const checked = selectedStores.includes(name)
                  return (
                    <label key={name} className="flex min-h-8 items-center gap-2.5 text-sm">
                      <input type="checkbox" checked={checked} onChange={() => onStoresChange((current) => (
                        current.includes(name) ? current.filter((store) => store !== name) : [...current, name]
                      ))} />
                      <span className="wrap-anywhere">{name}</span>
                    </label>
                  )
                })}
                {unavailable.length > 0 && <p className="mt-2 text-xs text-stone-600">Couldn’t load {unavailable.join(', ')}.</p>}
              </fieldset>
            </FilterSection>
            <FilterSection title="Sort by">
              <select aria-label="Sort by" className="explore-filter w-full" value={order}
                onChange={(event) => onOrderChange(event.target.value)}>
                <option value="relevance">Relevance</option>
                <option value="lowest-price">Lowest listed price</option>
              </select>
            </FilterSection>
            <FilterSection title="Shopping preferences">
              {open && <PreferencesPanel accessToken={accessToken} onSaved={onPreferencesSaved} />}
            </FilterSection>
          </div>
        </div>
      </dialog>
    </>
  )
}
