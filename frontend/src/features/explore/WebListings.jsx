import { useEffect, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import { matchesSavedStore, productLocationKey } from './storePreferences.js'

export default function WebListings({ term, accessToken, savedStores, catalogProducts }) {
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiOrigin}/api/explore/search/web`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: term }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Web search failed')
        return response.json()
      })
      .then((data) => {
        if (!Array.isArray(data.listings)) throw new Error('Invalid web search results')
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ status: 'unavailable', listings: [] })
      })
    return () => controller.abort()
  }, [accessToken, term])

  if (result?.status === 'disabled') return null

  const shown = new Set(catalogProducts.map((product) => productLocationKey(product.url)))
  const directListings = (result?.listings ?? []).filter((listing) => {
    const key = productLocationKey(listing.url)
    if (shown.has(key)) return false
    shown.add(key)
    return true
  })
  const browsingCollections = directListings.length === 0 && (result?.collections?.length ?? 0) > 0
  const listings = (browsingCollections ? result.collections : directListings).map((listing, index) => ({
    ...listing,
    saved: matchesSavedStore(listing.url, savedStores ?? []),
    domain: new URL(listing.url).hostname.replace(/^www\./, ''),
    group: Math.floor(index / 3),
  })).sort((first, second) => first.group - second.group || Number(second.saved) - Number(first.saved))

  return (
    <section aria-labelledby="explore-web-heading" className="mt-8 border-t border-stone-300 py-5">
      <h2 id="explore-web-heading" className="font-serif text-2xl">More results from the web</h2>
      {!result && <p role="status" className="mt-2 text-sm text-stone-700">Searching retailer websites…</p>}
      {result?.status === 'unavailable' && <p role="status" className="mt-2 text-sm text-stone-700">Web search is temporarily unavailable.</p>}
      {result?.status === 'ok' && listings.length === 0 && (
        <p className="mt-2 text-sm text-stone-700">No additional product listings found.</p>
      )}
      {listings.length > 0 && (
        <>
          <p className="mt-2 text-sm text-stone-700">
            {browsingCollections
              ? 'No direct product listings found. Browse these retailer collections.'
              : 'Prices and stock are unverified. Check the retailer listing before buying.'}
          </p>
          <ul className="mt-4 divide-y divide-stone-300">
            {listings.map((listing) => (
              <li key={listing.url} className="py-3">
                <a
                  href={listing.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wrap-anywhere font-medium underline underline-offset-4"
                >{listing.name} <span aria-hidden="true">↗</span></a>
                <p className="mt-1 wrap-anywhere text-sm text-stone-700">
                  {listing.retailer !== listing.domain ? `${listing.retailer} · ` : ''}{listing.domain}
                  {savedStores && (listing.saved ? ' · Saved store' : ' · Not in your stores')}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
