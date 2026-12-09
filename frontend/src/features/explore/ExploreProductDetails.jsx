import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import SaveProduct from '../collections/SaveProduct.jsx'
import { retailerPolicySummaries } from './retailerPolicySummaries.js'

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

const colorShades = {
  'off white': '#f5f0e6', 'butter yellow': '#f3db83', 'dark brown': '#493026',
  'coffee brown': '#624638', 'dark blue': '#30435a', 'powder blue': '#aec7d9',
  'dark grey': '#55565a', 'olive green': '#677347', 'khaki green': '#7c7b52',
  'lime yellow': '#d7c45b', 'royal blue': '#315ba6', 'rust red': '#9e4339',
  'washed blue': '#627d96', 'almond white': '#f1ebe0', 'steel grey': '#747780',
  'marl grey': '#b2b2b3', khaki: '#9b8a61',
  black: '#252528', white: '#fafafa', natural: '#ddcbb4', cream: '#f1e6cf',
  navy: '#283b58', blue: '#517aa3', chambray: '#7293a9', green: '#557455',
  beige: '#ccb79d', brown: '#775447', tan: '#ac8667', grey: '#a8a7a6',
  red: '#a73c42', maroon: '#73323f', burgundy: '#6b3040', pink: '#df9fa9',
  purple: '#855e92', lavender: '#b2a0c8', orange: '#d27b48', yellow: '#d8ae4d',
}

function colorShade(label) {
  const words = ' ' + label.toLowerCase().replace(/[^a-z]+/g, ' ').replace(/\bgray\b/g, 'grey').trim() + ' '
  return Object.entries(colorShades).find(([name]) => words.includes(' ' + name + ' '))?.[1]
}

function ColorSwatch({ label, selected, soldOut, onClick }) {
  const shade = colorShade(label)
  return (
    <button type="button" aria-pressed={selected} disabled={soldOut} onClick={onClick}
      aria-label={soldOut ? label + ' · Out of stock' : label} title={label}
      className="relative inline-flex size-9 items-center justify-center rounded-full border border-transparent p-1 text-xs disabled:opacity-50 aria-pressed:border-[#344532]">
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full border border-black/15"
        style={{ backgroundColor: shade }}>
        {!shade && '?'}
      </span>
      {soldOut && <span aria-hidden="true" className="absolute bottom-0 right-0 rounded-full bg-[#fffcf6] px-0.5 text-[#24201c]">×</span>}
    </button>
  )
}

function ZoomablePhoto({ url, alt, eager }) {
  const [zoomed, setZoomed] = useState(false)
  const viewport = useRef(null)

  useLayoutEffect(() => {
    const frame = viewport.current
    if (zoomed) frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2
  }, [zoomed])

  return (
    <div className="relative">
      <div ref={viewport} className={zoomed ? 'overflow-x-auto' : undefined}
        tabIndex={zoomed ? 0 : undefined} role={zoomed ? 'region' : undefined}
        aria-label={zoomed ? 'Pan enlarged photo horizontally' : undefined}>
        <img src={url} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
          className={zoomed ? 'block h-auto w-[160%] max-w-none' : 'block h-auto w-full'} />
      </div>
      <button type="button" onClick={() => setZoomed(!zoomed)} aria-label={(zoomed ? 'Zoom out of ' : 'Zoom in on ') + alt}
        className="absolute left-3 top-3 min-h-10 rounded-full border border-stone-300 bg-[#fffcf6] px-3 text-xs font-medium hover:bg-[#eee7db]">
        {zoomed ? 'Zoom out' : 'Zoom in'}
      </button>
    </div>
  )
}

function ProductGallery({ images, title, groups, preferredGroup }) {
  const [selection, setSelection] = useState(null)
  const groupNames = Object.keys(groups)
  const groupedImages = new Set(Object.values(groups).flat())
  const otherImages = images.filter((url) => !groupedImages.has(url))
  const group = selection ?? (groups[preferredGroup] ? preferredGroup : groupNames[0])
  const visible = groups[group] ?? otherImages
  return (
    <section aria-label="Product gallery" className="min-w-0 self-start">
      {groupNames.length > 0 && (
        <div aria-label="Photo filters" role="group" className="flex flex-wrap gap-2 bg-[#f2eee7] px-4 py-3 pr-24 sm:pr-4">
          {[...groupNames, ...(otherImages.length ? ['Other photos'] : [])].map((option) => (
            <button key={option} type="button" aria-pressed={group === option}
              onClick={() => setSelection(option)}
              className="min-h-9 rounded-full border border-stone-300 px-3 text-xs aria-pressed:border-[#56624a] aria-pressed:bg-[#e8ecdf]">
              {option === 'Other photos' ? option : option + '’s photos'}
            </button>
          ))}
        </div>
      )}
      <div key={group} role="region" aria-label="Product photos" tabIndex={visible.length ? 0 : undefined}
        className="max-h-[54svh] space-y-1 overflow-x-hidden overflow-y-auto bg-[#ece6dc] sm:max-h-none sm:overflow-visible">
        {visible.map((url, index) => (
          <ZoomablePhoto key={url} url={url} alt={title + ', photo ' + (index + 1)} eager={index === 0} />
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
      <fieldset key={name} className="mt-4 min-w-0">
        <legend className="text-xs font-medium">{name} <span className="ml-1 text-stone-600">{variant.options[name]}</span></legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {values.map((value) => {
            const options = matching.filter((item) => item.options[name] === value && item.available)
            const next = options.find((item) =>
              names.slice(index + 1).every((key) => item.options[key] === variant.options[key])
            ) ?? options[0]
            const selected = variant.options[name] === value
            return name === 'Color' ? (
              <ColorSwatch key={value} label={value} selected={selected} soldOut={!next} onClick={() => onSelect(next)} />
            ) : (
              <button key={value} type="button" aria-pressed={selected}
                aria-label={next ? value : value + ' · Out of stock'} disabled={!next} onClick={() => onSelect(next)}
                className="inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 border border-stone-300 px-2.5 text-sm aria-pressed:border-[#30382c] aria-pressed:bg-[#30382c] aria-pressed:text-white disabled:opacity-50">
                {value}{!next && <span aria-hidden="true">×</span>}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  })
}

function DetailSection({ title, children }) {
  return (
    <details className="group border-b border-stone-300">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="text-base group-open:hidden">+</span>
        <span aria-hidden="true" className="hidden text-base group-open:inline">−</span>
      </summary>
      <div className="space-y-3 pb-4 text-sm leading-relaxed text-stone-700">{children}</div>
    </details>
  )
}

function PolicyTerms({ terms }) {
  return (
    <dl className="space-y-3">
      {terms.map(([label, value]) => (
        <div key={label}>
          <dt className="font-medium text-[#24201c]">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

async function loadDetails(url, token, signal) {
  const query = new URLSearchParams({ url })
  const response = await fetch(apiOrigin + '/api/explore/product?' + query, {
    headers: { Authorization: 'Bearer ' + token },
    signal,
  })
  if (!response.ok) throw new Error('Product details unavailable')
  return response.json()
}

export default function ExploreProductDetails({ product, accessToken }) {
  const [listing, setListing] = useState(null)
  const [request, setRequest] = useState({ url: product.url })
  const [failedUrl, setFailedUrl] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [showAllColors, setShowAllColors] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    loadDetails(request.url, accessToken, controller.signal)
      .then((details) => {
        if (!controller.signal.aborted) {
          setListing((previous) => ({
            url: request.url,
            details,
            linkedColors: details.linked_colors?.length ? details.linked_colors : previous?.linkedColors ?? [],
          }))
          setChosen(null)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedUrl(request.url)
      })
    return () => controller.abort()
  }, [accessToken, request])

  const details = listing?.details
  const currentUrl = listing?.url ?? product.url
  const variants = details?.variants ?? []
  const active = chosen ?? variants.find((variant) => variant.available) ?? variants[0]
  const name = details?.name || product.name
  const preOrder = details?.pre_order || (currentUrl === product.url && product.preOrder)
  const price = active?.price ?? (currentUrl === product.url ? product.price : null)
  const priceFrom = active?.price == null && currentUrl === product.url && product.priceFrom
  const images = details?.images?.length ? details.images : currentUrl === product.url ? [product.image] : []
  const currentColor = active?.options.Color
  const otherColorImages = new Set(variants.filter((variant) => variant.options.Color !== currentColor).map((variant) => variant.image))
  const currentColorImages = new Set(variants.filter((variant) => variant.options.Color === currentColor).map((variant) => variant.image))
  const matchingColor = (url) => !currentColor || !otherColorImages.has(url) || currentColorImages.has(url)
  const galleryImages = [...new Set([active?.image, ...images.filter(matchingColor)].filter(Boolean))]
  const groups = Object.fromEntries(Object.entries(details?.photo_groups ?? {}).flatMap(([key, urls]) => {
    const matching = galleryImages.filter((url) => urls.includes(url))
    return matching.length ? [[key, matching]] : []
  }))
  const shopUrl = new URL(currentUrl)
  if (active?.id) shopUrl.searchParams.set('variant', active.id)
  const policy = retailerPolicySummaries[product.brand]
  const galleryKey = [currentUrl, currentColor, active?.options.Gender, ...galleryImages].join('|')
  const coupons = details?.coupons ?? []
  const linkedColors = (listing?.linkedColors ?? []).map(({ url, label }) => ({
    url,
    label: label.replace(/\s+Cropped(?:\s+Zip-Up(?:\s+Hoodie)?|\s+Fit Hoodie)?$/i, ''),
  }))
  const selectedColor = linkedColors.find((color) => color.url === currentUrl)
  const compactColors = showAllColors
    ? linkedColors
    : [...linkedColors.slice(0, 4), ...linkedColors.slice(4).filter((color) => color.url === currentUrl)]
  const facts = Object.entries(details?.facts ?? {})
  const description = details?.summary || (currentUrl === product.url && facts.length === 0 ? product.description : '')
  const loading = request.url !== failedUrl && currentUrl !== request.url
  const initialLoading = !listing && !failedUrl

  function selectListing(url) {
    if (url === request.url && url !== failedUrl) return
    setFailedUrl(null)
    setRequest({ url })
  }

  return (
    <div className="relative grid min-w-0 sm:grid-cols-[1.3fr_1fr]">
      <form method="dialog" className="sticky top-0 z-10 col-span-full h-0">
        <button type="submit" autoFocus
          className="absolute right-3 top-3 min-h-10 rounded-full border border-stone-300 bg-[#fffcf6] px-4 text-sm font-medium hover:bg-[#eee7db]">Close</button>
      </form>
      <ProductGallery key={galleryKey} images={galleryImages} title={name} groups={groups}
        preferredGroup={active?.photo_group} />
      <div className="min-w-0 px-5 py-6 sm:px-9 sm:pb-9 sm:pt-14">
        <h2 id="explore-product-name" className="wrap-anywhere text-2xl font-medium leading-tight tracking-tight lg:text-[1.8rem]">
          {name}
        </h2>
        {price != null && (
          <p className="mt-2 text-lg tabular-nums">{priceFrom ? 'From ' : ''}{rupees.format(price)}</p>
        )}
        {active?.available && active.discount > 0 && <p className="mt-1 text-sm font-medium text-[#43543b]">{active.discount}% off</p>}
        {active || preOrder ? (
          <p aria-live="polite" className={'mt-3 border-t border-stone-300 pt-3 text-sm ' + (active?.available === false ? 'text-red-800' : 'text-[#43543b]')}>
            {active?.available === false ? 'Out of stock' : preOrder ? 'Pre-order' : active.quantity ? active.quantity + ' in stock' : 'In stock'}
          </p>
        ) : null}
        {description && <p className="mt-3 text-sm leading-relaxed text-stone-700">{description}</p>}
        {linkedColors.length > 0 && (
          <fieldset className="mt-4 min-w-0">
            <legend className="text-xs font-medium">Color <span className="ml-1 text-stone-600">{selectedColor?.label}</span></legend>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {compactColors.map(({ label, url }) => (
                <ColorSwatch key={url} label={label} selected={url === currentUrl} onClick={() => selectListing(url)} />
              ))}
              {!showAllColors && linkedColors.length > compactColors.length && (
                <button type="button" onClick={() => setShowAllColors(true)} aria-label="Show more colors"
                  className="size-9 rounded-full bg-[#eee9e0] text-xs">+{linkedColors.length - compactColors.length}</button>
              )}
            </div>
          </fieldset>
        )}
        {(initialLoading || loading) && <p role="status" className="mt-3 text-xs text-stone-700">Loading product options…</p>}
        {failedUrl && failedUrl !== product.url && <p role="status" className="mt-3 text-xs text-red-800">Couldn’t load that color. Choose another color or try it again.</p>}
        {active && (
          <VariantChoices variant={active} variants={variants} names={details.option_names ?? []}
            onSelect={setChosen} />
        )}
        {coupons.length > 0 && (
          <div className="mt-4 text-sm">
            <p className="font-medium">Retailer-listed coupons</p>
            <ul className="mt-1.5 flex flex-wrap gap-2">
              {coupons.map((code) => <li key={code} className="rounded bg-[#eee7db] px-2 py-1 font-mono text-xs">{code}</li>)}
            </ul>
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3 [&>div]:mt-0">
          <a href={shopUrl.href} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 grow items-center justify-center gap-2 bg-[#303e29] px-4 py-2 text-sm font-medium text-white hover:bg-[#3c4732]">
            Shop at {product.brand}
          </a>
          {!!galleryImages.length && price != null && (
            <SaveProduct key={currentUrl} accessToken={accessToken} showSavedLink={false}
              product={{ ...product, url: currentUrl, name, price, priceFrom, preOrder, image: galleryImages[0] }} />
          )}
        </div>
        <div className="mt-5 border-t border-stone-300">
          {policy?.shipping && (
            <DetailSection title="Shipping">
              <PolicyTerms terms={policy.shipping} />
            </DetailSection>
          )}
          {policy?.returns && (
            <DetailSection title="Returns, exchanges & refunds">
              <PolicyTerms terms={policy.returns} />
            </DetailSection>
          )}
          {(facts.length > 0 || details?.care || product.matchReason || product.fitNote) && (
            <DetailSection title="Product details">
              {facts.length > 0 && (
                <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2">
                  {facts.map(([label, value]) => (
                    <div className="contents" key={label}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="wrap-anywhere">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {details?.care && <p><span className="font-medium">Care</span> {details.care}</p>}
              {currentUrl === product.url && product.matchReason && <p>{product.matchReason}</p>}
              {currentUrl === product.url && product.fitNote && <p>{product.fitNote}</p>}
            </DetailSection>
          )}
        </div>
      </div>
    </div>
  )
}
