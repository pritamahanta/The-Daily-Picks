import { useState } from 'react'
import GmailConnectionControls from './GmailConnectionControls.jsx'
import GmailOrderUpdatePreview from './GmailOrderUpdatePreview.jsx'
import { gmailRequest } from './gmailApi.js'

export default function GmailReceiptImport({ accessToken, onInboxChanged, onSpendingChanged }) {
  const [connection, setConnection] = useState(null)
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function importReceipts() {
    setImporting(true)
    setResult(null)
    setError('')
    try {
      const response = await gmailRequest(accessToken, 'import-receipts', { method: 'POST' })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setError(typeof data?.detail === 'string' ? data.detail : 'Could not import Gmail receipts.')
        return
      }
      const counts = await response.json()
      setResult(counts)
      onInboxChanged()
    } catch {
      setError('Could not confirm the import. Refresh the inbox before trying again.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="mt-3 space-y-3 text-sm">
      <GmailConnectionControls
        accessToken={accessToken}
        purpose="receipts"
        onConnectionChange={setConnection}
        disabled={importing}
      />
      {connection?.configured && connection.can_import && (
        <>
          <p className="text-stone-700">Check up to 20 matching order emails from the last 30 days.</p>
          <button
            type="button"
            onClick={importReceipts}
            disabled={importing}
            className="min-h-10 bg-stone-950 px-4 font-medium text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {importing ? 'Checking Gmail…' : 'Import recent receipts'}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {result && (
        <p role="status" className="text-stone-700">
          {result.added ? `Added ${result.added} for review.` : 'No new receipt drafts.'}
          {result.already_present > 0 && ` ${result.already_present} already in the inbox.`}
          {result.skipped > 0 && ` ${result.skipped} could not be imported.`}
        </p>
      )}
      {connection?.configured && connection.can_import && (
        <>
          <GmailOrderUpdatePreview accessToken={accessToken} type="shipment" />
          <GmailOrderUpdatePreview accessToken={accessToken} type="refund" onSpendingChanged={onSpendingChanged} />
        </>
      )}
    </div>
  )
}
