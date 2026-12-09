import { useEffect, useRef } from 'react'
import AskPanel from './AskPanel.jsx'

export default function AskWorkspace({ accessToken, open, onClose, trigger, opener }) {
  const closeButton = useRef(null)

  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true })
  }, [open])

  function dismiss() {
    onClose()
    const focusTarget = opener.current?.isConnected ? opener.current : trigger.current
    focusTarget?.focus({ preventScroll: true })
  }

  return (
    <section id="ask-workspace" className="ask-workspace" role="dialog" aria-labelledby="ask-workspace-title" hidden={!open}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          dismiss()
        }
      }}
      onClick={(event) => {
        if (event.target.closest?.('a[href^="#/"]')) onClose()
      }}>
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-stone-200 px-4 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-[#e9eddf] text-[#303e29]" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <path d="M4 5h16v11H9l-5 4V5Z" />
                <path d="M8 10h8m-8 3h5" />
              </svg>
            </span>
            <h2 id="ask-workspace-title" className="font-serif text-2xl leading-none tracking-tight">Ask</h2>
          </div>
          <button ref={closeButton} type="button" aria-label="Close Ask" title="Close Ask" onClick={dismiss}
            className="grid size-10 shrink-0 place-items-center rounded-lg text-stone-700 hover:bg-[#eee8de]">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <AskPanel accessToken={accessToken} open={open} />
      </div>
    </section>
  )
}
