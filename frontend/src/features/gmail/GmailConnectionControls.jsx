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

  function checkConnection() {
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
      const response = await gmailRequest(accessToken, `connect?purpose=${purpose}`, { method: 'POST' })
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
      {connection?.configured && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {!allowed && (
            <button type="button" onClick={connect} disabled={!!action || disabled} className="underline underline-offset-4 disabled:opacity-60">
              {connectLabel}
            </button>
          )}
          {connection.email && (
            <button type="button" onClick={disconnect} disabled={!!action || disabled} className="underline underline-offset-4 disabled:opacity-60">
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
        <p className="wrap-anywhere text-stone-700">Receipt access granted for {connection.email}.</p>
      )}
      {receiptAccess && allowed && connection.configured && typeof connection.receipt_sync_enabled === 'boolean' && (
        <div className="space-y-2 border-t border-stone-300 pt-3">
          <p className="text-stone-700">Background receipts appear here for review when the sync job runs.</p>
          <button
            type="button"
            onClick={() => toggleSync()}
            disabled={!!action || disabled}
            aria-pressed={connection.receipt_sync_enabled}
            className="underline underline-offset-4 disabled:opacity-60"
          >
            Automatic receipt sync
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
