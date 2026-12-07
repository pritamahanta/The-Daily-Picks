import { useState } from 'react'

export default function SupportEmailDraft({ draft }) {
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [copyMessage, setCopyMessage] = useState('')

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject.trim()}\n\n${body.trim()}`)
      setCopyMessage('Draft copied.')
    } catch {
      setCopyMessage('Could not copy automatically. You can select and copy the draft.')
    }
  }

  return (
    <section aria-label="Support email draft" className="grid min-w-0 gap-3 border border-stone-300 p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Support email draft</h2>
      <label className="grid gap-2 text-sm font-medium">
        Subject
        <input
          className="account-input min-w-0"
          value={subject}
          onChange={(event) => {
            setSubject(event.target.value)
            setCopyMessage('')
          }}
        />
      </label>
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        Email body
        <textarea
          rows={7}
          className="account-input min-w-0 resize-y py-3"
          value={body}
          onChange={(event) => {
            setBody(event.target.value)
            setCopyMessage('')
          }}
        />
      </label>
      <button
        type="button"
        className="min-h-10 w-fit text-sm underline underline-offset-4 disabled:opacity-60"
        disabled={!subject.trim() || !body.trim()}
        onClick={copyDraft}
      >
        Copy draft
      </button>
      {copyMessage && <p role="status" className="text-sm text-stone-700">{copyMessage}</p>}
    </section>
  )
}
