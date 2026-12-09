import { assistantName } from '../assistant/assistantName.js'
import GmailConnectionControls from './GmailConnectionControls.jsx'

const gmailIcon = 'https://knowledge.workspace.google.com/static/images/icons/product/gmail.svg'

function GmailIcon() {
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white">
      <img src={gmailIcon} alt="" width="26" height="26" referrerPolicy="no-referrer" />
    </span>
  )
}

export default function ConnectionsPanel({ gmail = false, accessToken }) {
  if (gmail) {
    return (
      <section aria-label="Gmail permissions" className="max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <GmailIcon />
          <p className="text-sm leading-relaxed text-stone-700">Track orders from your emails and send support messages you draft in {assistantName}.</p>
        </div>
        <GmailConnectionControls accessToken={accessToken} purpose="manage" />
      </section>
    )
  }

  return (
    <ul aria-label="Available connections" className="grid max-w-3xl gap-3 sm:grid-cols-2">
      <li className="min-w-0">
        <a href="#/connections/gmail"
          className="flex min-h-20 items-center gap-3 rounded-xl border border-stone-300 bg-[#fffcf6] p-4 transition-colors hover:border-stone-400 hover:bg-white">
          <GmailIcon />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Gmail</span>
            <span className="mt-1 block text-sm text-stone-700">Order tracking and support emails</span>
          </span>
          <span aria-hidden="true" className="ml-auto text-xl text-stone-500">›</span>
        </a>
      </li>
    </ul>
  )
}
