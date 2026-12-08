import { useEffect, useRef, useState } from 'react'
import HomeHero from '../home/HomeHero.jsx'
import ShoppingWorkspace from '../workspace/ShoppingWorkspace.jsx'
import AccountForm from './AccountForm.jsx'

export default function AccountPanel() {
  const [session, setSession] = useState(null)
  const [signInMessage, setSignInMessage] = useState('')
  const accountSection = useRef(null)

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
    <main className="flex-1">
      <HomeHero>
        <button type="button" className="home-action" onClick={() => accountSection.current?.focus()}>
          Go to sign in
        </button>
      </HomeHero>
      <div className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <section ref={accountSection} tabIndex={-1} className="border border-stone-300 bg-[#fbf8f0] p-5 sm:p-8" aria-labelledby="account-heading">
          <AccountForm initialError={signInMessage} onSignIn={setSession} />
        </section>
      </div>
    </main>
  )
}
