import { useEffect, useRef, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'

export default function useListingImages(products, accessToken) {
  const [images, setImages] = useState({})
  const [failed, setFailed] = useState({})
  const attempted = useRef(new Set())
  const active = useRef(null)

  useEffect(() => () => {
    if (active.current) {
      active.current.abort()
      active.current = null
    }
    attempted.current.clear()
  }, [accessToken])

  useEffect(() => {
    if (active.current) return
    const urls = [...new Set(products
      .filter((item) => item.external && (!item.image || failed[item.url]?.includes(item.image)) && !attempted.current.has(item.url))
      .map((item) => item.url))].slice(0, 8)
    if (!urls.length) return

    const controller = new AbortController()
    active.current = controller
    urls.forEach((url) => attempted.current.add(url))
    async function loadImages() {
      let photos = {}
      try {
        const response = await fetch(`${apiOrigin}/api/explore/listing-images`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls }),
          signal: controller.signal,
        })
        if (response.ok) photos = await response.json()
      } catch {
        // Product links remain usable when a retailer photo is unavailable.
      } finally {
        if (active.current !== controller) return
        active.current = null
        setImages((previous) => ({ ...previous, ...photos }))
      }
    }
    loadImages()
  }, [products, failed, accessToken, images])

  function imageFailed(productUrl, image) {
    setFailed((previous) => {
      const rejected = previous[productUrl] ?? []
      return rejected.includes(image) ? previous : { ...previous, [productUrl]: [...rejected, image] }
    })
  }

  function imageFor(product) {
    const replacement = images[product.url]
    const rejected = failed[product.url] ?? []
    if (replacement && !rejected.includes(replacement)) return replacement
    return rejected.includes(product.image) ? null : product.image
  }

  return { imageFor, imageFailed }
}
