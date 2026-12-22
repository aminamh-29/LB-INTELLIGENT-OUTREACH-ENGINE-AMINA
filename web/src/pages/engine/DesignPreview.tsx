import { useState } from 'react'
import { toast } from 'sonner'
import EmailPreview from '@/components/EmailPreview'
import Tile from '@/components/Tile'
import { api, type Lead, type Settings } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import type { Draft } from '@/lib/engine'
import { cn } from '@/lib/utils'

/** The draft as the recipient will see it, with the design picker for this company. */
export default function DesignPreview({ lead, draft, onChanged }: { lead: Lead; draft: Draft; onChanged: () => void }) {
  const { data: designs } = usePoll(() => api<{ id: string; name: string; note: string }[]>('/email/designs'), [], () => false, 'designs')
  const { data: cfg } = usePoll(() => api<{ settings: Settings }>('/settings'), [], () => false, 'settings')
  const [picked, setPicked] = useState<string | null>(null)
  const current = picked ?? lead.design ?? cfg?.settings.emailBrand?.design ?? 'classic'
  const c = draft.content
  const choose = async (id: string) => {
    setPicked(id)
    try { await api(`/engine/companies/${lead.id}`, { method: 'PATCH', body: { design: id } }); onChanged() } catch (e) { setPicked(null); toast.error((e as Error).message) }
  }
  return (
    <Tile title="How it will look">
      <div role="radiogroup" aria-label="Email design" className="mb-3 flex flex-wrap gap-1.5">{designs?.map((d) => (
        <button key={d.id} type="button" role="radio" aria-checked={current === d.id} title={d.note} onClick={() => choose(d.id)}
          className={cn('rounded-full border px-3 py-1 text-[13px]', current === d.id ? 'border-primary bg-accent font-medium text-primary' : 'hover:bg-muted')}>{d.name}</button>))}</div>
      <dl className="mb-3 grid grid-cols-[60px_minmax(0,1fr)] gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-[13px]">
        <dt className="text-muted-foreground">To</dt><dd className="truncate">{lead.contact_email || 'No email address yet'}</dd>
        <dt className="text-muted-foreground">Subject</dt><dd className="truncate font-medium">{c.subject}</dd>
      </dl>
      <EmailPreview title="" height={460} subject={c.subject} brand={{ design: current }}
        body={`${c.greeting}\n\n${c.body}\n\n[${c.cta_text}](${c.cta_url})\n\n${c.signature}`} />
      <p className="mt-2 text-xs text-muted-foreground">The design applies to this company’s unsent email and follow-ups. The colour is set in Settings.</p>
    </Tile>
  )
}
