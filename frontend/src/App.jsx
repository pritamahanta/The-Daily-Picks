import AccountPanel from './features/auth/AccountPanel.jsx'

export default function App() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto w-full max-w-7xl border-b border-stone-400/60 px-4 py-4 sm:px-10 sm:py-5">
        <p className="font-serif text-3xl leading-none font-medium tracking-[-0.055em] sm:text-5xl">
          The Daily Picks
        </p>
      </header>

      <AccountPanel />
    </div>
  )
}
