import { useEffect, useState } from 'react'
import { listStores, saveStore } from './storesApi.js'

export default function StoresPanel({ accessToken }) {
  const [stores, setStores] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadStores() {
      try {
        const response = await listStores(accessToken, controller.signal)
        if (response.status === 401) {
          setLoadError('Sign in again to see your stores.')
          return
        }
        if (!response.ok) throw new Error('Store list failed')

        const savedStores = await response.json()
        if (!controller.signal.aborted) setStores(savedStores)
      } catch {
        if (!controller.signal.aborted) setLoadError('Could not load your stores.')
      }
    }

    loadStores()
    return () => controller.abort()
  }, [accessToken, loadAttempt])

  async function addStore(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setSaveError('')
    setSaving(true)

    try {
      const response = await saveStore(accessToken, {
        name: fields.get('name').trim(),
        website_url: fields.get('website_url').trim(),
      })
      if (response.status === 409) {
        setSaveError('You already saved this store URL.')
        return
      }
      if (response.status === 422) {
        setSaveError('Enter a store name and a valid HTTP or HTTPS URL.')
        return
      }
      if (response.status === 401) {
        setSaveError('Sign in again to save a store.')
        return
      }
      if (!response.ok) throw new Error('Save failed')

      const store = await response.json()
      setStores((previous) => [store, ...previous])
      form.reset()
    } catch {
      setSaveError('Could not save the store. Try again.')
    } finally {
      setSaving(false)
    }
  }

  function retry() {
    setLoadError('')
    setLoadAttempt((previous) => previous + 1)
  }

  return (
    <section className="mt-9 border-t border-stone-300 pt-7" aria-labelledby="stores-heading">
      <h3 id="stores-heading" className="text-xl font-medium">My Stores</h3>
      {loadError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-red-800">{loadError}</p>
          <button type="button" onClick={retry} className="underline underline-offset-4">Retry</button>
        </div>
      ) : stores === null ? (
        <p role="status" className="mt-4 text-sm text-stone-700">Loading stores…</p>
      ) : (
        <>
          {stores.length === 0 ? (
            <p className="mt-4 text-sm text-stone-700">No saved stores yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-stone-300">
              {stores.map((store) => (
                <li key={store.id} className="py-3">
                  <a
                    className="break-words text-sm font-medium underline underline-offset-4"
                    href={store.website_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {store.name}
                  </a>
                  <p className="mt-1 break-all text-xs text-stone-700">{store.website_url}</p>
                </li>
              ))}
            </ul>
          )}
          <form className="mt-6 grid gap-4" onSubmit={addStore} aria-busy={saving}>
            <label className="grid gap-2 text-sm font-medium">
              Store name
              <input className="account-input" name="name" maxLength={120} required />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Website URL
              <input
                className="account-input"
                name="website_url"
                type="url"
                maxLength={512}
                placeholder="https://example.com"
                required
              />
            </label>
            {saveError && <p role="alert" className="text-sm text-red-800">{saveError}</p>}
            <button
              type="submit"
              disabled={saving}
              className="min-h-12 bg-stone-950 px-5 py-3 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save store'}
            </button>
          </form>
        </>
      )}
    </section>
  )
}
