import { useEffect } from 'react'
import ExploreResults from './ExploreResults.jsx'

export default function ExplorePage({ headingRef, query, accessToken }) {
  const term = query.get('q')?.trim().slice(0, 120)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [term])

  return (
    <main aria-labelledby="explore-heading" className="mx-auto w-full max-w-[100rem] px-4 py-7 sm:px-8 sm:py-10">
      <h1 id="explore-heading" ref={headingRef} tabIndex={-1} className="mb-5 font-serif text-5xl leading-none tracking-tight sm:mb-8 sm:text-7xl">
        Explore
      </h1>
      <ExploreResults key={term ?? ''} term={term} accessToken={accessToken} />
    </main>
  )
}
