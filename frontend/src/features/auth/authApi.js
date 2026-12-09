import { apiOrigin } from '../../apiOrigin.js'

export function submitCredentials(endpoint, credentials) {
  return fetch(`${apiOrigin}/api/auth/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  })
}
