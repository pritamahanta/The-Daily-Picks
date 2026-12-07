import { apiOrigin } from '../../apiOrigin.js'

export function listPurchases(accessToken, { limit, offset, signal }) {
  const query = new URLSearchParams({ limit, offset })
  return fetch(`${apiOrigin}/api/purchases?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
