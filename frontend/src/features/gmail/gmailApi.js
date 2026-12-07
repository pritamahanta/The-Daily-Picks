import { apiOrigin } from '../../apiOrigin.js'

export function gmailRequest(accessToken, path, { method = 'GET', body, signal } = {}) {
  const headers = { Authorization: `Bearer ${accessToken}` }
  if (body) headers['Content-Type'] = 'application/json'
  return fetch(`${apiOrigin}/api/gmail/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
}
