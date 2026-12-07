import { useEffect, useState } from 'react'

const apiOrigin = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

const statusText = {
  checking: 'Checking API connection…',
  online: 'API connected',
  offline: 'API unavailable',
}

export default function App() {
  const [status, setStatus] = useState('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function checkApi() {
      try {
        const response = await fetch(`${apiOrigin}/api/health`, {
          signal: controller.signal,
        })
        if (!response.ok) {
          throw new Error('Health request failed')
        }

        const health = await response.json()
        if (!controller.signal.aborted) {
          setStatus(health.status === 'ok' ? 'online' : 'offline')
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatus('offline')
        }
      }
    }

    checkApi()
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setStatus('checking')
    setAttempt((previous) => previous + 1)
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl items-center px-6 py-16">
      <div className="w-full border-y border-stone-300 py-12 sm:py-16">
        <h1 className="font-serif text-5xl leading-tight tracking-tight sm:text-7xl">
          The Daily Picks
        </h1>
        <p className="mt-4 max-w-lg text-lg text-stone-700">
          Discover, shop, and track your style and grooming essentials.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-4 text-sm">
          <p role="status" className="font-medium">{statusText[status]}</p>
          {status === 'offline' && (
            <button
              type="button"
              onClick={retry}
              className="rounded border border-stone-400 px-3 py-1.5 hover:bg-stone-200 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </main>
  )
}
