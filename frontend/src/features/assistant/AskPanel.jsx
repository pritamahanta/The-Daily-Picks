import { useEffect, useRef, useState } from 'react'
import { askOrderQuestion } from './assistantApi.js'

const errorMessages = {
  401: 'Sign in again to ask about your orders.',
  422: 'Enter a question of up to 1,000 characters.',
  503: 'The order assistant is unavailable right now.',
}
const lookupError = 'Could not finish the order lookup. Try again.'

export default function AskPanel({ accessToken }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const activeRequest = useRef(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    const text = question.trim()
    if (!text || activeRequest.current) return

    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setAnswer('')
    setError('')
    try {
      const response = await askOrderQuestion(accessToken, text, controller.signal)
      if (controller.signal.aborted) return
      if (!response.ok) {
        setError(errorMessages[response.status] ?? lookupError)
        return
      }
      const result = await response.json()
      if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('Missing answer')
      if (!controller.signal.aborted) setAnswer(result.answer)
    } catch {
      if (!controller.signal.aborted) setError(lookupError)
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <>
      <form className="grid gap-4" onSubmit={submit} aria-busy={loading}>
        <label htmlFor="order-question" className="text-sm font-medium">
          Ask about an order
        </label>
        <textarea
          id="order-question"
          className="account-input min-w-0 resize-y py-3"
          rows={3}
          maxLength={1000}
          required
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          readOnly={loading}
          aria-describedby="order-question-details"
          placeholder="What’s the latest update on my hoodie order?"
        />
        <p id="order-question-details" className="text-sm text-stone-700">
          OpenAI uses your question and relevant saved order details to generate the answer.
        </p>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="min-h-12 w-fit bg-stone-950 px-5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          Ask
        </button>
      </form>

      {loading && <p role="status" className="mt-5 text-sm text-stone-700">Checking your orders…</p>}
      {error && <p role="alert" className="mt-5 text-sm text-red-800">{error}</p>}
      {answer && (
        <section aria-labelledby="order-answer-heading" className="mt-6 min-w-0 border border-stone-300 bg-[#f1eee7] p-4 sm:p-5">
          <h2 id="order-answer-heading" className="text-sm font-semibold">Answer</h2>
          <p role="status" className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">{answer}</p>
        </section>
      )}
    </>
  )
}
