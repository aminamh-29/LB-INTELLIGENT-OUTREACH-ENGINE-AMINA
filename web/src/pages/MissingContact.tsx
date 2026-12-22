import { ExternalLink, UserSearch } from 'lucide-react'
import AddContact from '@/components/AddContact'
import { buttonVariants } from '@/components/ui/button'
import type { Lead } from '@/lib/api'
import { canWork } from '@/lib/perms'

/** Asks for the address the research could not find, with the two quickest places to look. */
export default function MissingContact({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const link = buttonVariants({ variant: 'outline', size: 'sm' })
  const search = `https://www.google.com/search?q=${encodeURIComponent(`"${lead.domain}" email OR phone contact`)}`
  if (!canWork()) return null
  return (
    <section aria-label="Contact needed" className="journey-step grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)_minmax(0,320px)] lg:items-end">
      <div>
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-amber-950"><UserSearch className="size-4" />We could not find an email for {lead.company || lead.domain}</h2>
        <p className="mt-1 text-sm text-amber-900">Please look it up and add it. A phone number helps too.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <a className={link} href={lead.website} target="_blank" rel="noreferrer">Open their website<ExternalLink /></a>
          <a className={link} href={search} target="_blank" rel="noreferrer">Search the web<ExternalLink /></a>
        </div>
      </div>
      <div className="grid gap-1 text-[13px] font-medium">Email<AddContact leadId={lead.id} type="email" onSaved={onSaved} /></div>
      {lead.contact_phone ? <p className="text-sm text-amber-900">Phone on record: {lead.contact_phone}</p> : <div className="grid gap-1 text-[13px] font-medium">Phone (optional)<AddContact leadId={lead.id} type="phone" onSaved={onSaved} /></div>}
    </section>
  )
}
