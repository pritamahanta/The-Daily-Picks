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
    <main className="grid flex-1 gap-8 py-7 sm:py-12 lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-14">
      <section className="flex min-h-52 flex-col justify-end bg-[#342620] p-6 text-[#fff6e9] sm:p-10 lg:min-h-96">
        <h1 className="max-w-[12ch] font-serif text-5xl leading-[0.95] tracking-[-0.06em] sm:text-7xl">
          Your orders in one place
        </h1>
        <p className="mt-5 max-w-xs text-sm leading-relaxed text-[#ead9c8]">
          Track purchases, deliveries, and refunds from the stores you shop.
        </p>
      </section>

      <section className="w-full max-w-md border border-stone-300 bg-[#fbf8f0] p-5 sm:p-8 lg:mx-auto" aria-labelledby="account-heading">
        <AccountForm initialError={signInMessage} onSignIn={setSession} />
      </section>
    </main>
  )
}
