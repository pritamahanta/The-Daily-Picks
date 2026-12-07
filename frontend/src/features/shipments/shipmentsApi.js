import { apiOrigin } from '../../apiOrigin.js'

export function listShipments(accessToken, purchaseId, signal) {
  return fetch(`${apiOrigin}/api/purchases/${encodeURIComponent(purchaseId)}/shipments`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
