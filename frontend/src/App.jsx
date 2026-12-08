import AccountPanel from './features/auth/AccountPanel.jsx'

export default function App() {
  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col px-4 sm:px-10">
      <header className="border-b border-stone-400/60 py-5 sm:py-7">
        <p className="font-serif text-3xl leading-none font-medium tracking-[-0.055em] sm:text-5xl">
          The Daily Picks
        </p>
      </header>

      <AccountPanel />
    </div>
  )
}
