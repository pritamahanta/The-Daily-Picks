import { apiOrigin } from '../../apiOrigin.js'

export function listReceipts(accessToken, { limit, offset, pendingOnly, signal }) {
  const query = new URLSearchParams({ limit, offset })
  if (pendingOnly) query.set('pending_only', 'true')
  return fetch(`${apiOrigin}/api/receipts/imports?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function getReceiptReviewCount(accessToken, signal) {
  return fetch(`${apiOrigin}/api/receipts/review-count`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function requestForwardingAddress(accessToken) {
  return fetch(`${apiOrigin}/api/receipts/forwarding-address`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export function extractReceipt(accessToken, receiptId, signal) {
  return fetch(`${apiOrigin}/api/receipts/imports/${receiptId}/extract`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}

export function approveReceipt(accessToken, receiptId, purchase) {
  return fetch(`${apiOrigin}/api/receipts/imports/${receiptId}/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(purchase),
  })
}

export function setReceiptArchived(accessToken, receiptId, archived) {
  return fetch(`${apiOrigin}/api/receipts/imports/${receiptId}/archive`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ archived }),
  })
}
