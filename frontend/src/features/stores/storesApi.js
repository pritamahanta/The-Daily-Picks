import { apiOrigin } from '../../apiOrigin.js'

const storesUrl = `${apiOrigin}/api/stores`

const changeListeners = new Set()
let revision = 0

export function subscribeToStoreChanges(listener) {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

export function getStoresRevision() {
  return revision
}

async function mutateStores(url, options, staleStatus) {
  const response = await fetch(url, options)
  if (response.ok || response.status === staleStatus) {
    revision += 1
    changeListeners.forEach((listener) => listener())
  }
  return response
}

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
  return mutateStores(storesUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(store),
  }, 409)
}

export function removeStore(accessToken, storeId) {
  return mutateStores(`${storesUrl}/${storeId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  }, 404)
}

export function removeStores(accessToken, storeIds) {
  return mutateStores(`${storesUrl}/remove`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ store_ids: storeIds }),
  })
}
