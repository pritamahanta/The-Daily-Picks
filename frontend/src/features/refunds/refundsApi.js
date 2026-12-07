import { apiOrigin } from '../../apiOrigin.js'

export function listRefunds(accessToken, purchaseId, signal) {
  return fetch(`${apiOrigin}/api/purchases/${encodeURIComponent(purchaseId)}/refunds`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
