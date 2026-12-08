import { useEffect, useRef, useState } from 'react'
import { catalog, retailers } from './catalog.js'

const categories = [...new Set(catalog.map(({ category }) => category))]
const brands = [...new Set(catalog.map(({ brand }) => brand))].sort()
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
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

export default function ExploreResults({ term = '' }) {
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [selected, setSelected] = useState(null)
  const dialog = useRef(null)
  const terms = term.split(/\s+/).map(normalize).filter(Boolean)
  const products = catalog.filter((product) => {
    const keywords = normalize([product.name, product.brand, product.category, product.description, product.keywords].join(' '))
    return (!category || product.category === category)
      && (!brand || product.brand === brand)
      && terms.every((word) => keywords.includes(word))
  })

  useEffect(() => {
    if (selected) dialog.current.showModal()
  }, [selected])

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-stone-300 py-3">
        <div className="grid gap-1 text-xs font-medium">
          <label htmlFor="explore-category">Category</label>
          <select id="explore-category" className="explore-filter" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>
        <div className="grid gap-1 text-xs font-medium">
          <label htmlFor="explore-brand">Brand</label>
          <select id="explore-brand" className="explore-filter" value={brand} onChange={(event) => setBrand(event.target.value)}>
            <option value="">All brands</option>
            {brands.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>
        <p role="status" className="min-w-0 basis-full wrap-anywhere text-sm text-stone-700 sm:ms-auto sm:basis-auto sm:pb-2">
          {products.length} {products.length === 1 ? 'product' : 'products'}{term && <> for “{term}”</>}
        </p>
      </div>

      {products.length > 0 ? (
        <ul aria-label="Products" className="columns-2 gap-3 md:columns-3 md:gap-5 xl:columns-4 2xl:columns-5">
          {products.map((product, index) => (
            <li key={product.url} className="mb-5 break-inside-avoid md:mb-7">
              <button
                type="button"
                className="group block w-full cursor-pointer rounded-sm text-left"
                onClick={() => setSelected(product)}
                aria-haspopup="dialog"
              >
                <span className="block overflow-hidden rounded-md bg-[#eae4d9]" style={{ aspectRatio: product.ratio }}>
                  <img
                    src={product.image}
                    alt=""
                    loading={index < 4 ? 'eager' : 'lazy'}
                    decoding="async"
                    className="block size-full object-cover object-[center_35%] motion-safe:transition-transform motion-safe:group-hover:scale-[1.035]"
                  />
                </span>
                <span className="mt-2 block text-sm font-semibold leading-snug group-hover:underline md:text-base">{product.name}</span>
                <span className="mt-1 flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs leading-snug text-stone-700 md:text-sm">
                  <span>{product.brand}</span>
                  {product.price && <span>{rupees.format(product.price)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-md bg-[#eee8de] px-5 py-6">
          <p className="font-medium">No matching products in the catalog.</p>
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
      )}

      {term && <RetailerSearch term={term} expanded={products.length === 0} />}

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
              <img src={selected.image} alt={selected.name} className="mx-auto block max-h-[46svh] w-full object-contain sm:max-h-[72svh]" />
            </div>
            <div className="self-center px-5 py-6 sm:px-8 sm:py-16">
              <p className="text-sm font-medium text-stone-700">{selected.brand}</p>
              <h2 id="explore-product-name" className="mt-2 font-serif text-3xl leading-tight tracking-tight">{selected.name}</h2>
              <p className="mt-3 text-sm leading-relaxed">{selected.description}</p>
              {selected.price && <p className="mt-4 text-lg font-semibold">{rupees.format(selected.price)}</p>}
              <p className="mt-3 text-xs leading-relaxed text-stone-700">Check the retailer for current price, sizes, and availability.</p>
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
