import { useEffect, useState } from 'react'
import { listCollections, saveProduct } from './collectionsApi.js'

export default function SaveToCollection({ accessToken, product }) {
  const [open, setOpen] = useState(false)
  const [collections, setCollections] = useState(null)
  const [choice, setChoice] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    listCollections(accessToken, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return
        setCollections(items)
        setChoice(items[0]?.id ?? '')
      })
      .catch(() => {
        if (!controller.signal.aborted) setCollections([])
      })
    return () => controller.abort()
  }, [accessToken, open])

  async function submit(event) {
    event.preventDefault()
    const collectionName = choice ? collections.find((item) => item.id === choice)?.name : name.trim()
    if (!collectionName) return
    setSaving(true)
    setNotice(null)
    try {
      const result = await saveProduct(accessToken, collectionName, product)
      setCollections((items) => items.some((item) => item.id === result.collection.id)
        ? items
        : [result.collection, ...items])
      setChoice(result.collection.id)
      setName('')
      setNotice({ collection: result.collection })
    } catch (error) {
      setNotice({ error: error.message })
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-3 block min-h-10 cursor-pointer text-sm underline underline-offset-4">Save to collection</button>
  }
  if (!collections) return <p role="status" className="mt-4 text-sm">Loading collections…</p>
  return (
    <form className="mt-4 grid gap-2 border-t border-stone-300 pt-4" onSubmit={submit}>
      {collections.length > 0 && (
        <div className="grid gap-1 text-sm">
          <label htmlFor="save-product-collection">Collection</label>
          <select id="save-product-collection" className="explore-filter" value={choice} onChange={(event) => setChoice(event.target.value)} disabled={saving}>
            {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            <option value="">New collection</option>
          </select>
        </div>
      )}
      {!choice && (
        <label className="grid gap-1 text-sm">
          Collection name
          <input className="account-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={saving} />
        </label>
      )}
      <button type="submit" disabled={saving} className="w-fit cursor-pointer rounded-sm border border-stone-400 px-4 py-2 text-sm font-medium disabled:opacity-60">
        {saving ? 'Saving…' : 'Save product'}
      </button>
      {notice?.error && <p role="alert" className="text-sm text-red-800">{notice.error}</p>}
      {notice?.collection && (
        <p role="status" className="text-sm">
          Saved to <a className="underline underline-offset-4" href={`#/collections?collection=${notice.collection.id}`}>{notice.collection.name}</a>.
        </p>
      )}
    </form>
  )
}
