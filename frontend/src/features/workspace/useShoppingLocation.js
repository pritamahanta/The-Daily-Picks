import { useSyncExternalStore } from 'react'

function getHash() {
  return window.location.hash
}

function subscribe(notify) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export default function useShoppingLocation() {
  const [path, query] = useSyncExternalStore(subscribe, getHash).split('?')
  return { path, query: new URLSearchParams(query) }
}
