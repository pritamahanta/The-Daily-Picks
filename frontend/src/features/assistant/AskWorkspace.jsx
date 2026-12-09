import { useEffect, useRef } from 'react'
import AskPanel from './AskPanel.jsx'

export default function AskWorkspace({ accessToken, open, onClose, trigger, opener, onExploreUpdate }) {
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
      <AskPanel accessToken={accessToken} open={open} onClose={dismiss} closeButton={closeButton} onExploreUpdate={onExploreUpdate} />
    </section>
  )
}
