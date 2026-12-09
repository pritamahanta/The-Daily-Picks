import { useEffect, useState } from 'react'
import { gmailRequest } from './gmailApi.js'

const syncDateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export default function GmailConnectionControls({ accessToken, purpose, onConnectionChange, disabled }) {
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

  async function toggleSync(orderUpdates = false) {
    const setting = orderUpdates ? 'order_update_sync_enabled' : 'receipt_sync_enabled'
    const endpoint = orderUpdates ? 'order-update-sync' : 'receipt-sync'
    setAction(endpoint)
    setNotice(null)
    try {
      const response = await gmailRequest(accessToken, endpoint, {
        method: 'PUT',
        body: { enabled: !connection[setting] },
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setNotice({
          error: true,
          text: typeof data?.detail === 'string' ? data.detail : 'Could not update Gmail sync.',
        })
        return
      }
      const { enabled } = await response.json()
      const updated = { ...connection, [setting]: enabled }
      if (!orderUpdates && !enabled) {
        updated.order_update_sync_enabled = false
        updated.last_receipt_sync_at = null
        updated.last_receipt_sync_succeeded = null
      }
      setConnection(updated)
      onConnectionChange?.(updated)
    } catch {
      setNotice({ error: true, text: 'Could not confirm the Gmail sync change. Check the connection.' })
    } finally {
      setAction('')
    }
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Permission
            title="Read order emails"
            description="Use supported retailers’ emails to track shipments and pending refunds for recorded orders."
            allowed={connection.can_import}
            disabled={!!action || awaitingConsent}
            onGrant={() => connect('receipts')}
          />
          <Permission
            title="Send email from Ask"
            description="Review and edit a draft in Ask, then choose when to send it from your Gmail account."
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
              {connection.email ? `Connected as ${connection.email}` : 'Gmail is disconnected.'}
            </p>
          )}
          {!managing && !allowed && (
            <button type="button" onClick={() => connect(purpose)} disabled={!!action || disabled} className="underline underline-offset-4 disabled:opacity-60">
              {connectLabel}
            </button>
          )}
          {connection.email && (
            <button type="button" onClick={disconnect} disabled={!!action || disabled || awaitingConsent} className="underline underline-offset-4 disabled:opacity-60">
              Disconnect Gmail
            </button>
          )}
          <button type="button" onClick={checkConnection} disabled={!!action || disabled} className="underline underline-offset-4 disabled:opacity-60">
            Check connection
          </button>
        </div>
      )}
      {connection?.failed && (
        <button type="button" onClick={checkConnection} className="underline underline-offset-4">Check connection</button>
      )}
      {receiptAccess && allowed && (
        <p className="wrap-anywhere text-stone-700">Gmail access granted for {connection.email}.</p>
      )}
      {(receiptAccess || managing) && connection?.can_import && connection.configured && typeof connection.receipt_sync_enabled === 'boolean' && (
        <div className="space-y-2 border-t border-stone-300 pt-3">
          <button
            type="button"
            onClick={() => toggleSync()}
            disabled={!!action || disabled}
            aria-pressed={connection.receipt_sync_enabled}
            className="underline underline-offset-4 disabled:opacity-60"
          >
            Automatic email sync
          </button>
          <span className="ml-2 text-stone-700" role="status">
            {action === 'receipt-sync' ? 'Saving…' : connection.receipt_sync_enabled ? 'On' : 'Off'}
          </span>
          {connection.receipt_sync_enabled && (
            <p className="text-stone-700">
              {connection.last_receipt_sync_at ? (
                <>
                  {connection.last_receipt_sync_succeeded ? 'Last sync completed' : 'Last sync failed'} ·{' '}
                  <time dateTime={connection.last_receipt_sync_at}>
                    {syncDateFormat.format(new Date(connection.last_receipt_sync_at))}
                  </time>
                </>
              ) : 'Waiting for the first sync.'}
            </p>
          )}
          {connection.receipt_sync_enabled && typeof connection.order_update_sync_enabled === 'boolean' && (
            <div className="space-y-2 border-t border-stone-300 pt-3">
              <div>
                <button
                  type="button"
                  onClick={() => toggleSync(true)}
                  disabled={!!action || disabled}
                  aria-pressed={connection.order_update_sync_enabled}
                  className="underline underline-offset-4 disabled:opacity-60"
                >
                  Automatic order updates
                </button>
                <span className="ml-2 text-stone-700" role="status">
                  {action === 'order-update-sync' ? 'Saving…' : connection.order_update_sync_enabled ? 'On' : 'Off'}
                </span>
              </div>
              <p className="text-stone-700">
                Apply verified shipment updates and record pending refunds from supported stores’ emails from the last 30 days.
              </p>
            </div>
          )}
        </div>
      )}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    </div>
  )
}

function Permission({ title, description, allowed, disabled, onGrant }) {
  return (
    <section className="flex min-w-0 flex-col items-start rounded-lg border border-stone-200 bg-[#fffcf6] p-4">
      <h3 className="font-medium">{title}</h3>
      <p className="mt-1 grow leading-relaxed text-stone-700">{description}</p>
      {allowed ? (
        <p className="mt-3 inline-flex min-h-10 items-center text-[#304725]">Access granted</p>
      ) : (
        <button type="button" disabled={disabled} onClick={onGrant} aria-label={`Grant access to ${title.toLowerCase()}`}
          className="mt-3 min-h-10 rounded-md border border-[#304725] px-3 font-medium text-[#304725] hover:bg-[#eef0e7] disabled:opacity-60">
          Grant access
        </button>
      )}
    </section>
  )
}
