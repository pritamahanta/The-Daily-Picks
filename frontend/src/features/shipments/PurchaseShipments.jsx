import { useEffect, useState } from 'react'
import { formatDate } from '../../formatDate.js'
import ShipmentForm from './ShipmentForm.jsx'
import { statusLabels } from './shipmentStatus.js'
import { listShipments } from './shipmentsApi.js'

function trackingLink(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

function ShipmentList({ purchaseId, accessToken, onOrderChanged, trackingPage, inline }) {
  const [shipments, setShipments] = useState(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState(null)

  function shipmentSaved(saved) {
    setShipments((rows) => editor.shipment
      ? rows.map((row) => row.id === saved.id ? saved : row)
      : [...rows, saved])
    setEditor(null)
    onOrderChanged?.()
  }

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await listShipments(accessToken, purchaseId, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setError('Sign in again to see your shipments.')
          return
        }
        if (!response.ok) throw new Error('Shipment list failed')

        const rows = await response.json()
        if (!controller.signal.aborted) setShipments(rows)
      } catch {
        if (!controller.signal.aborted) setError('Could not load shipments.')
      }
    }

    load()
    return () => controller.abort()
  }, [purchaseId, accessToken, loadAttempt])

  function retry() {
    setError('')
    setLoadAttempt((previous) => previous + 1)
  }

  if (error) {
    return (
      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        <p role="alert" className="text-red-800">{error}</p>
        <button type="button" onClick={retry} className="underline underline-offset-4">Retry</button>
      </div>
    )
  }
  if (!shipments) return <p role="status" className="mt-3 text-stone-700">Loading shipments…</p>
  const fallback = trackingPage && !shipments.some((shipment) => trackingLink(shipment.tracking_url))
  return (
    <>
      {fallback && (
        <a href={trackingPage.url} target="_blank" rel="noopener noreferrer"
          className="mt-2 inline-flex min-h-9 items-center rounded-md border border-stone-300 px-3 font-medium hover:bg-[#f4efe5]">
          {trackingPage.label}
        </a>
      )}
      {shipments.length === 0 ? (
        <p className="mt-3 text-stone-700">No shipments recorded.</p>
      ) : (
        <ol className="mt-3 divide-y divide-stone-300 border-y border-stone-300">
          {shipments.map((shipment, index) => (
            <li key={shipment.id} className="space-y-1.5 py-3">
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <p className="font-medium">Shipment {index + 1}</p>
                <p className="text-stone-700">{statusLabels[shipment.status]}</p>
              </div>
              {shipment.carrier && <p className="break-words text-stone-700">{shipment.carrier}</p>}
              {shipment.tracking_number && (
                <p className="break-all text-stone-700">Tracking number {shipment.tracking_number}</p>
              )}
              {shipment.shipped_on && (
                <p className="text-stone-700">
                  Shipped <time dateTime={shipment.shipped_on}>{formatDate(shipment.shipped_on)}</time>
                </p>
              )}
              {shipment.expected_delivery_on && (
                <p className="text-stone-700">
                  Expected delivery <time dateTime={shipment.expected_delivery_on}>{formatDate(shipment.expected_delivery_on)}</time>
                </p>
              )}
              {shipment.delivered_on && (
                <p className="text-stone-700">
                  Delivered <time dateTime={shipment.delivered_on}>{formatDate(shipment.delivered_on)}</time>
                </p>
              )}
              {trackingLink(shipment.tracking_url) && (
                <a
                  href={trackingLink(shipment.tracking_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-medium underline underline-offset-4"
                >
                  {shipments.length > 1 ? `Track package ${index + 1}` : 'Track package'}
                </a>
              )}
              {!editor && (
                <button
                  type="button"
                  onClick={() => setEditor({ shipment })}
                  className="block underline underline-offset-4"
                  aria-label={`Edit shipment ${index + 1}`}
                >
                  {inline ? 'Edit tracking details' : 'Edit'}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {editor ? (
        <ShipmentForm
          accessToken={accessToken}
          purchaseId={purchaseId}
          shipment={editor.shipment}
          onSaved={shipmentSaved}
          onCancel={() => setEditor(null)}
        />
      ) : (
        <button
          type="button"
          className="mt-3 font-medium underline underline-offset-4"
          onClick={() => setEditor({ shipment: null })}
        >
          {inline ? 'Add tracking details' : 'Add shipment'}
        </button>
      )}
    </>
  )
}

export default function PurchaseShipments({ purchaseId, accessToken, onOrderChanged, trackingPage, inline = false }) {
  const [open, setOpen] = useState(false)

  if (inline) {
    return (
      <section aria-label="Delivery" className="text-sm">
        <h3 className="font-semibold">Delivery</h3>
        <ShipmentList purchaseId={purchaseId} accessToken={accessToken} onOrderChanged={onOrderChanged}
          trackingPage={trackingPage} inline />
      </section>
    )
  }

  return (
    <details className="mt-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="w-fit cursor-pointer underline underline-offset-4">View shipments</summary>
      {open && <ShipmentList purchaseId={purchaseId} accessToken={accessToken} onOrderChanged={onOrderChanged} />}
    </details>
  )
}
