import { useEffect, useState } from 'react'
import { formatTotal } from '../../money.js'
import { createCollection, listCollectionProducts, listCollections, removeCollectionProduct } from './collectionsApi.js'

function savedPrice(product) {
  return `${product.price_from ? 'From ' : ''}${formatTotal(product.price_paise, 'INR')}`
}

function CollectionComparison({ products }) {
  return (
    <section aria-labelledby="comparison-heading" className="mt-7 border-t border-stone-300 pt-4">
      <h2 id="comparison-heading" className="font-serif text-2xl">Compare saved products</h2>
      <div className="mt-3 overflow-x-auto" role="region" aria-label="Product comparison table" tabIndex={0}>
        <table className="min-w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-stone-300">
              <th scope="col" className="p-3">Product</th>
              {products.map((product) => <th scope="col" className="min-w-36 p-3" key={product.id}>{product.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {[
              ['Store', (product) => product.retailer],
              ['Price when saved', savedPrice],
              ['Fit notes', (product) => product.fit_note || '—'],
              ['Retailer link', (product) => (
                <a className="underline underline-offset-4" href={product.product_url} target="_blank" rel="noopener noreferrer">
                  Shop at {product.retailer}
                </a>
              )],
            ].map(([label, content]) => (
              <tr key={label} className="border-b border-stone-300 align-top">
                <th scope="row" className="p-3 font-medium">{label}</th>
                {products.map((product) => <td className="p-3" key={product.id}>{content(product)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function CollectionContents({ accessToken, collection }) {
  const [products, setProducts] = useState(null)
  const [checked, setChecked] = useState([])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [removing, setRemoving] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    listCollectionProducts(accessToken, collection.id, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setProducts(items)
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [accessToken, collection.id, attempt])

  function compare(productId, checkedNow) {
    setChecked((previous) => checkedNow ? [...previous, productId].slice(0, 3) : previous.filter((id) => id !== productId))
  }

  async function remove(product) {
    setRemoving(product.id)
    setError('')
    try {
      await removeCollectionProduct(accessToken, collection.id, product.id)
      setProducts((previous) => previous.filter((item) => item.id !== product.id))
      setChecked((previous) => previous.filter((id) => id !== product.id))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setRemoving(null)
    }
  }

  const comparison = (products ?? []).filter((product) => checked.includes(product.id))
  return (
    <section aria-labelledby="active-collection-heading" className="min-w-0">
      <h2 id="active-collection-heading" className="font-serif text-3xl tracking-tight wrap-anywhere">{collection.name}</h2>
      {error && (
        <p role="alert" className="my-3 text-sm text-red-800">
          {error}{' '}
          {!products && <button type="button" className="underline" onClick={() => { setError(''); setAttempt((count) => count + 1) }}>Try again</button>}
        </p>
      )}
      {!products && !error && <p role="status" className="mt-3 text-sm">Loading saved products…</p>}
      {products?.length === 0 && <p className="mt-3 text-sm">This collection is empty. <a href="#/explore" className="underline underline-offset-4">Find products in Explore</a>.</p>}
      {products?.length > 0 && (
        <>
          <p className="mt-2 text-sm text-stone-700">Select up to three products to compare. Prices reflect when each product was saved.</p>
          <ul aria-label="Saved products" className="mt-4 divide-y divide-stone-300">
            {products.map((product) => (
              <li key={product.id} className="grid grid-cols-[4rem_minmax(0,1fr)] items-start gap-3 py-4 sm:grid-cols-[5rem_minmax(0,1fr)_auto]">
                <img src={product.image_url} alt="" loading="lazy" referrerPolicy="no-referrer"
                  className="aspect-[3/4] w-full rounded-sm bg-[#eae4d9] object-cover" />
                <div className="min-w-0">
                  <a className="wrap-anywhere text-sm font-semibold underline underline-offset-4" href={product.product_url}
                    target="_blank" rel="noopener noreferrer">{product.name}</a>
                  <p className="mt-1 text-sm text-stone-700">{product.retailer} · {savedPrice(product)}</p>
                  {product.pre_order && <p className="mt-1 text-xs text-stone-700">Pre-order when saved</p>}
                  <label className="mt-2 flex min-h-8 w-fit cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={checked.includes(product.id)}
                      aria-label={`Compare ${product.name} at ${product.retailer}`}
                      disabled={checked.length >= 3 && !checked.includes(product.id)}
                      onChange={(event) => compare(product.id, event.target.checked)} />
                    Compare
                  </label>
                </div>
                <button type="button" disabled={removing !== null} onClick={() => remove(product)}
                  aria-label={`Remove ${product.name} from collection`} className="col-start-2 w-fit cursor-pointer text-sm underline underline-offset-4 sm:col-start-3 sm:row-start-1">
                  {removing === product.id ? 'Removing…' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {comparison.length > 1 && <CollectionComparison products={comparison} />}
    </section>
  )
}

export default function CollectionsPanel({ accessToken, collectionId }) {
  const [collections, setCollections] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listCollections(accessToken, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setCollections(items)
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [accessToken, attempt])

  async function addCollection(event) {
    event.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    setError('')
    try {
      const collection = await createCollection(accessToken, name.trim())
      setCollections((items) => items.some((item) => item.id === collection.id) ? items : [collection, ...items])
      setName('')
      window.location.hash = `#/collections?collection=${collection.id}`
    } catch (failure) {
      setError(failure.message)
    } finally {
      setCreating(false)
    }
  }

  if (!collections) {
    return error ? (
      <p role="alert" className="text-sm text-red-800">
        {error}{' '}
        <button type="button" className="underline" onClick={() => { setError(''); setAttempt((count) => count + 1) }}>Try again</button>
      </p>
    ) : <p role="status" className="text-sm">Loading collections…</p>
  }

  const active = collections.find((item) => item.id === collectionId) ?? collections[0]
  return (
    <div className="grid gap-7 md:grid-cols-[12rem_minmax(0,1fr)]">
      <div>
        {collections.length > 0 && (
          <nav aria-label="Product collections" className="grid gap-2 text-sm">
            {collections.map((item) => (
              <a key={item.id} href={`#/collections?collection=${item.id}`} aria-current={active?.id === item.id ? 'page' : undefined}
                className="wrap-anywhere underline-offset-4 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline">{item.name}</a>
            ))}
          </nav>
        )}
        <form onSubmit={addCollection} className="mt-4 grid max-w-xs gap-2">
          <label className="grid gap-1 text-sm">Collection name
            <input className="account-input" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} disabled={creating} />
          </label>
          <button type="submit" disabled={creating} className="min-h-10 w-fit cursor-pointer rounded-sm border border-stone-400 px-3 text-sm disabled:opacity-60">
            {creating ? 'Creating…' : 'Create collection'}
          </button>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        </form>
      </div>
      {active ? <CollectionContents key={active.id} accessToken={accessToken} collection={active} />
        : <p className="text-sm">Create a collection or <a href="#/explore" className="underline underline-offset-4">save a product from Explore</a>.</p>}
    </div>
  )
}
