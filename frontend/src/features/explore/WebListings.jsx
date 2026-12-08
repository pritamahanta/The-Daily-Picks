import { useEffect, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import { matchesSavedStore, productLocationKey } from './storePreferences.js'

export function useWebListings(term, accessToken) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!accessToken || !term) return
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
  }, [accessToken, term, attempt])

  function retry() {
    setResult(null)
    setAttempt((count) => count + 1)
  }

  return { result, loading: Boolean(term && accessToken && !result), retry }
}

export function WebCollections({ collections, savedStores }) {
  if (!collections?.length) return null

  return (
    <section aria-labelledby="explore-collections-heading" className="mt-8 border-t border-stone-300 py-5">
      <h2 id="explore-collections-heading" className="font-serif text-2xl">Browse retailer collections</h2>
      <ul className="mt-4 divide-y divide-stone-300">
        {collections.map((listing) => (
          <li key={productLocationKey(listing.url)} className="py-3">
            <a
              href={listing.url}
              target="_blank"
              rel="noopener noreferrer"
              className="wrap-anywhere font-medium underline underline-offset-4"
            >{listing.name} <span aria-hidden="true">↗</span></a>
            <p className="mt-1 wrap-anywhere text-sm text-stone-700">
              {listing.retailer}
              {savedStores && (matchesSavedStore(listing.url, savedStores) ? ' · Saved store' : ' · Not in your stores')}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
