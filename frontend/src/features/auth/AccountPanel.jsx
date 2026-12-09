import { useEffect, useRef, useState } from 'react'
import ExplorePage from '../explore/ExplorePage.jsx'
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

const privatePages = new Set([
  '#/orders', '#/history', '#/overview', '#/purchases', '#/receipts',
  '#/stores', '#/saved', '#/collections', '#/preferences', '#/ask', '#/connections', '#/connections/gmail',
])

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
    if (path === '#/sign-in') {
      const next = query.get('next')
      const destination = next === '#/explore' || next?.startsWith('#/explore?') ? next : '#/explore'
      window.location.replace(destination)
    }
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
        searchTerm={exploring ? query.get('q')?.trim().slice(0, 120) : undefined}
      />
      {exploring ? (
        <ExplorePage headingRef={pageFocus} query={query} />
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
