import { useRef, useState } from 'react'
import { saveStore } from '../stores/storesApi.js'

export default function StoreConfirmation({ accessToken, store }) {
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function confirm() {
    if (pending.current || result) return
    pending.current = true
    setSaving(true)
    setError('')
    try {
      const response = await saveStore(accessToken, store)
      if (response.status === 409) {
        setResult({ message: `${store.name} is already in My Stores.`, saved: true })
        return
      }
      if (response.status === 401) {
        setError('Sign in again to add a store.')
        return
      }
      if (!response.ok) throw new Error('Could not save store')
      const saved = await response.json()
      const note = saved.catalog_name ? '' : ' Explore doesn’t search this store yet.'
      setResult({ message: `Added ${saved.name} to My Stores.${note}`, saved: true })
    } catch {
      setError('Couldn’t add the store. Try again.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  if (result) {
    return (
      <div className="mr-auto grid gap-2 text-sm" role="status">
        <p>{result.message}</p>
        {result.saved && <a href="#/stores" className="underline underline-offset-4">View My Stores</a>}
      </div>
    )
  }

  return (
    <div className="mr-auto grid gap-2 rounded-xl border border-stone-200 bg-[#fffcf6] p-3 text-sm" aria-busy={saving}>
      <p className="break-all text-stone-700">{store.website_url}</p>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={confirm} disabled={saving}
          className="min-h-10 rounded-full bg-[#303e29] px-4 font-medium text-white disabled:opacity-60">
          {saving ? 'Adding…' : 'Add store'}
        </button>
        <button type="button" onClick={() => setResult({ message: 'Cancelled.' })} disabled={saving}
          className="min-h-10 rounded-full px-3 underline underline-offset-4 disabled:opacity-60">
          Cancel
        </button>
      </div>
    </div>
  )
}
