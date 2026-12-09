import { apiOrigin } from '../../apiOrigin.js'

export function listPurchases(accessToken, { limit, offset, signal, view }) {
  const query = new URLSearchParams({ limit, offset })
  const path = view === 'active' ? '/active' : ''
  if (view === 'completed') query.set('completed_only', 'true')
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
  const query = new URLSearchParams({ month, completed_only: 'true' })
  return fetch(`${apiOrigin}/api/purchases/spending?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
