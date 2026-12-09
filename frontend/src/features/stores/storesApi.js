import { apiOrigin } from '../../apiOrigin.js'

const storesUrl = `${apiOrigin}/api/stores`

export function listStores(accessToken, signal) {
  return fetch(storesUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function listCatalogs(accessToken, signal) {
  return fetch(`${storesUrl}/catalogs`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function saveStore(accessToken, store) {
  return fetch(storesUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(store),
  })
}

export function removeStore(accessToken, storeId) {
  return fetch(`${storesUrl}/${storeId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export function removeStores(accessToken, storeIds) {
  return fetch(`${storesUrl}/remove`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ store_ids: storeIds }),
  })
}
