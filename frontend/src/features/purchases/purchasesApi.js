import { apiOrigin } from '../../apiOrigin.js'

export function listPurchases(accessToken, { limit, offset, signal, activeOnly = false }) {
  const query = new URLSearchParams({ limit, offset })
  const path = activeOnly ? '/active' : ''
  return fetch(`${apiOrigin}/api/purchases${path}?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function createPurchase(accessToken, purchase) {
  return fetch(`${apiOrigin}/api/purchases`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(purchase),
  })
}

export function getMonthlySpending(accessToken, month, signal) {
  const query = new URLSearchParams({ month })
  return fetch(`${apiOrigin}/api/purchases/spending?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
