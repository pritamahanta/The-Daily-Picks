import { useEffect, useRef, useState } from 'react'
import PreferencesPanel from '../preferences/PreferencesPanel.jsx'

export default function ExploreFilters({
  accessToken, stores, unavailable, brand, onBrandChange, order, onOrderChange,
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
        aria-label="Filters and shopping preferences" title="Filters and shopping preferences" onClick={showDrawer}
        className="mb-4 inline-grid size-11 place-items-center rounded-sm border border-stone-400 bg-[#fffcf6] hover:bg-[#eee8de]">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 3v5m0 4v9m7-18v10m0 4v4m7-18v3m0 4v11M2 8h6v4H2zm7 5h6v4H9zm7-7h6v4h-6z" />
        </svg>
      </button>
      <dialog id="explore-filters" ref={drawer} aria-labelledby="explore-filters-heading" className="explore-drawer"
        onClick={(event) => { if (event.target === event.currentTarget) drawer.current.close() }}
        onClose={() => setOpen(false)}>
        <div className="min-h-full">
          <div className="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-4 border-b border-stone-200 bg-[#fffcf6] px-5">
            <h2 id="explore-filters-heading" className="text-lg font-semibold">Filters</h2>
            <button type="button" aria-label="Close filters" onClick={() => drawer.current.close()}
              className="inline-grid size-10 shrink-0 place-items-center rounded-sm border border-stone-300 hover:bg-[#eee8de]">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="grid gap-6 px-5 py-5">
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold">Stores</legend>
              <label className="flex min-h-8 items-center gap-2.5 text-sm">
                <input type="radio" name="explore-store" checked={!brand} onChange={() => onBrandChange('')} />
                All stores
              </label>
              {stores.map((name) => (
                <label key={name} className="flex min-h-8 items-center gap-2.5 text-sm">
                  <input type="radio" name="explore-store" checked={brand === name} onChange={() => onBrandChange(name)} />
                  <span className="wrap-anywhere">{name}</span>
                </label>
              ))}
              {unavailable.length > 0 && (
                <p className="text-xs text-stone-600">Couldn’t load {unavailable.join(', ')}.</p>
              )}
            </fieldset>
            <label className="grid gap-2 border-t border-stone-200 pt-5 text-sm font-semibold">
              Sort by
              <select className="explore-filter w-full" value={order} onChange={(event) => onOrderChange(event.target.value)}>
                <option value="relevance">Relevance</option>
                <option value="lowest-price">Lowest listed price</option>
              </select>
            </label>
            <section className="border-t border-stone-200 pt-5" aria-labelledby="explore-preferences">
              <h3 id="explore-preferences" className="mb-4 text-sm font-semibold">Shopping preferences</h3>
              {open && <PreferencesPanel accessToken={accessToken} onSaved={onPreferencesSaved} />}
            </section>
          </div>
        </div>
      </dialog>
    </>
  )
}
