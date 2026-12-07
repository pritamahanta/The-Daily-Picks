import { useEffect, useState } from 'react'
import { gmailRequest } from './gmailApi.js'

export default function SendWithGmail({ accessToken, subject, body, onDraftLock }) {
  const [connection, setConnection] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [recipient, setRecipient] = useState('')
  const [action, setAction] = useState('')
  const [notice, setNotice] = useState(null)
  const [sendAttempt, setSendAttempt] = useState(null)
  const [sent, setSent] = useState(false)
  const [retryOriginal, setRetryOriginal] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await gmailRequest(accessToken, 'connection', { signal: controller.signal })
        if (!response.ok) throw new Error('Gmail status unavailable')
        const result = await response.json()
        if (!controller.signal.aborted) setConnection(result)
      } catch {
        if (!controller.signal.aborted) {
          setConnection({ failed: true })
          setNotice({ error: true, text: 'Could not check your Gmail connection.' })
        }
      }
    }
    load()
    return () => controller.abort()
  }, [accessToken, refresh])

  function checkConnection() {
    setNotice(null)
    setRefresh((previous) => previous + 1)
  }

  async function connect() {
    const tab = window.open('about:blank', '_blank')
    if (!tab) {
      setNotice({ error: true, text: 'Allow the sign-in tab to open and try again.' })
      return
    }
    tab.opener = null
    setAction('connect')
    setNotice(null)
    try {
      const response = await gmailRequest(accessToken, 'connect', { method: 'POST' })
      if (!response.ok) throw new Error('Could not start Gmail sign-in')
      const { url } = await response.json()
      tab.location.replace(url)
      setNotice({ text: 'After signing in with Google, return here and check the connection.' })
    } catch {
      tab.close()
      setNotice({ error: true, text: 'Could not start Gmail sign-in. Try again.' })
    } finally {
      setAction('')
    }
  }

  async function disconnect() {
    setAction('disconnect')
    try {
      const response = await gmailRequest(accessToken, 'disconnect', { method: 'POST' })
      if (!response.ok) throw new Error('Could not disconnect Gmail')
      setConnection({ configured: true, email: null })
      setNotice({ text: 'Gmail disconnected.' })
    } catch {
      setNotice({ error: true, text: 'Could not confirm Gmail disconnection. Check the connection.' })
    } finally {
      setAction('')
    }
  }

  async function send(event) {
    event.preventDefault()
    if (action || sent || !connection?.email) return
    const attempt = sendAttempt ?? {
      request_id: crypto.randomUUID(),
      sender: connection.email,
      recipient: recipient.trim(),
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

  let sendLabel = sent ? 'Sent' : 'Send email'
  if (sendAttempt && !sent) sendLabel = retryOriginal ? 'Retry original send' : 'Check send status'

  return (
    <div className="mt-3 space-y-3 text-sm">
      {!connection && <p role="status">Checking Gmail…</p>}
      {connection?.configured === false && <p>Gmail sending is unavailable.</p>}
      {connection?.configured && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {connection.email ? (
            <button type="button" onClick={disconnect} disabled={!!action} className="underline underline-offset-4 disabled:opacity-60">
              Disconnect Gmail
            </button>
          ) : (
            <button type="button" onClick={connect} disabled={!!action} className="underline underline-offset-4 disabled:opacity-60">
              Connect Gmail
            </button>
          )}
          <button type="button" onClick={checkConnection} disabled={!!action} className="underline underline-offset-4 disabled:opacity-60">
            Check connection
          </button>
        </div>
      )}
      {connection?.failed && (
        <button type="button" onClick={checkConnection} className="underline underline-offset-4">Check connection</button>
      )}
      {connection?.configured && connection.email && (
        <form onSubmit={send} className="grid min-w-0 gap-3" aria-busy={action === 'send'}>
          <p className="wrap-anywhere text-stone-700">From {connection.email}</p>
          <label className="grid min-w-0 gap-2 font-medium">
            To
            <input
              type="email"
              className="account-input min-w-0"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              readOnly={sendAttempt !== null}
              maxLength={254}
              required
            />
          </label>
          <button
            type="submit"
            disabled={!!action || sent || !recipient.trim() || !subject.trim() || !body.trim()}
            className="min-h-11 w-fit bg-stone-950 px-4 text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {sendLabel}
          </button>
        </form>
      )}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    </div>
  )
}
