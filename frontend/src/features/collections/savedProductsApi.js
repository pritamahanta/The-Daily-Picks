import { apiOrigin } from '../../apiOrigin.js'

const base = `${apiOrigin}/api/collections`

async function request(accessToken, path = '', { method = 'GET', body, signal } = {}) {
  const headers = { Authorization: `Bearer ${accessToken}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body), signal })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Saved items are temporarily unavailable.')
  }
  return response.status === 204 ? undefined : response.json()
}

export function listSavedProducts(accessToken, signal) {
  return request(accessToken, '/saved', { signal })
}

export function getSavedStatus(accessToken, url, signal) {
  const query = new URLSearchParams({ url })
  return request(accessToken, `/saved/status?${query}`, { signal })
}

export function saveProduct(accessToken, product) {
  return request(accessToken, '/saved', {
    method: 'POST',
    body: {
      name: product.name,
      product_url: product.url,
      image_url: product.image,
      price_paise: Math.round(product.price * 100),
      price_from: product.priceFrom ?? false,
      pre_order: product.preOrder ?? false,
      fit_note: product.fitNote ?? '',
    },
  })
}

export function removeSavedProduct(accessToken, productId) {
  return request(accessToken, `/saved/${productId}`, { method: 'DELETE' })
}
