import { getStoresRevision, subscribeToStoreChanges } from '../stores/storesApi.js'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import { allStores, applyExploreView, checkedStores, storeIsVisible } from './exploreView.js'
import ExploreFilters from './ExploreFilters.jsx'
import ExploreProductDetails from './ExploreProductDetails.jsx'
import useListingImages from './useListingImages.js'

function cardTitle(product) {
  const brandNames = product.brand === 'House of Chikankari' ? [product.brand, 'HOC'] : [product.brand]
  const prefix = brandNames.find((brand) => product.name.toLowerCase().startsWith(brand.toLowerCase() + ' '))
  const name = prefix ? product.name.slice(prefix.length).trimStart() : product.name
  return name.replace(/\s*\(pre[- ]?order\)\s*$/i, '').trim() || product.name
}

const scopeMessages = {
  no_stores: 'Add stores to see their products here.',
  no_catalogs: 'Your saved stores don’t have searchable catalogs yet.',
  retailer_not_saved: 'Add that retailer to My Stores to search its catalog.',
}

const feedPageSize = 24
const feedRatios = [0.76, 1.13, 0.63, 0.87, 0.71, 0.97, 0.67, 0.81, 1.03, 0.73, 0.91]
const feedColumns = 'columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 md:gap-4'

function ProductGrid({ children, label }) {
  const grid = useRef(null)

  useLayoutEffect(() => {
    const cards = Array.from(grid.current.children)
    function resizeCards() {
      const heights = cards.map((card) => card.firstElementChild.getBoundingClientRect().height)
      cards.forEach((card, index) => {
        card.style.gridRowEnd = `span ${Math.max(1, Math.ceil((heights[index] + 16) / 4))}`
      })
    }
    resizeCards()
    const observer = new ResizeObserver(resizeCards)
    cards.forEach((card) => observer.observe(card.firstElementChild))
    return () => observer.disconnect()
  }, [children])

  return (
    <ul ref={grid} aria-label={label}
      className="grid auto-rows-[4px] grid-cols-2 items-start gap-x-2.5 sm:grid-cols-3 md:gap-x-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {children}
    </ul>
  )
}

function interleaveProducts(products, groupBy) {
  const stores = new Map()
  for (const product of products) {
    const key = groupBy(product)
    const group = stores.get(key) ?? []
    group.push(product)
    stores.set(key, group)
  }
  const groups = [...stores.values()]
  const depth = Math.max(0, ...groups.map((group) => group.length))
  return Array.from({ length: depth }, (_, index) => groups.map((group) => group[index]).filter(Boolean)).flat()
}

function ProductTile({ product, index, image, onImageError, onSelect }) {
  const className = 'group block w-full cursor-pointer rounded-sm text-left'
  const tile = (
    <>
      {image && (
        <span className="block overflow-hidden rounded-xl bg-[#eae4d9]"
          style={{ aspectRatio: feedRatios[index % feedRatios.length] }}>
          <img src={image} alt="" loading={index < 8 ? 'eager' : 'lazy'} decoding="async"
            referrerPolicy="no-referrer" onError={() => onImageError(product.url, image)}
            className="block size-full object-cover object-[center_35%] motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]" />
        </span>
      )}
      <span className="mt-1.5 block truncate px-0.5 font-sans text-[13px] font-medium leading-snug tracking-[-0.01em]"
        title={product.name}>{cardTitle(product)}</span>
    </>
  )
  if (product.external) {
    return (
      <a className={image ? className : `${className} border border-stone-200 bg-[#fffcf6] p-3 hover:border-stone-400`}
        href={product.url} target="_blank" rel="noopener noreferrer"
        aria-label={`View ${product.name} at ${product.brand}`}>
        {tile}
        <span className="mt-1 block px-0.5 text-xs text-stone-600">View at {product.brand}</span>
      </a>
    )
  }
  return (
    <button type="button" className={className} aria-haspopup="dialog" aria-label={product.name}
      onClick={() => onSelect(product)}>
      {tile}
    </button>
  )
}

export default function ExploreResults({ term, accessToken, openFilters, exploreUpdate, onExploreUpdateApplied }) {
  const [storeView, setStoreView] = useState(allStores)
  const [order, setOrder] = useState('relevance')
  const [selected, setSelected] = useState(null)
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [featured, setFeatured] = useState(null)
  const [feedLimit, setFeedLimit] = useState(feedPageSize)
  const storeRevision = useSyncExternalStore(subscribeToStoreChanges, getStoresRevision)
  const dialog = useRef(null)
  const sentinel = useRef(null)
  const isFeed = !term

  useEffect(() => {
    const controller = new AbortController()
    let retryTimer
    const request = { headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal }
    if (term) {
      request.method = 'POST'
      request.headers['Content-Type'] = 'application/json'
      request.body = JSON.stringify({ q: term })
    }
    async function load({ canRetry }) {
      let response
      try {
        response = await fetch(`${apiOrigin}/api/explore/${term ? 'search/ai' : 'feed'}`, request)
        if (!response.ok) throw new Error('Saved-store search failed')
        const data = await response.json()
        if (![data.products, data.searchedStores, data.unavailableStores].every(Array.isArray)) {
          throw new Error('Invalid search results')
        }
        if (controller.signal.aborted) return
        const hasProducts = data.products.length || data.webListings?.length
        if (canRetry && !hasProducts && !data.searchedStores.length && data.unavailableStores.length) {
          retryTimer = window.setTimeout(() => load({ canRetry: false }), 800)
        } else {
          setResult(data)
        }
      } catch {
        if (controller.signal.aborted) return
        if (canRetry && (!response || [502, 503, 504].includes(response.status))) {
          retryTimer = window.setTimeout(() => load({ canRetry: false }), 800)
        } else {
          setResult({ error: true })
        }
      }
    }
    load({ canRetry: !term })
    return () => {
      controller.abort()
      window.clearTimeout(retryTimer)
    }
  }, [term, attempt, accessToken, storeRevision])

  useEffect(() => {
    if (selected) dialog.current.showModal()
  }, [selected])

  function retrySearch() {
    setResult(null)
    setFeedLimit(feedPageSize)
    setAttempt((count) => count + 1)
  }

  useEffect(() => {
    setFeatured(null)
  }, [storeRevision])

  useEffect(() => {
    if (!exploreUpdate) return
    if (exploreUpdate.view) {
      setStoreView((current) => applyExploreView(current, exploreUpdate.view))
      if (exploreUpdate.view.sort !== 'keep') setOrder(exploreUpdate.view.sort)
    } else if (isFeed) {
      setFeatured(exploreUpdate)
      if (exploreUpdate.store_name) {
        const name = exploreUpdate.products?.[0]?.brand ?? exploreUpdate.webListings?.[0]?.brand ?? exploreUpdate.store_name
        setStoreView((current) => applyExploreView(current, { mode: 'add', include_stores: [name], exclude_stores: [] }))
      }
    } else {
      return
    }
    setFeedLimit(feedPageSize)
    window.scrollTo(0, 0)
    onExploreUpdateApplied?.()
  }, [isFeed, exploreUpdate, onExploreUpdateApplied])

  const scopeMessage = scopeMessages[result?.scope]
  const searched = result?.searchedStores ?? []
  const unavailable = result?.unavailableStores ?? []
  const storeLinks = (result?.webListings ?? []).map((item) => ({ ...item, external: true }))
  const catalogProducts = result?.products ?? []
  const featuredProducts = [
    ...(featured?.products ?? []),
    ...(featured?.webListings ?? []).map((item) => ({ ...item, external: true })),
  ]
  const feedProducts = new Map(featuredProducts.map((item) => [item.url, item]))
  for (const item of [...storeLinks, ...catalogProducts]) {
    if (!feedProducts.has(item.url)) feedProducts.set(item.url, item)
  }
  const candidates = isFeed
    ? interleaveProducts([...feedProducts.values()], (product) => product.brand)
    : interleaveProducts([...catalogProducts, ...storeLinks], (product) => Boolean(product.external))
  const brands = [...new Set([
    ...(storeView.include ?? []), ...storeView.exclude, ...candidates.map((product) => product.brand),
  ])].sort()
  const selectedStores = checkedStores(brands, storeView)
  const allStoresSelected = storeView.include === null && !storeView.exclude.length
  const products = candidates.filter((product) => storeIsVisible(product.brand, storeView))
  if (order === 'lowest-price') {
    products.sort((first, second) => (first.price ?? Number.MAX_VALUE) - (second.price ?? Number.MAX_VALUE))
  }

  const visibleProducts = isFeed ? products.slice(0, feedLimit) : products
  const { imageFor, imageFailed } = useListingImages(visibleProducts, accessToken)
  const hasMore = isFeed && visibleProducts.length < products.length

  useEffect(() => {
    if (!hasMore || !sentinel.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        setFeedLimit((limit) => limit + feedPageSize)
      }
    }, { rootMargin: '200px 0px' })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [hasMore, feedLimit, storeView, order])

  const filters = (
    <ExploreFilters accessToken={accessToken} stores={brands} unavailable={unavailable} selectedStores={selectedStores}
      allStoresSelected={allStoresSelected} order={order}
      onStoresChange={(value) => {
        setStoreView((current) => {
          const next = typeof value === 'function' ? value(checkedStores(brands, current)) : value
          return !next.length && typeof value !== 'function' ? allStores : { include: next, exclude: [] }
        })
        setFeedLimit(feedPageSize)
      }}
      onOrderChange={(value) => { setOrder(value); setFeedLimit(feedPageSize) }}
      onPreferencesSaved={retrySearch} openByDefault={openFilters} />
  )

  if (!result && !featured) {
    return (
      <>
        {filters}
        <p role="status" className="mb-4 text-sm text-stone-700">
          {isFeed ? 'Loading picks from your stores…' : 'Searching your stores…'}
        </p>
        {isFeed && (
          <div aria-hidden="true" className={feedColumns}>
            {Array.from({ length: 12 }, (_, index) => (
              <div key={index} className="mb-4 break-inside-avoid rounded-xl bg-stone-200 motion-safe:animate-pulse"
                style={{ aspectRatio: feedRatios[index % feedRatios.length] }} />
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      {filters}
      {isFeed && candidates.length > 0 && (
        <h2 className="mb-4 font-serif text-2xl tracking-tight">From your stores</h2>
      )}
      {(result?.error || unavailable.length > 0) && (
        <p role="status" className="mb-4 text-sm text-stone-700">
          {result?.error ? 'Your stores couldn’t be loaded right now.' : 'Some stores couldn’t be loaded.'}{' '}
          <button type="button" className="cursor-pointer underline underline-offset-4" onClick={retrySearch}>Try again</button>
        </p>
      )}
      {result?.unpricedStoresOmitted && (
        <p className="mb-4 text-sm text-stone-700">Stores without product prices are excluded from this budget search.</p>
      )}
      {!isFeed && candidates.length > 0 && (
        <p className="mb-4 text-sm text-stone-700">
          {products.length} {products.length === 1 ? 'product' : 'products'} for “{term}”
        </p>
      )}
      {products.length > 0 ? (
        <ProductGrid label={isFeed ? 'Discovery picks' : 'Search results'}>
          {visibleProducts.map((product, index) => (
            <li key={product.url} className="min-w-0">
              <ProductTile product={product} index={index} image={imageFor(product)} onImageError={imageFailed} onSelect={setSelected} />
            </li>
          ))}
        </ProductGrid>
      ) : !result?.error && !(isFeed && unavailable.length > 0 && searched.length === 0) && (
        <div className="rounded-md bg-[#eee8de] px-5 py-6">
          <p className="font-medium">
            {scopeMessage ?? (isFeed ? 'No products are available from your saved stores right now.' : searched.length || unavailable.length
              ? 'No products match this search in your stores.'
              : 'Enter a product name to search your stores.')}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
            {!allStoresSelected && (
              <button type="button" className="min-h-9 cursor-pointer underline underline-offset-4"
                onClick={() => { setStoreView(allStores); setFeedLimit(feedPageSize) }}>Clear filters</button>
            )}
            {!isFeed && <a href="#/explore" className="inline-flex min-h-9 items-center underline underline-offset-4">Clear search</a>}
          </div>
        </div>
      )}
      {hasMore && <div ref={sentinel} className="h-px" aria-hidden="true" />}
      <dialog
        ref={dialog}
        onClose={() => setSelected(null)}
        aria-labelledby="explore-product-name"
        className="explore-dialog"
      >
        {selected && <ExploreProductDetails key={selected.url} product={selected} accessToken={accessToken} />}
      </dialog>
    </>
  )
}
