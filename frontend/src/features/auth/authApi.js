const apiOrigin = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export function submitCredentials(endpoint, credentials) {
  return fetch(`${apiOrigin}/api/auth/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  })
}

export async function fetchCurrentUser(accessToken) {
  const response = await fetch(`${apiOrigin}/api/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new Error('Could not load account')

  return response.json()
}
