import { useState } from 'react'
import SendWithGmail from '../gmail/SendWithGmail.jsx'

export default function SupportEmailDraft({ accessToken, draft }) {
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [draftLocked, setDraftLocked] = useState(false)

  return (
    <section aria-label="Support email draft" className="grid min-w-0 gap-3 rounded-xl border border-stone-300 bg-[#fffcf6] p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Email draft</h2>
      {draft.recipient && (
        <p className="wrap-anywhere text-sm text-stone-700"><span className="font-medium">To</span> {draft.recipient}</p>
      )}
      <label className="grid gap-1.5 text-sm font-medium">
        Subject
        <input className="account-input min-w-0 rounded-md" value={subject} readOnly={draftLocked}
          onChange={(event) => setSubject(event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Message
        <textarea rows={7} className="account-input min-w-0 resize-y rounded-md py-3" value={body} readOnly={draftLocked}
          onChange={(event) => setBody(event.target.value)} />
      </label>
      {draft.recipient ? (
        <SendWithGmail accessToken={accessToken} recipient={draft.recipient} subject={subject} body={body} onDraftLock={setDraftLocked} />
      ) : (
        <p className="text-sm text-stone-700">There’s no verified support email for this store. You can use this draft on the store’s support page.</p>
      )}
    </section>
  )
}
