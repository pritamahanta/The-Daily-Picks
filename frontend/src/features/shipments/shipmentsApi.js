import { apiOrigin } from '../../apiOrigin.js'

function shipmentsUrl(purchaseId) {
  return `${apiOrigin}/api/purchases/${encodeURIComponent(purchaseId)}/shipments`
}

export function listShipments(accessToken, purchaseId, signal) {
  return fetch(shipmentsUrl(purchaseId), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function saveShipment(accessToken, purchaseId, shipmentId, payload) {
  const url = shipmentsUrl(purchaseId)
  return fetch(shipmentId ? `${url}/${encodeURIComponent(shipmentId)}` : url, {
    method: shipmentId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
}
