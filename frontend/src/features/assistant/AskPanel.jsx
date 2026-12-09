import { useEffect, useRef, useState } from 'react'
import StoreConfirmation from './StoreConfirmation.jsx'
import StoreRemovalConfirmation from './StoreRemovalConfirmation.jsx'
import SupportEmailDraft from './SupportEmailDraft.jsx'
import { assistantName } from './assistantName.js'
import { askOrderQuestion, readAskResponse } from './assistantApi.js'

const errorMessages = {
  401: `Sign in again to use ${assistantName}.`,
  422: 'Could not read this question. Edit it or start a new conversation.',
  503: `${assistantName} is unavailable right now. Please try again later.`,
}
const lookupError = 'Couldn’t answer your question right now. Try again.'
const starters = [
  ['My stores', 'How many stores do I have right now?'],
  ['Track a delivery', 'Can you check the delivery status for order #'],
  ['Follow up on a refund', 'Draft a refund follow-up for order #'],
  ['Write to a store', 'Draft an email to '],
  ['Add a store', 'Add H&M to My Stores'],
]

function plainAnswer(text) {
  return text.replace(/\*\*([^*\n]+)\*\*|\x60([^\x60\n]+)\x60/g, (_, bold, code) => bold ?? code)
}

export default function AskPanel({ accessToken, open, onClose, closeButton, onExploreUpdate }) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [progress, setProgress] = useState('')
  const activeRequest = useRef(null)
  const questionField = useRef(null)
  const transcript = useRef(null)

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    if (open && (pendingQuestion || turns.length)) transcript.current.scrollTop = transcript.current.scrollHeight
  }, [open, pendingQuestion, turns.length])

  function resetConversation() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setLoading(false)
    setPendingQuestion('')
    setProgress('')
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
    questionField.current?.focus({ preventScroll: true })
    setLoading(true)
    setQuestion('')
    setPendingQuestion(text)
    setProgress('Sending your message…')
    setError('')
    const previousTurns = turns.filter((turn) => !turn.localOnly).slice(-4).map(({ question, answer }) => ({
      question,
      answer: Array.from(answer).slice(0, 6000).join(''),
    }))
    try {
      const response = await askOrderQuestion(accessToken, text, previousTurns, controller.signal)
      if (controller.signal.aborted) return
      const result = await readAskResponse(response, (message) => {
        if (!controller.signal.aborted) setProgress(message)
      })
      if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('Missing answer')
      if (!controller.signal.aborted) {
        if (result.explore_update) onExploreUpdate?.(result.explore_update)
        setTurns((previous) => [...previous, {
          question: text,
          answer: plainAnswer(result.answer.trim()),
          draft: result.draft,
          showStores: result.show_stores === true,
          storeProposal: result.store_proposal,
          storeRemoval: result.store_removal,
          localOnly: result.local_only === true,
        }])
      }
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setQuestion(text)
        setError(errorMessages[requestError.status] ?? lookupError)
      }
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null
      if (!controller.signal.aborted) {
        setLoading(false)
        setPendingQuestion('')
        setProgress('')
      }
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4">
        <h2 id="ask-workspace-title" className="min-w-0 truncate font-serif text-2xl leading-none tracking-tight">{assistantName}</h2>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label="New conversation" title="New conversation" onClick={resetConversation}
            className="grid size-10 place-items-center rounded-lg text-stone-700 hover:bg-[#eee8de]">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5H5v14h14v-7M11 13l1-3 6-6 2 2-6 6-3 1Z" />
            </svg>
          </button>
          <button ref={closeButton} type="button" aria-label={`Close ${assistantName}`} title={`Close ${assistantName}`} onClick={onClose}
            className="grid size-10 place-items-center rounded-lg text-stone-700 hover:bg-[#eee8de]">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      </header>
      <div ref={transcript} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
        {!turns.length && !pendingQuestion && (
          <div className="py-4">
            <h3 className="font-serif text-2xl tracking-tight">What can I help you with?</h3>
            <div className="mt-4 flex flex-wrap gap-2">
              {starters.map(([label, prompt]) => (
                <button key={label} type="button" onClick={() => {
                  setQuestion(prompt)
                  questionField.current?.focus()
                }} className="min-h-10 rounded-full border border-stone-300 px-3 text-sm hover:bg-[#eee7db]">
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div role="log" aria-label="Conversation">
          {(turns.length > 0 || pendingQuestion) && (
            <ol className="grid gap-6">
              {turns.map(({ question, answer, draft, showStores, storeProposal, storeRemoval }, index) => (
                <li key={index} className="grid min-w-0 gap-3">
                  <p className="ml-auto max-w-[90%] whitespace-pre-wrap wrap-anywhere rounded-2xl rounded-br-sm bg-[#e8ecdf] px-4 py-3 text-sm leading-relaxed">{question}</p>
                  <p className="mr-auto max-w-[95%] whitespace-pre-wrap wrap-anywhere rounded-2xl rounded-bl-sm border border-stone-200 bg-[#fffcf6] px-4 py-3 text-sm leading-relaxed">
                    {answer}
                    {showStores && (
                      <a href="#/stores" className="mt-2 block underline underline-offset-4">View My Stores</a>
                    )}
                  </p>
                  {storeProposal && <StoreConfirmation accessToken={accessToken} store={storeProposal} />}
                  {storeRemoval?.length > 0 && <StoreRemovalConfirmation accessToken={accessToken} stores={storeRemoval} />}
                  {draft && <SupportEmailDraft accessToken={accessToken} draft={draft} />}
                </li>
              ))}
              {pendingQuestion && (
                <li className="grid min-w-0 gap-3">
                  <p className="ml-auto max-w-[90%] whitespace-pre-wrap wrap-anywhere rounded-2xl rounded-br-sm bg-[#e8ecdf] px-4 py-3 text-sm">{pendingQuestion}</p>
                  <p className="flex items-center gap-2 text-sm text-stone-700">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#637055] motion-safe:animate-pulse" />
                    {progress}
                  </p>
                </li>
              )}
            </ol>
          )}
        </div>
      </div>

      <form className="relative m-3 grid shrink-0 gap-1 rounded-xl border border-stone-300 bg-[#fffcf6] p-2 sm:m-4"
        onSubmit={submit} aria-busy={loading}>
        <label htmlFor="order-question" className="sr-only">Message {assistantName}</label>
        <textarea
          ref={questionField}
          id="order-question"
          className="min-h-12 min-w-0 resize-none rounded-lg py-2 ps-2 pe-14 text-base"
          rows={2}
          maxLength={1000}
          required
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault()
              if (!loading && question.trim()) event.currentTarget.form.requestSubmit()
            }
          }}
          readOnly={loading}
          aria-describedby="order-question-details"
          placeholder={turns.length || loading ? 'Ask a follow-up…' : 'Type a message…'}
        />
        <p id="order-question-details" className="sr-only">Press Enter to send or Shift and Enter for a new line.</p>
        {error && <p role="alert" className="px-2 text-sm text-red-800">{error}</p>}
        <button type="submit" disabled={loading || !question.trim()} aria-label="Send message" title="Send message"
          className="absolute right-2 top-2 grid size-10 place-items-center rounded-full bg-[#303e29] text-white hover:bg-[#3c4732] disabled:opacity-50">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20V4m-6 6 6-6 6 6" />
          </svg>
        </button>
      </form>

    </div>
  )
}
