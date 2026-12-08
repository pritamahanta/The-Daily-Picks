export default function HomeFooter() {
  function backToTop() {
    document.getElementById('home-heading')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }

  return (
    <footer className="bg-[#f2ede3] text-[#24201c]">
      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-8 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-10 sm:px-8 sm:py-12">
        <p className="font-serif text-3xl tracking-tight">The Daily Picks</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <a href="#/" className="underline-offset-4 hover:underline" onClick={backToTop}>Home</a>
          <a href="#/explore" className="underline-offset-4 hover:underline">Explore</a>
        </nav>
        <button type="button" onClick={backToTop} className="w-fit cursor-pointer text-sm underline underline-offset-4">
          Back to top <span aria-hidden="true">↑</span>
        </button>
      </div>
      <p className="bg-[#2b3424] px-5 py-3 text-center text-xs text-[#f2ede3]">
        © {new Date().getFullYear()} The Daily Picks
      </p>
    </footer>
  )
}
