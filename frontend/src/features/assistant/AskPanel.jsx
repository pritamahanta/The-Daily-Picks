import { useEffect, useRef, useState } from 'react'
import ImportedOrderLookup from './ImportedOrderLookup.jsx'
import SupportEmailDraft from './SupportEmailDraft.jsx'
import { askOrderQuestion } from './assistantApi.js'

const errorMessages = {
  401: 'Sign in again to ask about your orders.',
  422: 'Could not read this question. Edit it or start a new conversation.',
  500: 'The order lookup failed on the server. Check the backend terminal.',
  503: 'The order assistant is unavailable right now.',
}
const lookupError = 'Could not finish the order lookup. Try again.'

export default function AskPanel({ accessToken }) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const activeRequest = useRef(null)
  const questionField = useRef(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  function resetConversation() {
    setTurns([])
    setQuestion('')
    setError('')
    questionField.current?.focus()
  }

  async function submit(event) {
    event.preventDefault()
    const text = question.trim()
    if (!text || activeRequest.current) return

    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setError('')
    const previousTurns = turns.slice(-4).map(({ question, answer }) => ({
      question,
      answer: Array.from(answer).slice(0, 6000).join(''),
    }))
    try {
      const response = await askOrderQuestion(accessToken, text, previousTurns, controller.signal)
      if (controller.signal.aborted) return
      if (!response.ok) {
        if (response.status === 502 || response.status === 504) {
          const result = await response.json().catch(() => null)
          if (!controller.signal.aborted) {
            setError(typeof result?.detail === 'string' ? result.detail : lookupError)
          }
          return
        }
        setError(errorMessages[response.status] ?? lookupError)
        return
      }
      const result = await response.json()
      if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('Missing answer')
      if (!controller.signal.aborted) {
        setTurns((previous) => [...previous, {
          question: text,
          answer: result.answer.trim(),
          draft: result.draft,
        }])
        setQuestion('')
      }
    } catch {
      if (!controller.signal.aborted) setError('Could not read the assistant response. Check that the backend is running.')
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <>
      <div role="log" aria-label="Conversation">
        {turns.length > 0 && (
          <ol className="mb-6 grid gap-4">
            {turns.map(({ question, answer, draft }, index) => (
              <li key={index} className="min-w-0 space-y-2">
                <p className="whitespace-pre-wrap wrap-anywhere text-sm font-medium">{question}</p>
                <p className="whitespace-pre-wrap wrap-anywhere border border-stone-300 bg-[#f1eee7] p-4 text-sm leading-relaxed sm:p-5">
                  {answer}
                </p>
                {draft && <SupportEmailDraft accessToken={accessToken} draft={draft} />}
              </li>
            ))}
          </ol>
        )}
      </div>

      <form className="grid gap-4" onSubmit={submit} aria-busy={loading}>
        <label htmlFor="order-question" className="text-sm font-medium">
          Ask about an order
        </label>
        <textarea
          ref={questionField}
          id="order-question"
          className="account-input min-w-0 resize-y py-3"
          rows={3}
          maxLength={1000}
          required
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          readOnly={loading}
          aria-describedby="order-question-details"
          placeholder={turns.length ? 'Ask a follow-up' : 'What’s the latest update on my hoodie order?'}
        />
        <p id="order-question-details" className="text-sm text-stone-700">
          The configured AI provider receives your question, recent replies, and relevant saved order details.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="min-h-12 bg-stone-950 px-5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
          >
            Ask
          </button>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={resetConversation}
              disabled={loading}
              className="min-h-12 text-sm underline underline-offset-4 disabled:opacity-60"
            >
              New conversation
            </button>
          )}
        </div>
      </form>

      {loading && <p role="status" className="mt-5 text-sm text-stone-700">Checking your orders…</p>}
      {error && <p role="alert" className="mt-5 text-sm text-red-800">{error}</p>}
      <ImportedOrderLookup accessToken={accessToken} />
    </>
  )
}
