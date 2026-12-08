import { useEffect, useState } from 'react'
import { apiOrigin } from '../../apiOrigin.js'
import { editableAmount, toMinorUnits } from '../../money.js'

const preferenceFields = [
  { key: 'fits', label: 'Fits' },
  { key: 'colors', label: 'Colors' },
  { key: 'styles', label: 'Styles' },
]

export default function PreferencesPanel({ accessToken }) {
  const [settings, setSettings] = useState(null)
  const [budget, setBudget] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiOrigin}/api/preferences`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Could not load shopping preferences.')
        return response.json()
      })
      .then((data) => {
        if (controller.signal.aborted) return
        setSettings(data)
        setBudget(data.profile.budget_paise === null ? '' : editableAmount(data.profile.budget_paise, 'INR'))
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice({ error: 'Could not load shopping preferences.' })
      })
    return () => controller.abort()
  }, [accessToken, attempt])

  function updateChoice(key, option, checked) {
    setNotice(null)
    setSettings((current) => ({
      ...current,
      profile: {
        ...current.profile,
        [key]: checked ? [...current.profile[key], option] : current.profile[key].filter((value) => value !== option),
      },
    }))
  }

  async function submit(event) {
    event.preventDefault()
    const value = budget.trim()
    const budgetPaise = value ? toMinorUnits(value, 'INR') : null
    if (value && (budgetPaise === null || budgetPaise <= 0)) {
      setNotice({ error: 'Enter a positive budget with up to two decimal places.' })
      return
    }

    setSaving(true)
    setNotice(null)
    try {
      const response = await fetch(`${apiOrigin}/api/preferences`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...settings.profile, budget_paise: budgetPaise }),
      })
      if (!response.ok) throw new Error('Could not save your preferences. Try again.')
      const profile = await response.json()
      setSettings((current) => ({ ...current, profile }))
      setNotice({ success: true })
    } catch {
      setNotice({ error: 'Could not save your preferences. Try again.' })
    } finally {
      setSaving(false)
    }
  }

  if (!settings) {
    return notice?.error ? (
      <p role="alert" className="text-sm text-red-800">
        {notice.error}{' '}
        <button type="button" className="underline" onClick={() => { setNotice(null); setAttempt((count) => count + 1) }}>Try again</button>
      </p>
    ) : <p role="status" className="text-sm">Loading shopping preferences…</p>
  }

  return (
    <form onSubmit={submit} className="max-w-2xl" aria-busy={saving}>
      <p className="mb-6 text-sm text-stone-700">
        These optional preferences help Explore rank products from your stores. Details you enter in a search take priority.
      </p>
      <fieldset disabled={saving} className="grid gap-5 disabled:opacity-70">
        <legend className="sr-only">Shopping preferences</legend>
        <label className="grid max-w-xs gap-1 text-sm font-medium">
          Usual budget per item (₹)
          <input className="account-input" type="number" inputMode="decimal" min="0.01" max="9999999.99" step="0.01"
            placeholder="No usual budget" value={budget} onChange={(event) => { setBudget(event.target.value); setNotice(null) }} />
        </label>
        {preferenceFields.map(({ key, label }) => (
          <fieldset key={key} className="border-t border-stone-300 pt-2">
            <legend className="pr-2 text-sm font-semibold">{label}</legend>
            <div className="flex flex-wrap gap-2">
              {settings.options[key].map((option) => (
                <label key={option} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-sm border border-stone-400 px-3 text-sm capitalize has-checked:border-stone-700 has-checked:bg-[#eee8de]">
                  <input type="checkbox" checked={settings.profile[key].includes(option)}
                    onChange={(event) => updateChoice(key, option, event.target.checked)} />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <button type="submit" className="w-fit cursor-pointer rounded-sm bg-[#2b3424] px-4 py-2 text-sm font-medium text-white">
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </fieldset>
      {notice?.error && <p role="alert" className="mt-3 text-sm text-red-800">{notice.error}</p>}
      {notice?.success && (
        <p role="status" className="mt-3 text-sm">Preferences saved. <a href="#/explore" className="underline underline-offset-4">Go to Explore</a></p>
      )}
    </form>
  )
}
