import { apiOrigin } from '../../apiOrigin.js'

export function listReceipts(accessToken, { limit, offset, signal }) {
  const query = new URLSearchParams({ limit, offset })
  return fetch(`${apiOrigin}/api/receipts/imports?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
}
