import { useState } from 'react'
import GmailConnectionControls from './GmailConnectionControls.jsx'
import { gmailRequest } from './gmailApi.js'

export default function SendWithGmail({ accessToken, recipient, subject, body, onDraftLock }) {
  const [connection, setConnection] = useState(null)
  const [action, setAction] = useState('')
  const [notice, setNotice] = useState(null)
  const [sendAttempt, setSendAttempt] = useState(null)
  const [sent, setSent] = useState(false)
  const [retryOriginal, setRetryOriginal] = useState(false)

  async function send(event) {
    event.preventDefault()
    if (action || sent || !connection?.can_send || !connection.email || !recipient) return
    const attempt = sendAttempt ?? {
      request_id: crypto.randomUUID(),
      sender: connection.email,
      recipient,
      subject: subject.trim(),
      body: body.trim(),
    }
    const checking = sendAttempt !== null && !retryOriginal
    onDraftLock(true)
    setRetryOriginal(false)
    setSendAttempt(attempt)
    setAction('send')
    setNotice(null)
    try {
      const response = checking
        ? await gmailRequest(accessToken, `send/${attempt.request_id}`)
        : await gmailRequest(accessToken, 'send', { method: 'POST', body: attempt })
      if (checking && response.status === 404) {
        setRetryOriginal(true)
        setNotice({ text: 'No send was recorded. You can retry the original send.' })
        return
      }
      if (!checking && [401, 409, 422, 503].includes(response.status)) {
        setSendAttempt(null)
        onDraftLock(false)
        setNotice({ error: true, text: 'Check your sign-in, connected Gmail, and email details before sending.' })
        return
      }
      if (!response.ok) throw new Error('Send status unavailable')

      const result = await response.json()
      if (result.status === 'sent') {
        setSent(true)
        setNotice({ text: 'Email sent from Gmail.' })
      } else if (result.status === 'failed') {
        setSendAttempt(null)
        onDraftLock(false)
        setNotice({ error: true, text: 'Gmail did not send the email. Check your connection before trying again.' })
      } else {
        setNotice({ text: 'Gmail has not confirmed the send. Check Gmail Sent before sending another copy.' })
      }
    } catch {
      setNotice({ error: true, text: 'Could not confirm the send. Check its status or look in Gmail Sent.' })
    } finally {
      setAction('')
    }
  }

  let sendLabel = sent ? 'Sent' : 'Send via Gmail'
  if (sendAttempt && !sent) sendLabel = retryOriginal ? 'Retry original send' : 'Check send status'

  return (
    <div className="mt-3 space-y-3 text-sm">
      <GmailConnectionControls
        accessToken={accessToken}
        purpose="send"
        compact
        onConnectionChange={setConnection}
        disabled={!!action}
      />
      {connection?.configured && connection.can_send && connection.email && (
        <form onSubmit={send} className="grid min-w-0 gap-3" aria-busy={action === 'send'}>
          <button
            type="submit"
            disabled={!!action || sent || !recipient || !subject.trim() || !body.trim()}
            className="min-h-11 w-fit rounded-lg bg-[#303e29] px-4 font-medium text-white hover:bg-[#3c4732] disabled:opacity-60"
          >
            {sendLabel}
          </button>
        </form>
      )}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    </div>
  )
}
