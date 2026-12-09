import { apiOrigin } from '../../apiOrigin.js'

const progressType = 'application/x-ndjson'

export function askOrderQuestion(accessToken, question, previousTurns, signal) {
  return fetch(`${apiOrigin}/api/assistant/ask`, {
    method: 'POST',
    headers: {
      Accept: progressType,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question, previous_turns: previousTurns }),
    signal,
  })
}

export class AskResponseError extends Error {
  constructor(status) {
    super('Ask request failed')
    this.status = status
  }
}

export async function readAskResponse(response, onProgress) {
  if (!response.ok) throw new AskResponseError(response.status)
  if (!response.headers.get('content-type')?.includes(progressType)) return response.json()
  if (!response.body) throw new AskResponseError(502)

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.type === 'progress' && typeof event.message === 'string') onProgress(event.message)
        if (event.type === 'answer') return event.answer
        if (event.type === 'error') throw new AskResponseError(event.status)
      }
    }
    throw new AskResponseError(502)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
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
