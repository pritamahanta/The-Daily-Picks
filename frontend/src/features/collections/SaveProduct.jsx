import { useEffect, useState } from 'react'
import { getSavedStatus, saveProduct } from './savedProductsApi.js'

export default function SaveProduct({ accessToken, product, showSavedLink = true }) {
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getSavedStatus(accessToken, product.url, controller.signal)
      .then((status) => {
        if (status.saved && !controller.signal.aborted) setSaved(true)
      })
      .catch(() => {
        // The save request is idempotent if the status check is unavailable.
      })
    return () => controller.abort()
  }, [accessToken, product.url])

  async function save() {
    setSaving(true)
    setError('')
    try {
      await saveProduct(accessToken, product)
      setSaved(true)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 text-sm">
      {saved ? (
        <div className="flex min-h-11 flex-wrap items-center gap-3">
          <span role="status" className="font-medium">Saved</span>
          {showSavedLink && <a className="underline underline-offset-4" href="#/saved">View saved items</a>}
        </div>
      ) : (
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="min-h-11 cursor-pointer rounded-sm border border-stone-400 px-4 font-medium disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    </div>
  )
}
