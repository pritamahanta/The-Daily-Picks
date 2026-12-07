import AccountPanel from './features/auth/AccountPanel.jsx'

export default function App() {
  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col px-5 sm:px-10">
      <header className="border-b border-stone-300 py-6 sm:py-8">
        <p className="text-xs font-semibold tracking-[0.24em] uppercase">The Daily Picks</p>
      </header>

      <main className="grid flex-1 gap-10 py-10 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16">
        <section className="flex min-h-56 flex-col justify-end bg-[#e9e5dc] p-7 sm:p-12 lg:min-h-112">
          <h1 className="font-serif text-6xl leading-[0.9] tracking-[-0.065em] sm:text-8xl">
            Style &amp; care
          </h1>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-stone-700">
            Keep track of what you buy and find what to try next.
          </p>
        </section>

        <AccountPanel />
      </main>
    </div>
  )
}
