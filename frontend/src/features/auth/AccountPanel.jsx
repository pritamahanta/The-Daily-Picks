import { useEffect, useRef, useState } from 'react'
import ExploreResults from '../explore/ExploreResults.jsx'
import HomeFooter from '../home/HomeFooter.jsx'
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

const privatePages = new Set(['#/overview', '#/purchases', '#/receipts', '#/stores', '#/ask'])

export default function AccountPanel() {
  const [session, setSession] = useState(null)
  const [signInMessage, setSignInMessage] = useState('')
  const pageFocus = useRef(null)
  const { path, query } = useShoppingLocation()
  const exploring = path === '#/explore'
  const signingIn = path === '#/sign-in' || privatePages.has(path)

  useEffect(() => {
    if (!session) return

    const timeout = window.setTimeout(() => {
      setSession(null)
      setSignInMessage('Your session expired. Sign in again.')
      if (!privatePages.has(window.location.hash.split('?')[0])) {
        window.location.replace('#/sign-in')
      }
    }, Math.max(0, session.expiresAt - Date.now()))

    return () => window.clearTimeout(timeout)
  }, [session])

  useEffect(() => {
    if (session) return
    window.scrollTo(0, 0)
    pageFocus.current?.focus({ preventScroll: true })
  }, [path, session])

  function signIn(nextSession) {
    if (path === '#/sign-in') window.location.replace('#/')
    setSession(nextSession)
  }

  function signOut() {
    setSession(null)
    setSignInMessage('')
    window.location.replace('#/')
  }

  if (session) return <ShoppingWorkspace session={session} onSignOut={signOut} />

  return (
    <>
      <ShoppingHeader
        links={guestLinks}
        active={signingIn ? '#/sign-in' : exploring ? '#/explore' : '#/'}
        overlay={!exploring && !signingIn}
      />
      {exploring ? (
        <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-10 sm:py-12" aria-labelledby="explore-heading">
          <h1 id="explore-heading" ref={pageFocus} tabIndex={-1} className="mb-6 font-serif text-5xl tracking-tight sm:text-7xl">Explore</h1>
          <ExploreResults term={query.get('q')?.trim().slice(0, 120)} />
        </main>
      ) : signingIn ? (
        <main className="mx-auto max-w-md px-4 py-8 sm:py-12" aria-labelledby="account-heading">
          <section ref={pageFocus} tabIndex={-1} className="border border-stone-300 bg-[#fbf8f0] p-5 sm:p-8" aria-labelledby="account-heading">
            <AccountForm initialError={signInMessage} onSignIn={signIn} />
          </section>
        </main>
      ) : (
        <>
          <main aria-labelledby="home-heading">
            <HomeHero headingRef={pageFocus} />
          </main>
          <HomeFooter />
        </>
      )}
    </>
  )
}
