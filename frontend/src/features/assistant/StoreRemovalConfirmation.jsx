import { useRef, useState } from 'react'
import { removeStores } from '../stores/storesApi.js'

export default function StoreRemovalConfirmation({ accessToken, stores }) {
  const [removing, setRemoving] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function confirm() {
    if (pending.current || result) return
    pending.current = true
    setRemoving(true)
    setError('')
    try {
      const response = await removeStores(accessToken, stores.map((store) => store.id))
      if (response.status === 401) {
        setError('Sign in again to remove stores.')
        return
      }
      if (!response.ok) throw new Error('Store removal failed')
      const removed = new Set(await response.json())
      const removedNames = stores.filter((store) => removed.has(store.id)).map((store) => store.name)
      const removedCount = removedNames.length
      const missing = stores.length - removedCount
      const confirmation = removedCount ? `Removed ${removedNames.join(', ')} from My Stores.` : ''
      const alreadyMissing = missing === 1 ? 'One store was already removed.' : `${missing} stores were already removed.`
      setResult({ message: [confirmation, missing ? alreadyMissing : ''].filter(Boolean).join(' '), completed: true })
    } catch {
      setError('Couldn’t remove the stores. Try again.')
    } finally {
      pending.current = false
      setRemoving(false)
    }
  }

  if (result) {
    return (
      <div className="mr-auto grid gap-2 text-sm" role="status">
        <p>{result.message}</p>
        {result.completed && <a href="#/stores" className="underline underline-offset-4">View My Stores</a>}
      </div>
    )
  }

  return (
    <div className="mr-auto grid gap-3 rounded-xl border border-stone-200 bg-[#fffcf6] p-3 text-sm" aria-busy={removing}>
      <ul className="list-disc space-y-1 ps-5 text-stone-700">
        {stores.map((store) => <li key={store.id} className="wrap-anywhere">{store.name}</li>)}
      </ul>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={confirm} disabled={removing}
          className="min-h-10 rounded-full bg-[#853b32] px-4 font-medium text-white disabled:opacity-60">
          {removing ? 'Removing…' : stores.length === 1 ? 'Remove store' : `Remove ${stores.length} stores`}
        </button>
        <button type="button" onClick={() => setResult({ message: 'Removal cancelled.' })} disabled={removing}
          className="min-h-10 rounded-full px-3 underline underline-offset-4 disabled:opacity-60">
          Cancel
        </button>
      </div>
    </div>
  )
}
