import { useState } from 'react'
import { submitCredentials } from './authApi.js'

export default function AccountForm({ initialError, onSignIn }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(initialError)
  const [creatingAccount, setCreatingAccount] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState('')

  const actionLabel = creatingAccount ? 'Create account' : 'Sign in'

  async function submitAccountForm(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setError('')
    setRegisteredEmail('')
    setSubmitting(true)

    try {
      const endpoint = creatingAccount ? 'register' : 'login'
      const response = await submitCredentials(endpoint, {
        email: fields.get('email').trim(),
        password: fields.get('password'),
      })

      if (response.status === 401) {
        setError('That email or password doesn’t match. Try again.')
        return
      }
      if (response.status === 409) {
        setError('An account already uses this email. Sign in instead.')
        return
      }
      if (response.status === 422 && creatingAccount) {
        setError('Enter a valid email and a password of 15–128 characters.')
        return
      }
      if (!response.ok) throw new Error('Account request failed')

      const data = await response.json()
      if (creatingAccount) {
        setRegisteredEmail(data.email)
        setCreatingAccount(false)
        return
      }

      const { access_token, expires_in } = data
      if (typeof access_token !== 'string' || !access_token || !Number.isFinite(expires_in) || expires_in <= 0) {
        throw new Error('Invalid sign-in response')
      }
      const expiresAt = Date.now() + expires_in * 1000
      onSignIn({ expiresAt, accessToken: access_token })
    } catch {
      setError(creatingAccount
        ? 'Account creation is unavailable right now. Try again.'
        : 'Sign-in is unavailable right now. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function switchForm() {
    setCreatingAccount((previous) => !previous)
    setRegisteredEmail('')
    setError('')
  }

  return (
    <>
      <h2 id="account-heading" className="mb-7 text-2xl font-medium">{actionLabel}</h2>
      {registeredEmail && (
        <p role="status" className="mb-5 text-sm text-stone-700">
          Account created. Sign in with your new password.
        </p>
      )}
      <form
        key={actionLabel}
        className="grid gap-5"
        onSubmit={submitAccountForm}
        aria-busy={submitting}
      >
        <label className="grid gap-2 text-sm font-medium">
          Email
          <input
            className="account-input"
            type="email"
            name="email"
            autoComplete="email"
            defaultValue={registeredEmail}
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
            autoComplete={creatingAccount ? 'new-password' : 'current-password'}
            minLength={creatingAccount ? 15 : undefined}
            aria-describedby={creatingAccount ? 'password-hint' : undefined}
            maxLength={128}
            required
          />
        </label>
        {creatingAccount && (
          <p id="password-hint" className="text-sm text-stone-700">Use at least 15 characters.</p>
        )}
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 bg-stone-950 px-5 py-3 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Please wait…' : actionLabel}
        </button>
      </form>
      <button
        type="button"
        onClick={switchForm}
        disabled={submitting}
        className="mt-6 text-sm font-medium underline underline-offset-4 disabled:opacity-60"
      >
        {creatingAccount ? 'Back to sign in' : 'Create an account'}
      </button>
    </>
  )
}
