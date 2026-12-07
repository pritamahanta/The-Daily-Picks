import { apiOrigin } from '../../apiOrigin.js'

function refundsUrl(purchaseId) {
  return `${apiOrigin}/api/purchases/${encodeURIComponent(purchaseId)}/refunds`
}

export function listRefunds(accessToken, purchaseId, signal) {
  return fetch(refundsUrl(purchaseId), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function saveRefund(accessToken, purchaseId, refundId, payload) {
  const url = refundsUrl(purchaseId)
  return fetch(refundId ? `${url}/${encodeURIComponent(refundId)}` : url, {
    method: refundId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
}
