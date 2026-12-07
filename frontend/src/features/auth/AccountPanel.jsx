import { useEffect, useState } from 'react'
import ShoppingWorkspace from '../workspace/ShoppingWorkspace.jsx'
import AccountForm from './AccountForm.jsx'

export default function AccountPanel() {
  const [session, setSession] = useState(null)
  const [signInMessage, setSignInMessage] = useState('')

  useEffect(() => {
    if (!session) return

    const timeout = window.setTimeout(() => {
      setSession(null)
      setSignInMessage('Your session expired. Sign in again.')
    }, Math.max(0, session.expiresAt - Date.now()))

    return () => window.clearTimeout(timeout)
  }, [session])

  function signOut() {
    setSession(null)
    setSignInMessage('')
  }

  if (session) return <ShoppingWorkspace session={session} onSignOut={signOut} />

  return (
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
        <AccountForm initialError={signInMessage} onSignIn={setSession} />
      </section>
    </main>
  )
}
