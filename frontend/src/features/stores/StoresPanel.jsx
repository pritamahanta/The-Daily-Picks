import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import StoreLogo from './StoreLogo.jsx'
import { getStoresRevision, listCatalogs, listStores, removeStore, saveStore, subscribeToStoreChanges } from './storesApi.js'

export default function StoresPanel({ accessToken }) {
  const [stores, setStores] = useState(null)
  const [catalogs, setCatalogs] = useState([])
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [showAdd, setShowAdd] = useState(false)
  const [pending, setPending] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [notice, setNotice] = useState('')
  const storeRevision = useSyncExternalStore(subscribeToStoreChanges, getStoresRevision)
  const addButton = useRef(null)
  const nameInput = useRef(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadStores() {
      try {
        const response = await listStores(accessToken, controller.signal)
        if (controller.signal.aborted) return
        if (response.status === 401) {
          setLoadError('Sign in again to see your stores.')
          return
        }
        if (!response.ok) throw new Error('Store list failed')

        const savedStores = await response.json()
        if (!controller.signal.aborted) {
          setStores(savedStores)
          setLoadError('')
        }
      } catch {
        if (!controller.signal.aborted) setLoadError('Could not load your stores.')
      }
    }

    loadStores()
    return () => controller.abort()
  }, [accessToken, loadAttempt, storeRevision])

  useEffect(() => {
    const controller = new AbortController()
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

  useEffect(() => {
    if (showAdd) nameInput.current?.focus()
  }, [showAdd])

  function closeAdd() {
    setSaveError('')
    setShowAdd(false)
    addButton.current?.focus()
  }

  function addStore(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const website = fields.get('website_url').trim()
    const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(website)

    persistStore({
      name: fields.get('name').trim(),
      website_url: website && !hasScheme ? `https://${website}` : website,
    })
  }

  async function persistStore(store) {
    setSaveError('')
    setRemoveError('')
    setNotice('')
    setPending('add')

    try {
      const response = await saveStore(accessToken, store)
      if (response.status === 409) {
        setSaveError('You’ve already added this store.')
        return
      }
      if (response.status === 422) {
        setSaveError('Enter a store name and a valid website address.')
        return
      }
      if (response.status === 401) {
        setSaveError('Sign in again to add a store.')
        return
      }
      if (!response.ok) throw new Error('Save failed')

      const saved = await response.json()
      setStores((previous) => [saved, ...(previous ?? []).filter((entry) => entry.id !== saved.id)])
      setNotice(`${saved.name} added.`)
      closeAdd()
    } catch {
      setSaveError('Could not add the store. Try again.')
    } finally {
      setPending(null)
    }
  }

  async function deleteStore(store) {
    setRemoveError('')
    setNotice('')
    setPending(store.id)

    try {
      const response = await removeStore(accessToken, store.id)
      if (response.status === 401) {
        setRemoveError('Sign in again to remove a store.')
        return
      }
      if (!response.ok && response.status !== 404) throw new Error('Remove failed')

      setStores((previous) => previous.filter((entry) => entry.id !== store.id))
      setNotice(`${store.name} removed.`)
      addButton.current?.focus()
    } catch {
      setRemoveError(`Could not remove ${store.name}. Try again.`)
    } finally {
      setPending(null)
    }
  }

  function retry() {
    setLoadError('')
    setLoadAttempt((previous) => previous + 1)
  }

  const savedCatalogs = new Set(stores?.map((store) => store.catalog_name))
  const availableCatalogs = catalogs.filter((catalog) => !savedCatalogs.has(catalog.name))
  const saving = pending === 'add'

  if (loadError) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="alert" className="text-red-800">{loadError}</p>
        <button type="button" onClick={retry} className="underline underline-offset-4">Retry</button>
      </div>
    )
  }

  if (stores === null) {
    return <p role="status" className="text-sm text-stone-700">Loading stores…</p>
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-700">Explore looks for products in supported stores you add here.</p>
        <button
          type="button"
          ref={addButton}
          aria-expanded={showAdd}
          aria-controls={showAdd ? 'add-store-form' : undefined}
          onClick={() => {
            if (pending !== null) return
            if (showAdd) closeAdd()
            else setShowAdd(true)
          }}
          aria-disabled={pending !== null}
          className="min-h-11 rounded-md bg-stone-950 px-4 text-sm font-medium text-white hover:bg-stone-800 aria-disabled:opacity-60"
        >
          <span aria-hidden="true" className="mr-1.5">+</span>Add store
        </button>
      </div>

      {showAdd && (
        <form id="add-store-form" className="mt-5 grid gap-4 rounded-xl border border-stone-300 bg-[#fcf9f2] p-4 sm:p-5" onSubmit={addStore} aria-busy={saving}>
          {availableCatalogs.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">Suggested stores</p>
              <div className="flex flex-wrap gap-2">
                {availableCatalogs.map((catalog) => (
                  <button
                    key={catalog.website_url}
                    type="button"
                    disabled={pending !== null}
                    onClick={() => persistStore(catalog)}
                    className="min-h-10 rounded-md border border-stone-300 px-3 text-sm hover:bg-stone-100 disabled:opacity-60"
                  ><span aria-hidden="true">+ </span>{catalog.name}</button>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">
              Store name
              <input ref={nameInput} className="account-input" name="name" maxLength={120} required />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Website
              <input
                className="account-input"
                name="website_url"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={512}
                placeholder="example.com"
                required
              />
            </label>
          </div>
          {saveError && <p role="alert" className="text-sm text-red-800">{saveError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={closeAdd} className="min-h-11 rounded-md px-4 text-sm hover:bg-stone-100 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={pending !== null} className="min-h-11 rounded-md bg-stone-950 px-4 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60">
              {saving ? 'Adding…' : 'Save store'}
            </button>
          </div>
        </form>
      )}

      <p role="status" className={notice ? 'mt-4 text-sm text-stone-700' : 'sr-only'}>{notice}</p>
      {removeError && <p role="alert" className="mt-4 text-sm text-red-800">{removeError}</p>}
      {stores.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-stone-300 p-5 text-sm text-stone-700">
          You haven’t added any stores yet.
        </p>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {stores.map((store) => (
            <li key={store.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-stone-300 bg-[#fcf9f2] p-3">
              <StoreLogo key={store.website_url} name={store.name} website={store.website_url} />
              <span className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">{store.name}</span>
              <button
                type="button"
                aria-label={`Remove ${store.name}`}
                disabled={pending !== null}
                onClick={() => deleteStore(store)}
                className="min-h-11 shrink-0 rounded-md px-2 text-sm text-stone-600 hover:bg-stone-200/60 hover:text-stone-950 disabled:opacity-60"
              >
                {pending === store.id ? 'Removing…' : 'Remove'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
