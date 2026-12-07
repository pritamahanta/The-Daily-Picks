import AccountPanel from './features/auth/AccountPanel.jsx'

export default function App() {
  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col px-5 sm:px-10">
      <header className="border-b border-stone-300 py-6 sm:py-8">
        <p className="text-xs font-semibold tracking-[0.24em] uppercase">The Daily Picks</p>
      </header>

      <AccountPanel />
    </div>
  )
}
