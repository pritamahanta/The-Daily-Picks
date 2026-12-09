import { useEffect, useRef, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import SaveProduct from '../collections/SaveProduct.jsx'

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

function ProductGallery({ images, title }) {
  const viewport = useRef(null)
  const [active, setActive] = useState(0)
  const multiple = images.length > 1

  function showPhoto(index) {
    const element = viewport.current
    if (!element || index < 0 || index >= images.length) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ left: index * element.clientWidth, behavior: reduceMotion ? 'instant' : 'smooth' })
  }

  function selectWithKeyboard(event) {
    if (!multiple || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    showPhoto(active + (event.key === 'ArrowRight' ? 1 : -1))
  }

  function onScroll(event) {
    const { scrollLeft, clientWidth } = event.currentTarget
    if (clientWidth) setActive(Math.max(0, Math.min(images.length - 1, Math.round(scrollLeft / clientWidth))))
  }

  return (
    <section aria-label="Product gallery" className="min-w-0 self-start">
      <div ref={viewport} role="region" aria-label="Product photos"
        tabIndex={multiple ? 0 : undefined} onKeyDown={selectWithKeyboard} onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain bg-[#ece6dc] scrollbar-none">
        {images.map((url, index) => (
          <div key={url} className="flex h-[min(52svh,32rem)] w-full shrink-0 snap-start items-center justify-center sm:h-[min(64svh,40rem)]">
            <img src={url} alt={`${title}, photo ${index + 1} of ${images.length}`}
              loading={index === 0 ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
              className="h-full w-full select-none object-contain" draggable={false} />
          </div>
        ))}
      </div>
      {multiple && (
        <div className="px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm text-stone-700">
            <button type="button" onClick={() => showPhoto(active - 1)} disabled={active === 0}
              className="min-h-10 min-w-10 rounded-full border border-stone-300 disabled:opacity-35" aria-label="Previous photo">←</button>
            <p role="status">{active + 1} / {images.length}</p>
            <button type="button" onClick={() => showPhoto(active + 1)} disabled={active === images.length - 1}
              className="min-h-10 min-w-10 rounded-full border border-stone-300 disabled:opacity-35" aria-label="Next photo">→</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Photo thumbnails">
            {images.map((url, index) => (
              <button key={url} type="button" aria-label={`Show photo ${index + 1}`}
                aria-current={active === index ? 'true' : undefined} onClick={() => showPhoto(index)}
                className="h-14 w-12 shrink-0 overflow-hidden rounded-md border-2 border-transparent aria-[current=true]:border-[#56624a]">
                <img src={url.replace(/width=\d+$/, 'width=160')} alt="" loading="lazy" referrerPolicy="no-referrer"
                  className="size-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

export default function ExploreProductDetails({ product, accessToken }) {
  const [details, setDetails] = useState(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams({ url: product.url })
    fetch(`${apiOrigin}/api/explore/product?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Product details unavailable')
        const data = await response.json()
        if (!controller.signal.aborted) setDetails(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true)
      })
    return () => controller.abort()
  }, [accessToken, product.url])

  const images = details?.images?.length ? details.images : [product.image]
  const facts = Object.entries(details?.facts ?? {})

  return (
    <div className="relative grid min-w-0 sm:grid-cols-[1.15fr_1fr]">
      <form method="dialog" className="absolute right-3 top-3 z-10">
        <button type="submit" autoFocus
          className="min-h-11 rounded-full border border-stone-300 bg-[#fffcf6] px-4 text-sm font-medium hover:bg-[#eee7db]">Close</button>
      </form>
      <ProductGallery key={images[0]} images={images} title={product.name} />
      <div className="min-w-0 px-5 py-6 sm:px-8 sm:pb-8 sm:pt-16">
        <h2 id="explore-product-name" className="wrap-anywhere font-serif text-2xl leading-tight tracking-tight md:text-3xl">
          {product.name}
        </h2>
        <p className="mt-2 text-lg font-semibold tabular-nums">
          {product.priceFrom ? 'From ' : ''}{rupees.format(product.price)}
        </p>
        {product.preOrder && <p className="mt-1 text-sm text-stone-700">Pre-order</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3 [&>div]:mt-0">
          <a href={product.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#2b3424] px-4 py-2 text-sm font-medium text-white hover:bg-[#3c4732]">
            Shop at {product.brand} <span aria-hidden="true">↗</span>
          </a>
          <SaveProduct accessToken={accessToken} product={product} />
        </div>
        {details?.summary && <p className="mt-5 text-sm leading-relaxed">{details.summary}</p>}
        {facts.length > 0 && (
          <section className="mt-5 border-t border-stone-300 pt-4" aria-labelledby="explore-product-details">
            <h3 id="explore-product-details" className="mb-3 text-sm font-semibold">Product details</h3>
            <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm leading-relaxed">
              {facts.map(([label, value]) => (
                <div className="contents" key={label}>
                  <dt className="font-medium">{label}</dt>
                  <dd className="wrap-anywhere text-stone-700">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {details?.care && (
          <details className="mt-4 border-t border-stone-300 pt-3 text-sm">
            <summary className="w-fit cursor-pointer font-medium">Care instructions</summary>
            <p className="mt-2 leading-relaxed text-stone-700">{details.care}</p>
          </details>
        )}
        {unavailable && product.description && (
          <details className="mt-4 border-t border-stone-300 pt-3 text-sm">
            <summary className="w-fit cursor-pointer font-medium">Listing description</summary>
            <p className="mt-2 leading-relaxed text-stone-700">{product.description}</p>
          </details>
        )}
        {product.matchReason && (
          <p className="mt-4 border-t border-stone-300 pt-3 text-sm text-stone-700">{product.matchReason}</p>
        )}
        {product.fitNote && <p className="mt-3 text-sm text-stone-700">{product.fitNote}</p>}
        <p className="mt-4 text-xs leading-relaxed text-stone-700">Check the retailer for current price and size availability.</p>
      </div>
    </div>
  )
}
