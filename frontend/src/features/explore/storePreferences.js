function storeLocation(url) {
  try {
    const { hostname, pathname } = new URL(url)
    return { host: hostname.toLowerCase().replace(/^www\./, ''), path: pathname.replace(/\/+$/, '') }
  } catch {
    return null
  }
}

export function productLocationKey(url) {
  const location = storeLocation(url)
  return location ? location.host + location.path : url
}

export function matchesSavedStore(url, stores) {
  const location = storeLocation(url)
  return Boolean(location && stores.some((store) => {
    const saved = storeLocation(store.website_url)
    return saved && (
      location.host === saved.host
      || location.host.endsWith(`.${saved.host}`)
      || saved.host.endsWith(`.${location.host}`)
    )
  }))
}
