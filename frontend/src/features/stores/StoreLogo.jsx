import { useState } from 'react'

const brandLogos = new Map([
  ['bonkerscorner.com', 'https://www.bonkerscorner.com/cdn/shop/files/logo_b.png?v=1765517610&width=160'],
  ['houseofchikankari.in', 'https://www.houseofchikankari.in/cdn/shop/files/houseofchikankari-logo.webp?v=1681106657&width=160'],
  ['libas.in', 'https://www.gaurcitymall.com/gaurcitymall/public/photos/brands-logo/libas.png'],
])

function logoSources(website) {
  try {
    const { hostname, protocol } = new URL(website)
    if (!['https:', 'http:'].includes(protocol)) return []
    const brandLogo = brandLogos.get(hostname.replace(/^www\./, ''))
    const siteIcon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`
    return brandLogo ? [brandLogo, siteIcon] : [siteIcon]
  } catch {
    return []
  }
}

export default function StoreLogo({ name, website }) {
  const [sourceIndex, setSourceIndex] = useState(0)
  const source = logoSources(website)[sourceIndex]
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('')

  return (
    <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-stone-200 bg-white text-sm font-semibold uppercase text-stone-600">
      {source ? (
        <img
          key={source}
          src={source}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-contain p-1.5"
          onError={() => setSourceIndex(sourceIndex + 1)}
        />
      ) : initials}
    </span>
  )
}
