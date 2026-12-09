import GmailConnectionControls from './GmailConnectionControls.jsx'

export default function ConnectionsPanel({ accessToken }) {
  return (
    <section aria-labelledby="gmail-connection-heading" className="max-w-3xl rounded-xl border border-stone-300 bg-[#f2ede3] p-4 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg border border-stone-200 bg-[#fffcf6] text-xl font-semibold text-[#a23c38]">M</span>
        <div>
          <h2 id="gmail-connection-heading" className="text-lg font-semibold">Gmail</h2>
          <p className="text-sm text-stone-700">Order updates and support emails</p>
        </div>
      </div>
      <GmailConnectionControls accessToken={accessToken} purpose="manage" />
    </section>
  )
}
