import { useEffect, useRef, useState } from 'react'
import ExploreResults from '../explore/ExploreResults.jsx'
import HomeHero from '../home/HomeHero.jsx'
import ShoppingHeader from '../workspace/ShoppingHeader.jsx'
import ShoppingWorkspace from '../workspace/ShoppingWorkspace.jsx'
import useShoppingLocation from '../workspace/useShoppingLocation.js'
import AccountForm from './AccountForm.jsx'

const guestLinks = [
  { href: '#/', label: 'Home' },
  { href: '#/explore', label: 'Explore' },
  { href: '#/sign-in', label: 'Sign in' },
]

export default function AccountPanel() {
  const [session, setSession] = useState(null)
  const [signInMessage, setSignInMessage] = useState('')
  const accountSection = useRef(null)
  const exploreHeading = useRef(null)
  const { path, query } = useShoppingLocation()
  const exploring = path === '#/explore'

  useEffect(() => {
    if (!session) return

    const timeout = window.setTimeout(() => {
      setSession(null)
      setSignInMessage('Your session expired. Sign in again.')
    }, Math.max(0, session.expiresAt - Date.now()))

    return () => window.clearTimeout(timeout)
  }, [session])

  useEffect(() => {
    if (session) return
    if (path === '#/sign-in') {
      accountSection.current?.focus({ preventScroll: true })
      accountSection.current?.scrollIntoView({ block: 'start' })
    } else {
      window.scrollTo(0, 0)
      if (exploring) exploreHeading.current?.focus({ preventScroll: true })
    }
  }, [exploring, path, session])

  function signOut() {
    setSession(null)
    setSignInMessage('')
  }

  if (session) return <ShoppingWorkspace session={session} onSignOut={signOut} />

  return (
    <>
      <ShoppingHeader links={guestLinks} active={exploring || path === '#/sign-in' ? path : '#/'} overlay={!exploring} />
      {exploring ? (
        <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-10 sm:py-12" aria-labelledby="explore-heading">
          <h1 id="explore-heading" ref={exploreHeading} tabIndex={-1} className="mb-6 font-serif text-5xl tracking-tight sm:text-7xl">Explore</h1>
          <ExploreResults term={query.get('q')?.trim().slice(0, 120)} />
        </main>
      ) : (
        <main aria-labelledby="home-heading">
          <HomeHero />
          <div className="mx-auto max-w-md px-4 py-8 sm:py-12">
            <section ref={accountSection} tabIndex={-1} className="scroll-mt-28 border border-stone-300 bg-[#fbf8f0] p-5 sm:p-8" aria-labelledby="account-heading">
              <AccountForm initialError={signInMessage} onSignIn={setSession} />
            </section>
          </div>
        </main>
      )}
    </>
  )
}
