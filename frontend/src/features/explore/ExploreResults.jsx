const retailers = [
  { name: 'H&M India', domain: 'www2.hm.com/en_in' },
  { name: '5feet11', domain: '5feet11.com' },
]

export default function ExploreResults({ term }) {
  if (!term) {
    return <p className="text-sm text-stone-700">Search for a piece, style, or brand to find retailer listings.</p>
  }

  return (
    <section aria-label="Retailer search">
      <p className="wrap-anywhere text-sm text-stone-700">Search for “{term}” on these retailer sites via Google.</p>
      <ul className="mt-5 divide-y divide-stone-300 border-y border-stone-300">
        {retailers.map(({ name, domain }) => (
          <li key={domain}>
            <a
              href={`https://www.google.com/search?${new URLSearchParams({ q: `site:${domain} ${term}` })}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-14 items-center justify-between gap-4 text-sm font-medium hover:underline"
            >
              Search {name}
              <span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
