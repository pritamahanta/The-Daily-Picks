import { useRef, useState } from 'react'
import { requestForwardingAddress } from './receiptsApi.js'

export default function ForwardingAddress({ accessToken }) {
  const [address, setAddress] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const addressField = useRef(null)

  async function loadAddress() {
    setLoading(true)
    setError('')
    try {
      const response = await requestForwardingAddress(accessToken)
      if (response.status === 503) {
        setError('Receipt forwarding has not been configured yet.')
        return
      }
      if (response.status === 401) {
        setError('Sign in again to get your forwarding address.')
        return
      }
      if (!response.ok) throw new Error('Forwarding address request failed')

      const result = await response.json()
      setAddress(result.address)
    } catch {
      setError('Could not load your forwarding address. Try again.')
    } finally {
      setLoading(false)
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address)
      setCopyStatus('Address copied.')
    } catch {
      addressField.current?.focus()
      addressField.current?.select()
      setCopyStatus('Address selected. Copy it from the field.')
    }
  }

  return (
    <section className="mt-4 min-w-0 border border-stone-300 p-4 text-sm" aria-labelledby="forwarding-heading">
      <h2 id="forwarding-heading" className="font-medium">Receipt forwarding address</h2>
      {address ? (
        <div className="mt-3 space-y-2">
          <input
            aria-label="Forwarding address"
            ref={addressField}
            value={address}
            readOnly
            className="account-input min-w-0 text-sm"
          />
          <p className="text-stone-700">
            {address.endsWith('.test')
              ? 'This address is for local testing only.'
              : 'Forward receipts from the email you use to sign in.'}
          </p>
          <button type="button" className="underline underline-offset-4" onClick={copyAddress}>
            Copy address
          </button>
          {copyStatus && <p role="status" className="text-stone-700">{copyStatus}</p>}
        </div>
      ) : (
        <>
          <button
            type="button"
            className="mt-3 underline underline-offset-4 disabled:opacity-50"
            disabled={loading}
            onClick={loadAddress}
          >
            {loading ? 'Getting address…' : 'Get forwarding address'}
          </button>
          {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
        </>
      )}
    </section>
  )
}
