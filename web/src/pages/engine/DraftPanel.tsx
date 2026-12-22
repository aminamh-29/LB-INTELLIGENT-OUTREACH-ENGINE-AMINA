import { useState } from 'react'
import { Check, Copy, Download, ExternalLink, Loader2, Pencil, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/Confirm'
import { Checks, Notes, Score } from './Quality'
import { canApprove } from '@/lib/perms'
import { api, type Lead } from '@/lib/api'
import DesignPreview from './DesignPreview'
import { usePoll } from '@/lib/hooks'
import ButtonPicker from '@/components/ButtonPicker'
import { QA_LABEL, STATUS_LABEL, type Draft, type EngineConfig, type Run } from '@/lib/engine'
import { cn } from '@/lib/utils'
import { Chip, Empty } from './Panel'
import Tile from '@/components/Tile'

type Props = { admin: boolean; lead: Lead; onLead: () => void; run: Run | null; draft?: Draft; role: string; onRun: (r: Run) => void; busy: boolean; setBusy: (b: boolean) => void }
const ANGLE: Record<string, string> = { outcome: 'Business outcome', specific: 'Company-specific', curiosity: 'Curiosity' }

export default function DraftPanel({ admin, lead, onLead, run, draft, role, onRun, busy, setBusy }: Props) {
  const confirm = useConfirm()
  const { data: config } = usePoll(() => api<EngineConfig>('/engine/config'), [], () => false, 'config')
  const [edit, setEdit] = useState<{ id: number; subject: string; body: string } | null>(null)
  const [feedback, setFeedback] = useState('')
  const [ownSubject, setOwnSubject] = useState('')
  const editing = !!draft && edit?.id === draft.id
  const rec = run?.recipients?.find((r) => r.role === role)

  const act = async (fn: () => Promise<Run>, done?: string) => {
    setBusy(true)
    try { onRun(await fn()); if (done) toast.success(done); return true } catch (e) { toast.error((e as Error).message); return false } finally { setBusy(false) }
  }
  const save = async () => { if (await act(() => api(`/engine/drafts/${draft!.id}`, { method: 'PATCH', body: { subject: edit!.subject, body: edit!.body } }), 'Saved as a new version and rechecked')) setEdit(null) }
  const useOwnSubject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (await act(() => api(`/engine/drafts/${draft!.id}`, { method: 'PATCH', body: { subject: ownSubject.trim() } }), 'Your subject is saved and rechecked')) setOwnSubject('')
  }
  const regenerate = async (part?: 'subject' | 'body') => { if (await act(() => api(`/engine/runs/${run!.id}/draft`, { body: { role, instruction: feedback, part } }), part === 'subject' ? 'New subject lines ready' : part === 'body' ? 'New body ready' : 'New version ready')) setFeedback('') }
  const approve = async () => {
    const c = draft!.content
    if (await confirm({ title: 'Approve this exact draft?', description: `“${c.subject}” for the ${role}. Any later change needs approval again. Nothing is sent.`, confirmText: 'Approve version ' + draft!.version }))
      await act(() => api(`/engine/drafts/${draft!.id}/decision`, { body: { decision: 'approved' } }), 'Draft approved')
  }
  const force = async () => {
    if (await confirm({
      title: 'Approve despite the checks?', destructive: true, confirmText: 'Approve anyway',
      description: `${draft!.qa.hard_gate_failures.length ? `Failed checks: ${draft!.qa.hard_gate_failures.join('; ')}.` : `The score is ${draft!.qa.total}; ${draft!.qa.approve_score ?? 85} is needed.`} Read the email yourself first. Your name is recorded against this approval, and nothing is sent until you press send.`,
    })) await act(() => api(`/engine/drafts/${draft!.id}/decision`, { body: { decision: 'approved', force: true } }), 'Approved by override')
  }
  const reject = () => act(() => api(`/engine/drafts/${draft!.id}/decision`, { body: { decision: 'rejected' } }), 'Draft rejected')
  const copy = async () => {
    const c = draft!.content
    await navigator.clipboard.writeText(`Subject: ${c.subject}\n\n${c.greeting}\n\n${c.body}\n\n${c.cta_text}: ${c.cta_url}\n\n${c.signature}`)
    toast.success(approved ? 'Copied' : 'Copied. This draft is not approved yet')
  }
  const approved = draft?.status === 'approved' || draft?.status === 'exported'

  if (!draft) return <Tile><Empty>{rec?.blocked ? `No draft: ${rec.blocked}.` : 'Three subject lines and one email will appear here for your review.'}</Empty></Tile>
  const c = draft.content
  return (
    <div className="grid gap-3">
      {draft.qa.hard_gate_failures.length > 0 && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13.5px] text-red-800">
        <p className="flex items-center gap-2 font-semibold"><TriangleAlert className="size-4" />{approved ? 'Approved despite these problems' : 'These checks failed. Check them before you approve'}</p>
        <ul className="mt-1 list-disc pl-5">{draft.qa.hard_gate_failures.map((f, i) => <li key={i}>{f}</li>)}</ul></div>}
      {!!draft.qa.warnings?.length && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13.5px] text-amber-900">
        <p className="flex items-center gap-2 font-semibold"><TriangleAlert className="size-4" />Warnings to check. These do not block approval</p>
        <ul className="mt-1 list-disc pl-5">{draft.qa.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <div className="grid gap-3">
          <Tile title="Subject line" aside={<div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">Version {draft.version}</span><Chip tone={approved ? 'green' : draft.status === 'ready_for_review' ? 'blue' : draft.status === 'rejected' ? 'red' : 'amber'}>{STATUS_LABEL[draft.status]}</Chip><Button size="sm" variant="ghost" disabled={busy} onClick={() => regenerate('subject')}><RefreshCw />New subjects</Button></div>}>
            <div className="grid gap-1.5" role="radiogroup">{c.subject_options.map((s) => (
              <button key={s.id} role="radio" aria-checked={c.subject === s.text} disabled={busy || c.subject === s.text}
                onClick={() => act(() => api(`/engine/drafts/${draft.id}`, { method: 'PATCH', body: { subject: s.text } }), 'Subject changed')}
                className={cn('flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left', c.subject === s.text ? 'border-emerald-300 bg-emerald-50' : 'hover:bg-muted')}>
                <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border', c.subject === s.text && 'border-emerald-600 bg-emerald-600 text-white')}>{c.subject === s.text && <Check className="size-3" />}</span>
                <span className="min-w-0 flex-1 text-sm">{s.text}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{ANGLE[s.angle] || s.angle}{s.id === c.recommended_subject_id && ', recommended'}</span>
              </button>))}
              {!c.subject_options.some((o) => o.text === c.subject) && <div role="radio" aria-checked className="flex items-center gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2">
                <span className="grid size-4 shrink-0 place-items-center rounded-full border border-emerald-600 bg-emerald-600 text-white"><Check className="size-3" /></span>
                <span className="min-w-0 flex-1 text-sm">{c.subject}</span>
                <span className="shrink-0 text-xs text-muted-foreground">Your subject</span>
              </div>}
            </div>
            <form onSubmit={useOwnSubject} className="mt-3 flex gap-2">
              <Input aria-label="Write your own subject" placeholder="Or write your own subject" maxLength={70} value={ownSubject} onChange={(e) => setOwnSubject(e.target.value)} />
              <Button type="submit" variant="outline" disabled={busy || editing || !ownSubject.trim()}>Use this</Button>
            </form>
          </Tile>

          {config && <ButtonPicker campaign={config.kb.campaign} text={c.cta_text} url={c.cta_url} disabled={busy}
            onPick={(b) => act(() => api(`/engine/drafts/${draft.id}`, { method: 'PATCH', body: { cta_text: b.text, cta_url: b.url } }), 'Button changed and draft rechecked')} />}

          <Tile title="Email" aside={<div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{c.word_count} words</span><Button size="sm" variant="ghost" disabled={busy || editing} onClick={() => regenerate('body')}><RefreshCw />New body</Button></div>}>
            {editing ? <div className="grid gap-2">
              <Input aria-label="Subject" value={edit!.subject} onChange={(e) => setEdit({ ...edit!, subject: e.target.value })} />
              <Textarea aria-label="Email body" rows={12} value={edit!.body} onChange={(e) => setEdit({ ...edit!, body: e.target.value })} />
              <div className="flex gap-2"><Button size="sm" onClick={save} disabled={busy}>{busy && <Loader2 className="animate-spin" />}Save and recheck</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div>
            </div> : <div className="max-w-[62ch] text-[15px] leading-relaxed">
              <p>{c.greeting}</p><p className="my-3 whitespace-pre-line">{c.body}</p>
              <a className={buttonVariants({ className: 'h-9 px-4' })} href={c.cta_url} target="_blank" rel="noreferrer">{c.cta_text}<ExternalLink /></a>
              <p className="mt-3 whitespace-pre-line">{c.signature}</p></div>}
          </Tile>
          {draft.qa.claims && <Tile title="What this email says about them">
            {draft.qa.claims.length === 0 ? <p className="text-sm text-muted-foreground">It makes no statement about the company.</p> : <ul className="grid gap-3">{draft.qa.claims.map((x, i) => {
              const quote = run?.research?.evidence.find((e) => e.id === x.evidence_id)
              return (<li key={i} className="grid gap-1 text-sm">
                <p className="flex items-start gap-2"><Chip tone={x.verdict === 'stated_on_site' ? 'green' : x.verdict === 'hedged_possibility' ? 'amber' : 'red'}>{x.verdict === 'stated_on_site' ? 'On their site' : x.verdict === 'hedged_possibility' ? 'Possibility' : 'Not supported'}</Chip><span>{x.text}</span></p>
                {quote && <p className="border-l-2 pl-2.5 text-xs text-muted-foreground">“{quote.excerpt}” <a className="text-primary hover:underline" href={quote.url} target="_blank" rel="noreferrer">{quote.id}</a></p>}
              </li>) })}</ul>}
          </Tile>}
          <div className="grid gap-3 xl:grid-cols-2"><Score qa={draft.qa} max={QA_LABEL} /><Checks qa={draft.qa} /></div>
          <Notes draft={draft} />
        </div>

        <div className="min-w-0 lg:sticky lg:top-4">        <DesignPreview lead={lead} draft={draft} onChanged={onLead} /></div>
      </div>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-3 shadow-lg">
        {canApprove() ? <Button className="h-9 px-4" onClick={draft.status === 'ready_for_review' ? approve : force} disabled={busy || approved || (draft.status !== 'ready_for_review' && !admin)}><Check />{approved ? 'Approved' : 'Approve'}</Button>
          : <span className="text-sm text-muted-foreground">{approved ? 'Approved' : 'A reviewer approves this'}</span>}
        <Button variant="outline" className="h-9" onClick={() => setEdit({ id: draft.id, subject: c.subject, body: c.body })} disabled={busy || editing}><Pencil />Edit</Button>
        <Input className="h-9 min-w-40 flex-1" placeholder="Tell the AI what to change (optional)" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        <Button variant="outline" className="h-9" onClick={() => regenerate()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}Regenerate</Button>
        <Button variant="ghost" className="h-9" onClick={copy}><Copy />Copy</Button>
        {canApprove() && <Button variant="ghost" className="h-9" onClick={reject} disabled={busy || draft.status === 'rejected'}><X />Reject</Button>}
        {approved && ['txt', 'eml', 'json'].map((f) => <a key={f} className={buttonVariants({ variant: 'outline', className: 'h-9' })} href={`/api/engine/drafts/${draft.id}/export.${f}`}><Download />.{f}</a>)}
      </div>
    </div>
  )
}
