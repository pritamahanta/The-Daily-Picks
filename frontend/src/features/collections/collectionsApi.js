import { apiOrigin } from '../../apiOrigin.js'

const base = `${apiOrigin}/api/collections`

async function request(accessToken, path = '', { method = 'GET', body, signal } = {}) {
  const headers = { Authorization: `Bearer ${accessToken}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body), signal })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Collections is temporarily unavailable.')
  }
  return response.status === 204 ? undefined : response.json()
}

export function listCollections(accessToken, signal) {
  return request(accessToken, '', { signal })
}

export function createCollection(accessToken, name) {
  return request(accessToken, '', { method: 'POST', body: { name } })
}

export function saveProduct(accessToken, collectionName, product) {
  return request(accessToken, '/save', {
    method: 'POST',
    body: {
      collection_name: collectionName,
      product: {
        name: product.name,
        product_url: product.url,
        image_url: product.image,
        price_paise: Math.round(product.price * 100),
        price_from: product.priceFrom ?? false,
        pre_order: product.preOrder ?? false,
        fit_note: product.fitNote ?? '',
      },
    },
  })
}

export function listCollectionProducts(accessToken, collectionId, signal) {
  return request(accessToken, `/${collectionId}/products`, { signal })
}

export function removeCollectionProduct(accessToken, collectionId, productId) {
  return request(accessToken, `/${collectionId}/products/${productId}`, { method: 'DELETE' })
}
