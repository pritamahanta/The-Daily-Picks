import { useEffect, useRef, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import SaveToCollection from '../collections/SaveToCollection.jsx'

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const scopeMessages = {
  no_stores: 'Add a store to search its products.',
  no_catalogs: 'Your saved stores don’t have searchable catalogs yet.',
  retailer_not_saved: 'Add that retailer to My Stores to search its catalog.',
}

export default function ExploreResults({ term, accessToken }) {
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [order, setOrder] = useState('relevance')
  const [selected, setSelected] = useState(null)
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const dialog = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiOrigin}/api/explore/search/ai`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: term }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Saved-store search failed')
        return response.json()
      })
      .then((data) => {
        if (![data.products, data.searchedStores, data.unavailableStores].every(Array.isArray)) {
          throw new Error('Invalid search results')
        }
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true })
      })
    return () => controller.abort()
  }, [term, attempt, accessToken])

  useEffect(() => {
    if (selected) dialog.current.showModal()
  }, [selected])

  function retrySearch() {
    setResult(null)
    setAttempt((count) => count + 1)
  }

  if (!result) return <p role="status" className="text-sm text-stone-700">Searching your stores…</p>
  const scopeMessage = scopeMessages[result.scope]
  const searched = result.searchedStores ?? []
  const unavailable = result.unavailableStores ?? []
  const candidates = result.products ?? []
  const categories = [...new Set([category, ...candidates.map((product) => product.category)].filter(Boolean))].sort()
  const brands = [...new Set([brand, ...candidates.map((product) => product.brand)].filter(Boolean))].sort()
  const products = candidates.filter((product) => (
    (!category || category === product.category) && (!brand || brand === product.brand)
  ))
  if (order === 'lowest-price') products.sort((first, second) => first.price - second.price)

  return (
    <>
      {result.searchMode === 'ai' && order === 'relevance' && candidates.length > 0 && (
        <p className="mb-2 text-sm font-medium">AI-ranked matches</p>
      )}
      {searched.length > 0 && (
        <p className="mb-4 text-sm text-stone-700">
          Searched your stores · {searched.join(', ')}
          {result.rankedWithPreferences && order === 'relevance' && ' · Ranked using your preferences'}
        </p>
      )}
      {(result.error || unavailable.length > 0) && (
        <p role="status" className="mb-4 text-sm text-stone-700">
          {result.error ? 'Your stores couldn’t be searched right now.' : `Couldn’t search ${unavailable.join(', ')}.`}{' '}
          <button type="button" className="cursor-pointer underline underline-offset-4" onClick={retrySearch}>Try again</button>
        </p>
      )}
      {candidates.length > 0 && (
        <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-stone-300 py-3">
          <div className="grid gap-1 text-xs font-medium">
            <label htmlFor="explore-category">Category</label>
            <select id="explore-category" className="explore-filter" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div className="grid gap-1 text-xs font-medium">
            <label htmlFor="explore-brand">Store</label>
            <select id="explore-brand" className="explore-filter" value={brand} onChange={(event) => setBrand(event.target.value)}>
              <option value="">All stores</option>
              {brands.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div className="grid gap-1 text-xs font-medium">
            <label htmlFor="explore-sort">Sort by</label>
            <select id="explore-sort" className="explore-filter" value={order} onChange={(event) => setOrder(event.target.value)}>
              <option value="relevance">Relevance</option>
              <option value="lowest-price">Lowest listed price</option>
            </select>
          </div>
          <p role="status" className="min-w-0 basis-full wrap-anywhere text-sm text-stone-700 sm:ms-auto sm:basis-auto sm:pb-2">
            {products.length} {products.length === 1 ? 'product' : 'products'} for “{term}”
          </p>
        </div>
      )}
      {products.length > 0 ? (
        <ul aria-label="Products" className="columns-2 gap-3 md:columns-3 md:gap-5 xl:columns-4 2xl:columns-5">
          {products.map((product, index) => (
            <li key={product.url} className="mb-5 break-inside-avoid md:mb-7">
              <button type="button" className="group block w-full cursor-pointer rounded-sm text-left"
                onClick={() => setSelected(product)} aria-haspopup="dialog">
                <span className="block overflow-hidden rounded-md bg-[#eae4d9]" style={{ aspectRatio: product.ratio }}>
                  <img src={product.image} alt="" loading={index < 4 ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
                    className="block size-full object-cover object-[center_35%] motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]" />
                </span>
                <span className="mt-2 block wrap-anywhere text-sm font-semibold leading-snug group-hover:underline md:text-base">{product.name}</span>
                <span className="mt-1 flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs leading-snug text-stone-700 md:text-sm">
                  <span>{product.brand}</span>
                  <span>{product.priceFrom ? 'From ' : ''}{rupees.format(product.price)}</span>
                </span>
                {product.preOrder && <span className="mt-1 block text-xs text-stone-700">Pre-order</span>}
                {product.fitNote && <span className="mt-1 block text-xs text-stone-700">{product.fitNote}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : !result.error && (
        <div className="rounded-md bg-[#eee8de] px-5 py-6">
          <p className="font-medium">
            {scopeMessage ?? (searched.length || unavailable.length
              ? 'No products match this search in your stores.'
              : 'Enter a product name to search your stores.')}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
            {(category || brand) && (
              <button type="button" className="min-h-9 cursor-pointer underline underline-offset-4"
                onClick={() => { setCategory(''); setBrand('') }}>Clear filters</button>
            )}
            <a href="#/stores" className="inline-flex min-h-9 items-center underline underline-offset-4">Open My Stores</a>
            <a href="#/explore" className="inline-flex min-h-9 items-center underline underline-offset-4">Clear search</a>
          </div>
        </div>
      )}
      <dialog
        ref={dialog}
        onClose={() => setSelected(null)}
        aria-labelledby="explore-product-name"
        className="explore-dialog"
      >
        {selected && (
          <div className="relative grid sm:grid-cols-2">
            <form method="dialog" className="absolute right-3 top-3">
              <button type="submit" className="min-h-11 cursor-pointer rounded-full border border-stone-300 bg-[#fffcf6] px-4 text-sm font-medium">Close</button>
            </form>
            <div className="bg-[#eae4d9]">
              <img src={selected.image} alt={selected.name} referrerPolicy="no-referrer" className="mx-auto block max-h-[46svh] w-full object-contain sm:max-h-[72svh]" />
            </div>
            <div className="self-center px-5 py-6 sm:px-8 sm:py-16">
              <p className="wrap-anywhere text-sm font-medium text-stone-700">{selected.brand}</p>
              <h2 id="explore-product-name" className="mt-2 wrap-anywhere font-serif text-3xl leading-tight tracking-tight">{selected.name}</h2>
              {selected.description && <p className="mt-3 text-sm leading-relaxed">{selected.description}</p>}
              {selected.matchReason && <p className="mt-3 text-sm text-stone-700">{selected.matchReason}</p>}
              {selected.price && <p className="mt-4 text-lg font-semibold">{selected.priceFrom ? 'From ' : ''}{rupees.format(selected.price)}</p>}
              {selected.preOrder && <p className="mt-2 text-sm">Pre-order</p>}
              {selected.fitNote && <p className="mt-2 text-sm">{selected.fitNote}</p>}
              <p className="mt-3 text-xs leading-relaxed text-stone-700">
                Check the retailer for current price, sizes, and availability.
              </p>
              <a
                href={selected.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-sm bg-[#2b3424] px-4 py-2 text-sm font-medium text-white hover:bg-[#3c4732]"
              >
                Shop at {selected.brand} <span aria-hidden="true">↗</span>
              </a>
              <SaveToCollection key={selected.url} accessToken={accessToken} product={selected} />
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
