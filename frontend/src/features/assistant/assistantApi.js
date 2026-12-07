import { apiOrigin } from '../../apiOrigin.js'

export function askOrderQuestion(accessToken, question, previousTurns, signal) {
  return fetch(`${apiOrigin}/api/assistant/ask`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question, previous_turns: previousTurns }),
    signal,
  })
}

export function lookupImportedOrder(accessToken, lookup, signal) {
  return fetch(`${apiOrigin}/api/assistant/lookup-imported-order`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(lookup),
    signal,
  })
}
