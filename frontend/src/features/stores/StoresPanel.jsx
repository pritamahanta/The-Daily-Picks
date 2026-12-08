import { useEffect, useState } from 'react'
import { listCatalogs, listStores, saveStore } from './storesApi.js'

export default function StoresPanel({ accessToken }) {
  const [stores, setStores] = useState(null)
  const [catalogs, setCatalogs] = useState([])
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
    listCatalogs(accessToken, controller.signal)
      .then((response) => response.ok ? response.json() : [])
      .then((available) => {
        if (!controller.signal.aborted) setCatalogs(available)
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogs([])
      })
    return () => controller.abort()
  }, [accessToken, loadAttempt])

  async function addStore(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    if (await persistStore({
      name: fields.get('name').trim(),
      website_url: fields.get('website_url').trim(),
    })) form.reset()
  }

  async function persistStore(store) {
    setSaveError('')
    setSaving(true)

    try {
      const response = await saveStore(accessToken, store)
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

      const saved = await response.json()
      setStores((previous) => [saved, ...previous])
      return true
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

  const savedCatalogs = new Set(stores?.map((store) => store.catalog_name))
  const availableCatalogs = catalogs.filter((catalog) => !savedCatalogs.has(catalog.name))

  return (
    <div>
      <p className="text-sm text-stone-700">Explore searches the catalogs of the stores you save here.</p>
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
                  <p className="mt-1 text-xs text-stone-700">
                    {store.catalog_name ? 'Searchable in Explore' : 'Catalog search unavailable'}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {availableCatalogs.length > 0 && (
            <section aria-labelledby="searchable-stores-heading" className="mt-6 border-t border-stone-300 pt-5">
              <h2 id="searchable-stores-heading" className="text-sm font-semibold">Add searchable stores</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {availableCatalogs.map((catalog) => (
                  <button
                    key={catalog.website_url}
                    type="button"
                    disabled={saving}
                    onClick={() => persistStore(catalog)}
                    className="min-h-10 rounded-sm border border-stone-400 px-3 text-sm hover:bg-[#eee8de] disabled:opacity-60"
                  >Add {catalog.name}</button>
                ))}
              </div>
            </section>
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
    </div>
  )
}
