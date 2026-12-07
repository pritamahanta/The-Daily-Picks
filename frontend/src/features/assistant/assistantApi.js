import { apiOrigin } from '../../apiOrigin.js'

export function askOrderQuestion(accessToken, question, signal) {
  return fetch(`${apiOrigin}/api/assistant/ask`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question }),
    signal,
  })
}
