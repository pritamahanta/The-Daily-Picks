import { useEffect, useState } from 'react'
import PurchasesPanel from '../purchases/PurchasesPanel.jsx'
import ReceiptInbox from '../receipts/ReceiptInbox.jsx'
import StoresPanel from '../stores/StoresPanel.jsx'
import AccountForm from './AccountForm.jsx'

export default function AccountPanel() {
  const [session, setSession] = useState(null)
  const [signInMessage, setSignInMessage] = useState('')
  const [receiptImportVersion, setReceiptImportVersion] = useState(0)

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

  return (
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
          <PurchasesPanel accessToken={session.accessToken} refreshKey={receiptImportVersion} />
          <ReceiptInbox
            accessToken={session.accessToken}
            onPurchaseImported={() => setReceiptImportVersion((version) => version + 1)}
          />
          <StoresPanel accessToken={session.accessToken} />
        </>
      ) : (
        <AccountForm initialError={signInMessage} onSignIn={setSession} />
      )}
    </section>
  )
}
