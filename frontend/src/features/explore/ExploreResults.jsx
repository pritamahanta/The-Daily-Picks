import { useEffect, useRef, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import { catalog, retailers } from './catalog.js'
import { matchesSavedStore, productLocationKey } from './storePreferences.js'
import { useWebListings, WebCollections } from './WebListings.jsx'

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const retailerNames = [
  ...retailers,
  { name: 'Myntra', domain: 'myntra.com' },
  { name: 'AJIO', domain: 'ajio.com' },
]

function webRetailerName(domain) {
  const hostname = domain.replace(/^www\d*\./, '')
  const retailer = retailerNames.find((store) => {
    const storeHost = store.domain.split('/')[0].replace(/^www\d*\./, '')
    return hostname === storeHost || hostname.endsWith(`.${storeHost}`)
  })
  return retailer?.name ?? domain
}

function mixProducts(catalogProducts, webProducts) {
  const products = []
  let nextWeb = 0
  for (const [index, product] of catalogProducts.entries()) {
    products.push(product)
    if (index % 2 === 1 && nextWeb < webProducts.length) products.push(webProducts[nextWeb++])
  }
  return [...products, ...webProducts.slice(nextWeb)]
}

function RetailerSearch({ term, expanded }) {
  return (
    <details className="mt-8 border-t border-stone-300 py-4 text-sm" open={expanded || undefined}>
      <summary className="w-fit cursor-pointer underline-offset-4 hover:underline">Search retailer sites</summary>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {retailers.map(({ name, domain }) => (
          <li key={domain}>
            <a
              href={`https://www.google.com/search?${new URLSearchParams({ q: `site:${domain} ${term}` })}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block py-2 underline underline-offset-4"
            >
              Search {name} <span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

export default function ExploreResults({ term = '', accessToken, savedStores }) {
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [selected, setSelected] = useState(null)
  const [live, setLive] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const dialog = useRef(null)
  const web = useWebListings(term, accessToken)

  useEffect(() => {
    if (!term) return
    const controller = new AbortController()
    const endpoint = `${apiOrigin}/api/explore/search`
    const request = accessToken
      ? fetch(`${endpoint}/ai`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: term }),
        signal: controller.signal,
      })
      : fetch(`${endpoint}?${new URLSearchParams({ q: term })}`, { signal: controller.signal })
    request
      .then((response) => {
        if (!response.ok) throw new Error('Live search failed')
        return response.json()
      })
      .then((results) => {
        if (![results.products, results.searchedStores, results.unavailableStores].every(Array.isArray)) {
          throw new Error('Invalid live search response')
        }
        if (!controller.signal.aborted) setLive(results)
      })
      .catch(() => {
        if (!controller.signal.aborted) setLive({ error: true })
      })
    return () => controller.abort()
  }, [term, attempt, accessToken])

  const terms = term.split(/\s+/).map(normalize).filter(Boolean)
  const catalogMatches = catalog.filter((product) => {
    const keywords = normalize([product.name, product.brand, product.category, product.description, product.keywords].join(' '))
    return terms.every((word) => keywords.includes(word))
  })
  const otherCatalogMatches = live?.products && !live.budgetApplied
    ? catalogMatches.filter((product) => !live.searchedStores.includes(product.brand))
    : []
  const candidates = live?.products
    ? [...live.products, ...otherCatalogMatches]
    : catalogMatches
  const withSavedStore = (product) => ({ ...product, saved: matchesSavedStore(product.url, savedStores ?? []) })
  const catalogProducts = (term && !live ? [] : candidates)
    .map(withSavedStore)
    .sort((first, second) => Number(Boolean(first.fitNote)) - Number(Boolean(second.fitNote))
      || Number(second.saved) - Number(first.saved))
  const seen = new Set(catalogProducts.map((product) => productLocationKey(product.url)))
  const webProducts = []
  for (const listing of web.result?.listings ?? []) {
    const key = productLocationKey(listing.url)
    if (seen.has(key)) continue
    seen.add(key)
    webProducts.push(withSavedStore({
      ...listing,
      brand: webRetailerName(listing.retailer),
      category: listing.category ?? 'Other',
      webListing: true,
    }))
  }
  webProducts.sort((first, second) => Number(second.saved) - Number(first.saved))
  const combined = live?.budgetApplied
    ? [...catalogProducts, ...webProducts]
    : mixProducts(catalogProducts, webProducts)
  const categories = [...new Set([category, ...combined.map((product) => product.category)].filter(Boolean))].sort()
  const brands = [...new Set([brand, ...combined.map((product) => product.brand)].filter(Boolean))].sort()
  const products = combined.filter((product) => (
    (!category || product.category === category) && (!brand || product.brand === brand)
  ))
  const loadingCatalog = Boolean(term && !live)
  const loading = loadingCatalog || web.loading
  const unverifiedCount = products.filter((product) => product.webListing).length
  const incomplete = live?.error || live?.unavailableStores?.length > 0

  function retrySearch() {
    setLive(null)
    setAttempt((count) => count + 1)
  }

  useEffect(() => {
    if (selected) dialog.current.showModal()
  }, [selected])

  return (
    <>
      {term && (
        <div className="mb-4 text-sm text-stone-700">
          {loadingCatalog && <p role="status">Searching connected stores…</p>}
          {web.loading && <p role="status">Searching retailer websites…</p>}
          {live?.searchedStores?.length > 0 && (
            <p>
              {live.searchMode === 'ai' ? 'AI searched ' : 'Live search at '}{live.searchedStores.join(' and ')}
              {otherCatalogMatches.length > 0 ? ' · Also showing catalog picks' : ''}
            </p>
          )}
          {accessToken && live?.searchMode === 'keyword' && <p>Used keyword search.</p>}
          {live?.searchedStores?.length === 0 && <p>Enter a product name to search live stores.</p>}
          {web.result?.status === 'unavailable' && (
            <p role="status">
              Web search is temporarily unavailable.{' '}
              <button type="button" className="cursor-pointer underline underline-offset-4" onClick={web.retry}>Retry web search</button>
            </p>
          )}
          {incomplete && (
            <p role="status">
              {live.error
                ? 'Live search is temporarily unavailable.'
                : `Couldn’t search ${live.unavailableStores.join(' and ')}.`}{' '}
              <button
                type="button"
                className="cursor-pointer underline underline-offset-4"
                onClick={retrySearch}
              >Try again</button>
            </p>
          )}
        </div>
      )}
      <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-stone-300 py-3">
        <div className="grid gap-1 text-xs font-medium">
          <label htmlFor="explore-category">Category</label>
          <select id="explore-category" className="explore-filter" disabled={loading && combined.length === 0} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>
        <div className="grid gap-1 text-xs font-medium">
          <label htmlFor="explore-brand">Brand or retailer</label>
          <select id="explore-brand" className="explore-filter" disabled={loading && combined.length === 0} value={brand} onChange={(event) => setBrand(event.target.value)}>
            <option value="">All brands and retailers</option>
            {brands.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>
        <p role="status" className="min-w-0 basis-full wrap-anywhere text-sm text-stone-700 sm:ms-auto sm:basis-auto sm:pb-2">
          {(!loading || products.length > 0) && (
            <>
              {live?.budgetApplied && unverifiedCount > 0
                ? `${products.length - unverifiedCount} within budget · ${unverifiedCount} with price unverified`
                : <>{products.length} {products.length === 1 ? 'product' : 'products'}</>}
              {term && <> for “{term}”</>}
            </>
          )}
        </p>
      </div>

      {products.length > 0 ? (
        <ul aria-label="Products" className="columns-2 gap-3 md:columns-3 md:gap-5 xl:columns-4 2xl:columns-5">
          {products.map((product, index) => (
            <li key={productLocationKey(product.url)} className="mb-5 break-inside-avoid md:mb-7">
              <button
                type="button"
                className={`group block w-full cursor-pointer rounded-sm text-left ${product.webListing ? 'min-h-36 rounded-md border border-stone-300 bg-[#fffcf6] p-4 hover:border-stone-500' : ''}`}
                onClick={() => setSelected(product)}
                aria-haspopup="dialog"
              >
                {product.webListing ? (
                  <span className="block text-xs font-medium text-stone-700">Web listing</span>
                ) : (
                  <span className="block overflow-hidden rounded-md bg-[#eae4d9]" style={{ aspectRatio: product.ratio }}>
                    <img
                      src={product.image}
                      alt=""
                      loading={index < 4 ? 'eager' : 'lazy'}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="block size-full object-cover object-[center_35%] motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]"
                    />
                  </span>
                )}
                <span className="mt-2 block wrap-anywhere text-sm font-semibold leading-snug group-hover:underline md:text-base">{product.name}</span>
                <span className="mt-1 flex flex-wrap justify-between gap-x-2 gap-y-1 wrap-anywhere text-xs leading-snug text-stone-700 md:text-sm">
                  <span>{product.brand}</span>
                  {product.price && <span>{product.priceFrom ? 'From ' : ''}{rupees.format(product.price)}</span>}
                </span>
                {product.webListing && <span className="mt-1 block text-xs text-stone-700">Price and stock unverified</span>}
                {savedStores && <span className="mt-1 block text-xs text-stone-700">{product.saved ? 'Saved store' : 'Not in your stores'}</span>}
                {product.preOrder && <span className="mt-1 block text-xs text-stone-700">Pre-order</span>}
                {product.fitNote && <span className="mt-1 block text-xs text-stone-700">{product.fitNote}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : !loading ? (
        <div className="rounded-md bg-[#eee8de] px-5 py-6">
          <p className="font-medium">No matching products.</p>
          <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
            {(category || brand) && (
              <button
                type="button"
                className="min-h-9 cursor-pointer underline underline-offset-4"
                onClick={() => {
                  setCategory('')
                  setBrand('')
                }}
              >Clear filters</button>
            )}
            {term && <a href="#/explore" className="inline-flex min-h-9 items-center underline underline-offset-4">Clear search</a>}
          </div>
        </div>
      ) : null}

      {!webProducts.length && (
        <WebCollections collections={web.result?.collections} savedStores={savedStores} />
      )}
      {term && <RetailerSearch term={term} expanded={!loading && products.length === 0} />}

      <dialog
        ref={dialog}
        onClose={() => setSelected(null)}
        aria-labelledby="explore-product-name"
        className="explore-dialog"
      >
        {selected && (
          <div className={`relative grid ${selected.image ? 'sm:grid-cols-2' : ''}`}>
            <form method="dialog" className="absolute right-3 top-3">
              <button type="submit" className="min-h-11 cursor-pointer rounded-full border border-stone-300 bg-[#fffcf6] px-4 text-sm font-medium">Close</button>
            </form>
            {selected.image && (
              <div className="bg-[#eae4d9]">
                <img src={selected.image} alt={selected.name} referrerPolicy="no-referrer" className="mx-auto block max-h-[46svh] w-full object-contain sm:max-h-[72svh]" />
              </div>
            )}
            <div className={`self-center px-5 pb-6 sm:px-8 sm:py-16 ${selected.image ? 'pt-6' : 'pt-16'}`}>
              <p className="wrap-anywhere text-sm font-medium text-stone-700">{selected.brand}</p>
              {savedStores && <p className="mt-1 text-xs text-stone-700">{matchesSavedStore(selected.url, savedStores) ? 'Saved store' : 'Not in your stores'}</p>}
              <h2 id="explore-product-name" className="mt-2 wrap-anywhere font-serif text-3xl leading-tight tracking-tight">{selected.name}</h2>
              {selected.description && <p className="mt-3 text-sm leading-relaxed">{selected.description}</p>}
              {selected.price && <p className="mt-4 text-lg font-semibold">{selected.priceFrom ? 'From ' : ''}{rupees.format(selected.price)}</p>}
              {selected.preOrder && <p className="mt-2 text-sm">Pre-order</p>}
              {selected.fitNote && <p className="mt-2 text-sm">{selected.fitNote}</p>}
              <p className="mt-3 text-xs leading-relaxed text-stone-700">
                {selected.webListing ? 'Price and stock unverified. ' : ''}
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
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
