export const allStores = { include: null, exclude: [] }

export function applyExploreView(current, update) {
  const included = new Set(update.include_stores)
  const hidden = new Set(update.exclude_stores)
  let include = current.include
  let exclude = new Set(current.exclude)

  if (update.mode === 'only') {
    include = [...included]
    exclude = new Set()
  } else if (update.mode === 'all') {
    include = null
    exclude = new Set()
  } else if (update.mode === 'add') {
    if (include) include = [...new Set([...include, ...included])]
    for (const store of included) exclude.delete(store)
  }
  for (const store of hidden) exclude.add(store)

  return { include, exclude: [...exclude] }
}

export function storeIsVisible(store, view) {
  return (view.include === null || view.include.includes(store)) && !view.exclude.includes(store)
}

export function checkedStores(available, view) {
  if (view.include === null && !view.exclude.length) return []
  return (view.include ?? available).filter((store) => !view.exclude.includes(store))
}
