import { useEffect, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import SaveProduct from '../collections/SaveProduct.jsx'

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

function ProductGallery({ images, title, groups, group, onGroupChange }) {
  const visible = groups[group] ?? images
  return (
    <section aria-label="Product gallery" className="min-w-0 self-start">
      {Object.keys(groups).length > 0 && (
        <div aria-label="Photo filters" role="group" className="flex flex-wrap gap-2 bg-[#fffcf6] px-4 py-3 pr-24 sm:pr-4">
          {['All photos', ...Object.keys(groups)].map((option) => (
            <button key={option} type="button" aria-pressed={group === option} onClick={() => onGroupChange(option)}
              className="min-h-9 rounded-full border border-stone-300 px-3 text-xs aria-pressed:border-[#56624a] aria-pressed:bg-[#e8ecdf]">
              {option === 'All photos' ? option : `${option}’s photos`}
            </button>
          ))}
        </div>
      )}
      <div key={group} role="region" aria-label="Product photos" tabIndex={visible.length > 1 ? 0 : undefined}
        className="max-h-[58svh] space-y-1 overflow-y-auto bg-[#ece6dc] sm:max-h-[79svh]">
        {visible.map((url, index) => (
          <img key={url} src={url} alt={`${title}, photo ${index + 1} of ${visible.length}`}
            loading={index === 0 ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
            className="block h-[min(52svh,34rem)] w-full object-contain sm:h-[min(65svh,42rem)]" />
        ))}
      </div>
    </section>
  )
}

function VariantChoices({ variant, variants, names, onSelect }) {
  return names.map((name, index) => {
    const previous = names.slice(0, index)
    const matching = variants.filter((item) => previous.every((key) => item.options[key] === variant.options[key]))
    const values = [...new Set(matching.map((item) => item.options[name]))]
    return (
      <fieldset key={name} className="mt-3 min-w-0">
        <legend className="text-xs font-semibold text-stone-700">{name}</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {values.map((value) => {
            const options = matching.filter((item) => item.options[name] === value && item.available)
            const next = options.find((item) =>
              names.slice(index + 1).every((key) => item.options[key] === variant.options[key])
            ) ?? options[0]
            return (
              <button key={value} type="button" aria-pressed={variant.options[name] === value}
                aria-label={next ? value : `${value} · Out of stock`} disabled={!next}
                onClick={() => onSelect(next)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-stone-300 px-2.5 text-sm aria-pressed:border-[#56624a] aria-pressed:bg-[#e8ecdf] disabled:text-stone-500">
                {value}{!next && <span aria-hidden="true">×</span>}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  })
}

export default function ExploreProductDetails({ product, accessToken }) {
  const [details, setDetails] = useState(null)
  const [unavailable, setUnavailable] = useState(false)
  const [chosen, setChosen] = useState(null)
  const [photoGroup, setPhotoGroup] = useState(null)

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
  const variants = details?.variants ?? []
  const active = chosen ?? variants.find((variant) => variant.available) ?? variants[0]
  const groups = details?.photo_groups ?? {}
  const group = photoGroup ?? (groups[active?.photo_group] ? active.photo_group : 'All photos')
  const shopUrl = new URL(product.url)
  if (active?.id) shopUrl.searchParams.set('variant', active.id)
  const policies = Object.entries(product.policies ?? {})
  const coupons = details?.coupons ?? []

  return (
    <div className="relative grid min-w-0 sm:grid-cols-[1.15fr_1fr]">
      <form method="dialog" className="absolute right-3 top-3 z-10">
        <button type="submit" autoFocus
          className="min-h-11 rounded-full border border-stone-300 bg-[#fffcf6] px-4 text-sm font-medium hover:bg-[#eee7db]">Close</button>
      </form>
      <ProductGallery images={images} title={product.name} groups={groups} group={group} onGroupChange={setPhotoGroup} />
      <div className="min-w-0 px-5 py-6 sm:px-8 sm:pb-8 sm:pt-16">
        <h2 id="explore-product-name" className="wrap-anywhere font-serif text-2xl leading-tight tracking-tight md:text-3xl">
          {product.name}
        </h2>
        <p className="mt-2 text-lg font-semibold tabular-nums">
          {product.priceFrom ? 'From ' : ''}{rupees.format(product.price)}
        </p>
        {active?.available && active.discount && <p className="mt-1 text-sm font-medium text-[#43543b]">{active.discount}% off this option</p>}
        {active && (
          <p aria-live="polite" className={active.available ? 'mt-2 text-sm text-[#43543b]' : 'mt-2 text-sm font-medium text-red-800'}>
            {!active.available ? 'Out of stock' : product.preOrder ? 'Pre-order' : active.quantity ? `${active.quantity} in stock` : 'In stock'}
          </p>
        )}
        {!active && product.preOrder && <p className="mt-1 text-sm text-stone-700">Pre-order</p>}
        {active && (
          <VariantChoices variant={active} variants={variants} names={details.option_names ?? []}
            onSelect={(variant) => { setChosen(variant); setPhotoGroup(null) }} />
        )}
        {coupons.length > 0 && (
          <div className="mt-4 text-sm">
            <p className="font-medium">Retailer-listed coupon codes</p>
            <ul className="mt-1.5 flex flex-wrap gap-2">
              {coupons.map((code) => <li key={code} className="rounded bg-[#eee7db] px-2 py-1 font-mono text-xs">{code}</li>)}
            </ul>
            <p className="mt-1 text-xs text-stone-700">Check eligibility at checkout.</p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3 [&>div]:mt-0">
          <a href={shopUrl.href} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#2b3424] px-4 py-2 text-sm font-medium text-white hover:bg-[#3c4732]">
            Shop at {product.brand} <span aria-hidden="true">↗</span>
          </a>
          <SaveProduct accessToken={accessToken} product={product} />
        </div>
        {policies.length > 0 && (
          <section aria-labelledby="retailer-policies" className="mt-5 border-t border-stone-300 pt-3">
            <h3 id="retailer-policies" className="text-sm font-semibold">Retailer policies</h3>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {policies.map(([label, url]) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{label} <span aria-hidden="true">↗</span></a>
                </li>
              ))}
            </ul>
          </section>
        )}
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
