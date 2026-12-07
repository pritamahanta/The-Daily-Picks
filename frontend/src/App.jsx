import { useEffect, useState } from 'react'

const apiOrigin = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export default function App() {
  const [session, setSession] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!session) return

    const timeout = window.setTimeout(() => {
      setSession(null)
      setError('Your session expired. Sign in again.')
    }, Math.max(0, session.expiresAt - Date.now()))

    return () => window.clearTimeout(timeout)
  }, [session])

  async function signIn(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setError('')
    setSubmitting(true)

    try {
      const login = await fetch(`${apiOrigin}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fields.get('email').trim(),
          password: fields.get('password'),
        }),
      })

      if (login.status === 401) {
        setError('That email or password doesn’t match. Try again.')
        return
      }
      if (!login.ok) throw new Error('Login failed')

      const { access_token, expires_in } = await login.json()
      const expiresAt = Date.now() + expires_in * 1000
      const profile = await fetch(`${apiOrigin}/api/auth/me`, {
        headers: { Authorization: `Bearer ${access_token}` },
      })
      if (!profile.ok) throw new Error('Could not load account')

      const user = await profile.json()
      form.reset()
      setSession({ user, expiresAt })
    } catch {
      setError('Sign-in is unavailable right now. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function signOut() {
    setSession(null)
    setError('')
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col px-5 sm:px-10">
      <header className="border-b border-stone-300 py-6 sm:py-8">
        <p className="text-xs font-semibold tracking-[0.24em] uppercase">The Daily Picks</p>
      </header>

      <main className="grid flex-1 gap-10 py-10 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16">
        <section className="flex min-h-56 flex-col justify-end bg-[#e9e5dc] p-7 sm:p-12 lg:min-h-112">
          <h1 className="font-serif text-6xl leading-[0.9] tracking-[-0.065em] sm:text-8xl">
            Style &amp; care
          </h1>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-stone-700">
            Keep track of what you buy and find what to try next.
          </p>
        </section>

        <section className="w-full max-w-md lg:mx-auto" aria-labelledby="account-heading">
          {session ? (
            <>
              <h2 id="account-heading" className="text-2xl font-medium">Your account</h2>
              <p className="mt-4 break-all text-sm text-stone-700">{session.user.email}</p>
              <button
                type="button"
                onClick={signOut}
                className="mt-7 border border-stone-400 px-5 py-3 text-sm font-medium hover:border-stone-950"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <h2 id="account-heading" className="mb-7 text-2xl font-medium">Sign in</h2>
              <form className="grid gap-5" onSubmit={signIn} aria-busy={submitting}>
                <label className="grid gap-2 text-sm font-medium">
                  Email
                  <input
                    className="account-input"
                    type="email"
                    name="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                  />
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  Password
                  <input
                    className="account-input"
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    maxLength={128}
                    required
                  />
                </label>
                {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 bg-stone-950 px-5 py-3 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
