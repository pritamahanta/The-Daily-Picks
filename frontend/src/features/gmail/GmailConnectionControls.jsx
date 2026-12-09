import { assistantName } from '../assistant/assistantName.js'
import { useEffect, useState } from 'react'
import { gmailRequest } from './gmailApi.js'

export default function GmailConnectionControls({ accessToken, purpose, onConnectionChange, disabled, compact = false }) {
  const [connection, setConnection] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [action, setAction] = useState('')
  const [notice, setNotice] = useState(null)
  const [awaitingConsent, setAwaitingConsent] = useState(false)
  const managing = purpose === 'manage'
  const receiptAccess = purpose === 'receipts'
  const allowed = receiptAccess ? connection?.can_import : connection?.can_send
  const connectLabel = receiptAccess
    ? 'Allow receipt access'
    : (connection?.email ? 'Allow Gmail sending' : 'Connect Gmail')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await gmailRequest(accessToken, 'connection', { signal: controller.signal })
        if (!response.ok) throw new Error('Gmail status unavailable')
        const result = await response.json()
        if (!controller.signal.aborted) {
          setConnection(result)
          onConnectionChange?.(result)
        }
      } catch {
        if (!controller.signal.aborted) {
          setConnection({ failed: true })
          onConnectionChange?.(null)
          setNotice({ error: true, text: 'Could not check your Gmail connection.' })
        }
      }
    }
    load()
    return () => controller.abort()
  }, [accessToken, onConnectionChange, refresh])

  useEffect(() => {
    if (!managing || !awaitingConsent) return
    function refreshAfterConsent() {
      setAwaitingConsent(false)
      setNotice(null)
      setRefresh((previous) => previous + 1)
    }
    window.addEventListener('focus', refreshAfterConsent, { once: true })
    return () => window.removeEventListener('focus', refreshAfterConsent)
  }, [managing, awaitingConsent])

  function checkConnection() {
    setAwaitingConsent(false)
    setNotice(null)
    setConnection(null)
    onConnectionChange?.(null)
    setRefresh((previous) => previous + 1)
  }

  async function connect(requestedPurpose) {
    const tab = window.open('about:blank', '_blank')
    if (!tab) {
      setNotice({ error: true, text: 'Allow the sign-in tab to open and try again.' })
      return
    }
    tab.opener = null
    setAction('connect')
    setNotice(null)
    try {
      const response = await gmailRequest(accessToken, `connect?purpose=${requestedPurpose}`, { method: 'POST' })
      if (!response.ok) throw new Error('Could not start Gmail sign-in')
      const { url } = await response.json()
      tab.location.replace(url)
      if (managing) setAwaitingConsent(true)
      setNotice({ text: managing ? 'Finish in the Google tab, then return here.' : 'After signing in with Google, return here and check the connection.' })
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
      onConnectionChange?.(null)
      setNotice({ text: 'Gmail disconnected.' })
    } catch {
      setNotice({ error: true, text: 'Could not confirm Gmail disconnection. Check the connection.' })
    } finally {
      setAction('')
    }
  }

  return (
    <div className="space-y-3 text-sm">
      {!connection && <p role="status">Checking Gmail…</p>}
      {connection?.configured === false && <p>Gmail is unavailable.</p>}
      {managing && connection?.configured && (
        <div className="divide-y divide-stone-200 rounded-xl border border-stone-300 bg-[#fffcf6]">
          <Permission
            title="Track orders from Gmail"
            description="Read emails from supported stores to update shipments and pending refunds automatically."
            allowed={connection.can_import && connection.order_update_sync_enabled}
            disabled={!!action || awaitingConsent}
            onGrant={() => connect('receipts')}
          />
          <Permission
            title={`Send emails from ${assistantName}`}
            description={`Review a draft in ${assistantName} and send it from Gmail when you’re ready.`}
            allowed={connection.can_send}
            disabled={!!action || awaitingConsent}
            onGrant={() => connect('send')}
          />
        </div>
      )}
      {connection?.configured && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {managing && (
            <p className="me-auto min-w-0 break-words text-stone-700">
              {connection.email ? `Connected as ${connection.email}` : 'Not connected'}
            </p>
          )}
          {!managing && !allowed && (
            <button type="button" onClick={() => connect(purpose)} disabled={!!action || disabled} className="underline underline-offset-4 disabled:opacity-60">
              {connectLabel}
            </button>
          )}
          {!compact && connection.email && (
            <button type="button" onClick={disconnect} disabled={!!action || disabled || awaitingConsent} className="underline underline-offset-4 disabled:opacity-60">
              Disconnect Gmail
            </button>
          )}
          {((!managing && (!compact || !allowed)) || awaitingConsent) && (
            <button type="button" onClick={checkConnection} disabled={!!action || disabled}
              className="underline underline-offset-4 disabled:opacity-60">
              {managing ? 'Refresh' : 'Check connection'}
            </button>
          )}
        </div>
      )}
      {connection?.failed && (
        <button type="button" onClick={checkConnection} className="underline underline-offset-4">Try again</button>
      )}
      {receiptAccess && allowed && (
        <p className="wrap-anywhere text-stone-700">Gmail access granted for {connection.email}.</p>
      )}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    </div>
  )
}

function Permission({ title, description, allowed, disabled, onGrant }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0 max-w-sm flex-1 basis-56">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 leading-relaxed text-stone-700">{description}</p>
      </div>
      {allowed ? (
        <p className="inline-flex min-h-10 items-center font-medium text-[#304725]">Allowed</p>
      ) : (
        <button type="button" disabled={disabled} onClick={onGrant} aria-label={`Grant access to ${title.toLowerCase()}`}
          className="min-h-10 rounded-md border border-[#304725] px-3 font-medium text-[#304725] hover:bg-[#eef0e7] disabled:opacity-60">
          Grant access
        </button>
      )}
    </section>
  )
}
