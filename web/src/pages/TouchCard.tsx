import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, Link2, Loader2, Mail, MessageCircle, Phone, Send, RefreshCw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, type Touch } from '@/lib/api'
import { useConfirm } from '@/components/Confirm'
import EmailEditor from '@/components/EmailEditor'
import { canApprove, canWork } from '@/lib/perms'
import AddContact from '@/components/AddContact'

const ICON = { email: Mail, whatsapp: MessageCircle, linkedin: Link2, call: Phone }
const CASE: Record<string, string> = { initial: 'First email', ignored: 'No response: same idea, new subject', opened: 'Opened: new angle or proof', clicked: 'Clicked: invite to chat' }
const OUTCOMES = [['opened', 'Opened'], ['clicked', 'Clicked'], ['replied', 'Replied'], ['unsubscribed', 'Unsubscribed'], ['bounced', 'Bounced']] as const
const OUTCOME_STYLE: Record<string, string> = { none: '', opened: 'bg-sky-100 text-sky-800', clicked: 'bg-violet-100 text-violet-800', replied: 'bg-emerald-100 text-emerald-800', unsubscribed: 'bg-red-100 text-red-800', bounced: 'bg-red-100 text-red-800' }

export default function TouchCard({ t, smtp, onChange, showLead, shortcuts }: { t: Touch; smtp: boolean; onChange: () => void; showLead?: boolean; shortcuts?: boolean }) {
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null), [instr, setInstr] = useState(''), [busy, setBusy] = useState('')
  const confirm = useConfirm()
  const subject = draft?.subject ?? t.subject ?? '', body = draft?.body ?? t.body   // the saved message is shown unless you typed something
  const Icon = ICON[t.channel]
  const dirty = draft !== null && (draft.subject !== (t.subject ?? '') || draft.body !== t.body)
  const phone = (t.contact_phone || '').replace(/\D/g, '')
  const act = async (name: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(name)
    try { await fn(); if (ok) toast.success(ok); onChange() } catch (e) { toast.error((e as Error).message) } finally { setBusy('') }
  }
  const save = () => api(`/touches/${t.id}`, { method: 'PATCH', body: { subject, body } })
  const review = (decision: string) => act(decision, async () => { if (dirty) { await save(); setDraft(null) } await api(`/touches/${t.id}/review`, { body: { decision } }) }, decision === 'approved' ? 'Approved' : 'Rejected')
  useEffect(() => {
    if (!shortcuts || t.status !== 'pending_approval' || !canApprove()) return
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey || busy) return
      if (e.key === 'a') { e.preventDefault(); review('approved') }
      if (e.key === 'r') { e.preventDefault(); review('rejected') }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  })
  const copy = () => navigator.clipboard.writeText(t.channel === 'email' ? `Subject: ${subject}\n\n${body}` : body).then(() => toast.success('Copied'))
  const needsEmail = t.channel === 'email' && !t.contact_email
  const sendSmtp = async () => {
    if (!(await confirm({
      title: 'Send this email now?', confirmText: 'Send email',
      description: 'It goes out from your company address immediately and cannot be recalled.',
      details: [['To', `${t.contact_name ? t.contact_name + ' ' : ''}<${t.contact_email || 'no email saved'}>`], ['Subject', subject]],
    }))) return
    act('send', () => api(`/touches/${t.id}/send`, { body: { method: 'smtp' } }), 'Email sent')
  }
  const markSent = async () => {
    if (!(await confirm({ title: 'Mark as sent?', description: `Only do this after you actually sent the ${t.channel === 'call' ? 'call' : 'message'}. The next follow-up timer starts from now.`, confirmText: 'Yes, it was sent' }))) return
    act('sent', () => api(`/touches/${t.id}/send`, { body: { method: 'manual' } }), 'Marked as sent')
  }
  const logOutcome = async (v: string, label: string) => {
    const stops: Record<string, string> = {
      replied: 'Outreach stops and a human takes over. Pending follow-ups for this lead are cancelled.',
      unsubscribed: 'This address is never emailed again and all pending follow-ups are cancelled.',
      bounced: 'This address is blocked from further email and all pending follow-ups are cancelled.',
    }
    if (stops[v] && !(await confirm({ title: `Log "${label}"?`, description: stops[v], confirmText: `Log ${label.toLowerCase()}`, destructive: v !== 'replied' }))) return
    act(v, () => api(`/touches/${t.id}/outcome`, { body: { outcome: v } }), `Logged: ${label}`)
  }
  const refine = async () => {
    if (dirty && !(await confirm({ title: 'Replace your edits?', description: 'You have unsaved edits to this message. Refining redrafts it and discards them.', confirmText: 'Redraft', destructive: true }))) return
    act('regen', () => api(`/touches/${t.id}/regenerate`, { body: { instruction: instr } }), 'Redrafted').then(() => { setInstr(''); setDraft(null) })
  }
  const locked = t.step === 1 && !!(t as Touch & { cta_url?: string }).cta_url // the checked research email
  const editable = !locked && (t.status === 'pending_approval' || t.status === 'approved')

  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Icon className="size-4" />
        <b>Attempt {t.step}</b><span className="capitalize text-muted-foreground">via {t.channel}</span>
        <Badge variant="outline">{CASE[t.case_type] ?? t.case_type}</Badge>
        {t.status === 'pending_approval' && <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Needs approval</Badge>}
        {t.status === 'approved' && <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Approved, ready to send</Badge>}
        {t.status === 'sent' && <Badge variant="secondary">Sent {t.sent_at ? new Date(t.sent_at).toLocaleDateString() : ''}{t.sent_via === 'smtp' ? ' from company address' : ''}</Badge>}
        {(t.status === 'rejected' || t.status === 'cancelled') && <Badge variant="destructive" className="capitalize">{t.status}</Badge>}
        {t.outcome !== 'none' && <span className={`rounded px-1.5 py-0.5 text-xs capitalize ${OUTCOME_STYLE[t.outcome]}`}>{t.outcome}</span>}
        {t.clicks > 0 && <span className="text-xs text-muted-foreground">{t.clicks} click{t.clicks > 1 ? 's' : ''}</span>}
        {showLead && <a href={`#/company/${t.lead_id}`} className="ml-auto font-medium hover:underline">{t.company || t.domain}</a>}
      </div>
      {canWork() && needsEmail && (t.status === 'approved' || t.status === 'pending_approval') && (
        <div className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">There is no email address for this company, so this cannot be sent yet. Please find it and add it here.</p>
          <div className="max-w-sm"><AddContact leadId={t.lead_id} type="email" onSaved={onChange} /></div>
        </div>)}
      {t.note && <p className="rounded bg-muted p-2 text-xs text-muted-foreground">{t.note}</p>}

      {editable ? (
        <EmailEditor leadId={t.lead_id} channel={t.channel} subject={subject} body={body} saved={{ subject: t.subject ?? '', body: t.body }}
          onChange={(s, b) => setDraft({ subject: s, body: b })}
          onSave={async (s, b) => { await api(`/touches/${t.id}`, { method: 'PATCH', body: { subject: s, body: b } }); onChange(); setDraft((cur) => (cur && cur.subject === s && cur.body === b ? null : cur)) }} />
      ) : (
        t.channel === 'email' ? <EmailEditor channel="email" readOnly subject={t.subject ?? ''} body={t.body} saved={{ subject: t.subject ?? '', body: t.body }} onChange={() => {}} onSave={async () => {}} /> :
        <div className="whitespace-pre-wrap rounded bg-muted/50 p-3 text-sm">{t.subject && <div className="mb-1 font-medium">{t.subject}</div>}{t.body}</div>
      )}

      {locked && t.status !== 'sent' && <p className="text-xs text-muted-foreground">To change this email, use the <a className="text-primary hover:underline" href={`#/company/${t.lead_id}`}>Email tab</a>, where it is checked again.</p>}

      {t.status === 'pending_approval' && (
        <div className="grid gap-2">
          {!canApprove() && <p className="text-sm text-muted-foreground">Waiting for a reviewer to approve it.</p>}
          {canApprove() && <div className="flex flex-wrap gap-2">
            <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={!!busy} onClick={() => review('approved')}>{busy === 'approved' ? <Loader2 className="animate-spin" /> : <Check />}Approve</Button>
            <Button variant="destructive" disabled={!!busy} onClick={() => review('rejected')}><X />Reject</Button>
          </div>}
          {!locked && <div className="flex gap-2"><Input placeholder="Refine: shorter, mention their products, friendlier..." value={instr} onChange={(e) => setInstr(e.target.value)} />
            <Button variant="outline" disabled={!!busy} onClick={refine}>{busy === 'regen' ? <Loader2 className="animate-spin" /> : <RefreshCw />}Refine</Button></div>}
        </div>
      )}

      {t.status === 'approved' && (
        <div className="flex flex-wrap items-center gap-2">
          {canWork() && <>
          {t.channel === 'email' && smtp && <>
            <Button disabled={needsEmail || !!busy} onClick={sendSmtp}>{busy === 'send' ? <Loader2 className="animate-spin" /> : <Send />}Send from company address</Button></>}
          {t.channel === 'email' && !smtp && t.contact_email && <a className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-muted" href={`mailto:${t.contact_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}><Mail className="size-4" />Open in mail app</a>}
          {t.channel === 'whatsapp' && (phone ? <a className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-muted" target="_blank" rel="noreferrer noopener" href={`https://wa.me/${phone}?text=${encodeURIComponent(body)}`}><ExternalLink className="size-4" />Open WhatsApp</a> : <span className="text-xs text-amber-600">No phone number saved for this lead</span>)}
          {t.channel !== 'email' && <Button variant="outline" onClick={copy}><Copy />Copy message</Button>}
          {t.channel === 'email' && !smtp && <Button variant="outline" onClick={copy}><Copy />Copy</Button>}
          <Button variant="outline" disabled={!!busy} onClick={markSent}><Check />Mark as sent</Button>
          </>}
          {canApprove() && <Button variant="ghost" disabled={!!busy} onClick={() => review('rejected')}>Reject</Button>}
        </div>
      )}

      {canWork() && t.status === 'sent' && (
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Log what happened:</span>
          {OUTCOMES.map(([v, label]) => <Button key={v} size="sm" variant={t.outcome === v ? 'default' : 'outline'} disabled={!!busy} onClick={() => logOutcome(v, label)}>{label}</Button>)}
        </div>
      )}
    </div>
  )
}
