import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, type Lead, type Touch } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { STATUS_LABEL, WORKING, type Draft, type Run } from '@/lib/engine'
import { cn } from '@/lib/utils'

type Tab = 'research' | 'email' | 'sending' | 'contacts'
type Step = { label: string; done: boolean; at?: string | null; next: string; tab: Tab; action?: string }

const when = (v?: string | null) => (v ? new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '')

/** Where this company is, from added to reply, and the one thing to do next. */
export default function Journey({ lead, run, draft, onOpen }: { lead: Lead; run: Run | null; draft?: Draft; onOpen: (t: Tab) => void }) {
  const { data } = usePoll(() => api<{ touches: Touch[] }>(`/leads/${lead.id}/touches`), [lead.id, draft?.id, draft?.status, lead.outreach_state], () => false, `touches-${lead.id}`)
  const touches = data?.touches ?? []
  const sent = touches.filter((t) => t.status === 'sent')
  const first = sent[0]
  const clicked = sent.find((t) => t.clicks > 0 || t.outcome === 'clicked' || t.outcome === 'replied')
  const approved = draft?.status === 'approved' || draft?.status === 'exported'
  const working = !!run && WORKING.includes(run.status)
  const stopped = lead.outreach_state === 'unsubscribed' ? 'Unsubscribed. No more email will be sent.' : lead.outreach_state === 'bounced' ? 'The email bounced. Check the address.' : ''

  const steps: Step[] = [
    { label: 'Researched', done: !!run?.research, at: run?.research ? run.created_at : null, tab: 'research',
      next: working ? `${STATUS_LABEL[run!.status]}${run!.note ? `: ${run!.note}` : ''}` : run?.status === 'failed' ? 'Research failed. Try it again below.' : 'Research the website to begin.' },
    { label: 'Email written', done: !!draft, at: draft?.created_at, tab: 'research', action: 'See why', next: working ? 'Writing comes after research.' : run?.recipients?.find((r) => r.blocked)?.blocked ?? 'No email has been written yet.' },
    { label: 'Approved', done: approved || !!first, at: draft?.reviewed_at, tab: 'email', action: 'Review email', next: draft?.status === 'needs_review' ? 'Fix what is blocking the draft, then approve it.' : 'Read the email and approve it.' },
    { label: 'Sent', done: !!first, at: first?.sent_at, tab: 'sending', action: 'Go to sending', next: lead.contact_email ? `Ready to send to ${lead.contact_email}.` : 'Add an email address under Details, then send.' },
    { label: 'Clicked', done: !!clicked, tab: 'sending', action: 'See follow-ups', next: 'Waiting for a click or a reply.' },
    { label: 'Replied', done: lead.outreach_state === 'replied', tab: 'sending', action: 'Record a reply', next: 'When they reply, record it so follow-ups stop.' },
  ]
  const replied = steps[5].done
  const current = replied ? -1 : steps.findIndex((s) => !s.done)
  const reached = replied ? steps.length - 1 : Math.max(0, current - 1)
  const now = current < 0 ? null : steps[current]

  const score = draft?.qa.total
  const failed = !!draft?.qa.hard_gate_failures.length
  const good = (score ?? 0) >= (draft?.qa.approve_score ?? 85) // colour follows the score; failed checks are listed below it
  const facts = run?.research?.evidence.length

  return (
    <section aria-label="Overview" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Cell i={0} className="sm:col-span-2 lg:col-span-3" title="Progress">
        <ol className="relative mt-4 grid gap-4 sm:grid-cols-6 sm:gap-0">
          {/* track behind the dots, filled up to the last finished step */}
          <span aria-hidden className="absolute left-[8.333%] right-[8.333%] top-3 hidden h-0.5 bg-muted sm:block">
            <span className={cn('journey-fill block h-full', stopped ? 'bg-red-500' : 'bg-[var(--brand)]')} style={{ width: `${(reached / (steps.length - 1)) * 100}%` }} /></span>
          {steps.map((s, i) => { const here = i === current, bad = here && (!!stopped || run?.status === 'failed'); return (
            <li key={s.label} aria-current={here ? 'step' : undefined} className="journey-step relative flex items-center gap-3 sm:flex-col sm:gap-2 sm:text-center" style={{ animationDelay: `${i * 70}ms` }}>
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 bg-card text-xs',
                s.done && 'border-[var(--brand)] bg-[var(--brand)] text-white', here && !bad && 'journey-now border-[var(--brand)] text-[var(--brand)]', bad && 'border-red-500 text-red-600')}>
                {s.done ? <Check className="size-3.5" /> : bad ? <X className="size-3.5" /> : <span className={cn('size-2 rounded-full', here ? 'bg-[var(--brand)]' : 'bg-muted-foreground/30')} />}</span>
              <span><span className={cn('block text-sm', s.done || here ? 'font-medium' : 'text-muted-foreground')}>{s.label}</span>
                <span className="block text-xs text-muted-foreground">{s.done ? when(s.at) : here && working ? 'In progress' : ''}</span></span>
            </li>) })}
        </ol>
      </Cell>

      <div className={cn('journey-step flex flex-col rounded-xl p-4 text-white sm:col-span-2 lg:col-span-1', stopped ? 'bg-red-700' : 'bg-[var(--navy)]')} style={{ animationDelay: '80ms' }}>
        <h2 className="text-xs text-white/60">{stopped ? 'Stopped' : replied ? 'They replied' : 'Next step'}</h2>
        <p role="status" className="mt-2 text-[15px] leading-snug">{stopped || (replied ? 'Over to you.' : now?.next)}</p>
        {!stopped && !working && now?.action && run && <Button size="sm" variant="secondary" className="mt-auto w-fit" onClick={() => onOpen(now.tab)}>{now.action}</Button>}
      </div>

      <Cell i={2} title="Email score" onClick={draft ? () => onOpen('email') : undefined}>
        <p className={cn('mt-2 text-3xl font-semibold tabular-nums', score === undefined ? 'text-muted-foreground' : good ? 'text-emerald-700' : 'text-amber-700')}>{score ?? '–'}{score !== undefined && <span className="text-sm text-muted-foreground">/100</span>}</p>
        <div className="mt-2 h-1.5 rounded-full bg-muted"><div className={cn('journey-fill h-full rounded-full', good ? 'bg-emerald-600' : 'bg-amber-500')} style={{ width: `${score ?? 0}%` }} /></div>
        <p className={cn('mt-2 text-xs', failed ? 'font-medium text-red-700' : 'text-muted-foreground')}>{failed ? `${draft!.qa.hard_gate_failures.length} failed checks` : draft ? STATUS_LABEL[draft.status] : 'No email yet'}</p>
      </Cell>

      <Cell i={3} title="Contact" onClick={() => onOpen('contacts')}>
        <p className="mt-2 truncate text-sm font-medium" title={lead.contact_email}>{lead.contact_email || 'No email yet'}</p>
        <p className="truncate text-sm text-muted-foreground">{[lead.contact_name, lead.contact_phone].filter(Boolean).join(', ') || 'No name or phone'}</p>
        <p className="mt-2 text-xs text-muted-foreground">{lead.contact_email ? 'Check this before sending' : 'Add one under Details'}</p>
      </Cell>

      <Cell i={4} title="Company" className="sm:col-span-2" onClick={run?.research ? () => onOpen('research') : undefined}>
        <p className="mt-2 line-clamp-2 text-sm">{lead.summary || 'Research will fill this in.'}</p>
        <p className="mt-2 flex flex-wrap gap-1.5 text-xs">{[lead.industry, lead.geography, facts !== undefined && `${facts} checked facts`].filter(Boolean).map((t) => <span key={String(t)} className="max-w-full truncate rounded-full bg-muted px-2 py-0.5">{t}</span>)}</p>
      </Cell>
    </section>
  )
}

/** One box of the grid. It becomes a button when there is somewhere to go. */
function Cell({ i, title, className, onClick, children }: { i: number; title: string; className?: string; onClick?: () => void; children: React.ReactNode }) {
  const look = cn('journey-step block min-w-0 rounded-xl border bg-card p-4 text-left', onClick && 'transition-shadow hover:shadow-md', className)
  const inner = <><h2 className="text-xs text-muted-foreground">{title}</h2>{children}</>
  return onClick
    ? <button type="button" onClick={onClick} className={look} style={{ animationDelay: `${i * 80}ms` }}>{inner}</button>
    : <div className={look} style={{ animationDelay: `${i * 80}ms` }}>{inner}</div>
}
