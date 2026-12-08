import { useEffect, useState } from 'react'
import { listStores } from '../stores/storesApi.js'
import ExploreResults from './ExploreResults.jsx'

export default function ExplorePage({ headingRef, query, accessToken }) {
  const term = query.get('q')?.trim().slice(0, 120)
  const [savedStores, setSavedStores] = useState(null)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [term])

  useEffect(() => {
    if (!accessToken) return
    const controller = new AbortController()
    listStores(accessToken, controller.signal)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load saved stores')
        return response.json()
      })
      .then((stores) => {
        if (!controller.signal.aborted && Array.isArray(stores)) setSavedStores(stores)
      })
      .catch(() => {
        if (!controller.signal.aborted) setSavedStores(null)
      })
    return () => controller.abort()
  }, [accessToken])

  return (
    <main aria-labelledby="explore-heading" className="mx-auto w-full max-w-[100rem] px-4 py-7 sm:px-8 sm:py-10">
      <h1 id="explore-heading" ref={headingRef} tabIndex={-1} className="mb-5 font-serif text-5xl leading-none tracking-tight sm:mb-8 sm:text-7xl">
        Explore
      </h1>
      <ExploreResults key={term ?? ''} term={term} accessToken={accessToken} savedStores={savedStores} />
    </main>
  )
}
