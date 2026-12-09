import { useEffect } from 'react'
import ExploreResults from './ExploreResults.jsx'

export default function ExplorePage({ headingRef, query, accessToken }) {
  const term = query.get('q')?.trim().slice(0, 120)
  const destination = term ? '#/explore?' + new URLSearchParams({ q: term }) : '#/explore'

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [term])

  return (
    <main aria-labelledby="explore-heading" className="mx-auto w-full max-w-[112rem] px-4 py-7 sm:px-8 sm:py-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-8">
        <h1 id="explore-heading" ref={headingRef} tabIndex={-1} className="font-serif text-5xl leading-none tracking-tight sm:text-7xl">
          Explore
        </h1>
        {accessToken && (
          <div className="flex flex-wrap gap-4 text-sm">
            <a href="#/saved" className="underline underline-offset-4">Saved items</a>
            <a href="#/stores" className="underline underline-offset-4">My Stores</a>
            <a href="#/preferences" className="underline underline-offset-4">Shopping preferences</a>
          </div>
        )}
      </div>
      {accessToken && (
        <p className="mb-4 text-xs text-stone-700">
          Gemini can use your shopping preferences and recent saved and purchased product names to rank picks.
        </p>
      )}
      {accessToken ? (
        <ExploreResults key={term ? `search:${term}` : 'feed'} term={term} accessToken={accessToken} />
      ) : (
        <div className="rounded-md bg-[#eee8de] px-5 py-6 text-sm">
          <p>Sign in to discover products from your saved stores.</p>
          <a href={'#/sign-in?' + new URLSearchParams({ next: destination })}
            className="mt-2 inline-flex min-h-9 items-center underline underline-offset-4">
            Sign in to Explore
          </a>
        </div>
      )}
    </main>
  )
}
