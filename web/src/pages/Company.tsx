import { useEffect, useState } from 'react'
import CompanyIcon from '@/components/CompanyIcon'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import Loading from '@/components/Loading'
import Sheet from '@/components/ui/sheet'
import ErrorState from '@/components/ErrorState'
import { api, type Lead } from '@/lib/api'
import { navigate } from '@/lib/router'
import { money, WORKING, type EngineConfig, type Run } from '@/lib/engine'
import { cn } from '@/lib/utils'
import SetupPanel, { blankForm, type Form } from './engine/SetupPanel'
import { Analysis, Intelligence } from './engine/Insights'
import DraftPanel from './engine/DraftPanel'
import OutreachTab from './OutreachTab'
import CrmTab from './CrmTab'
import Details from './Details'
import { canWork } from '@/lib/perms'
import Journey from './Journey'
import MissingContact from './MissingContact'
import CompanyHistory from './CompanyHistory'
import Lighthouse from './Lighthouse'

type Tab = 'research' | 'email' | 'sending' | 'contacts' | 'history' | 'lighthouse'

export default function Company({ id, admin }: { id: number; admin: boolean }) {
  const [lead, setLead] = useState<Lead | null>(null), [run, setRun] = useState<Run | null>(null), [config, setConfig] = useState<EngineConfig | null>(null)
  const [form, setForm] = useState<Form | null>(null), [again, setAgain] = useState(false)
  const [tab, setTab] = useState<Tab | null>(null), [role, setRole] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const working = !!run && WORKING.includes(run.status)

  const load = async () => {
    const [l, r] = await Promise.all([api<Lead>(`/leads/${id}`), api<Run | null>(`/engine/companies/${id}/run`)])
    setLead(l); setRun(r)
    return [l, r] as const
  }
  useEffect(() => {
    Promise.all([load(), api<EngineConfig>('/engine/config')]).then(([[l, r], c]) => {
      setConfig(c)
      setForm({ ...blankForm(c), ...r?.input, company_url: r?.url || l.website, company_name: l.company || '' })
    }).catch((e) => setError(e.message))
  }, [id])
  useEffect(() => {
    if (!working) return
    const t = setTimeout(() => load().catch(() => setRun((r) => r && { ...r })), 2500)
    return () => clearTimeout(t)
  }, [run, working])

  if (error) return <ErrorState message={error} />
  if (!lead || !config || !form) return <Loading shape="company" />

  const roles = run?.recipients?.map((r) => r.role) ?? []
  const current = roles.includes(role) ? role : roles[0] || ''
  const draft = run?.drafts.filter((d) => d.role === current).sort((a, b) => b.version - a.version)[0]
  const approved = draft?.status === 'approved' || draft?.status === 'exported'
  const view: Tab = tab ?? (draft ? (lead.outreach_state && lead.outreach_state !== 'none' && !working ? 'sending' : 'email') : 'research')

  const research = async (body: Partial<Form>) => {
    setBusy(true)
    try { await api('/engine/companies', { body: { ...body, company_url: lead.website, company: lead.company } }); setAgain(false); setTab('research'); await load() }
    catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const cancel = async () => {
    try { setRun(await api<Run>(`/engine/runs/${run!.id}/cancel`, { method: 'POST' })); toast.success('Research cancelled') } catch (e) { toast.error((e as Error).message) }
  }
  const writeAbout = async (opportunity_id: string) => {
    setBusy(true)
    try { setRun(await api<Run>(`/engine/runs/${run!.id}/draft`, { body: { role: current, opportunity_id } })); setTab('email'); toast.success('Email rewritten for that opportunity') }
    catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const onRun = (r: Run) => { setRun(r); api<Lead>(`/leads/${id}`).then(setLead) }
  const tabs: [Tab, string][] = [['research', 'Research'], ['email', 'Email'], ['sending', 'Sending'], ['contacts', 'Details'], ['history', 'History'], ['lighthouse', 'Lighthouse']]
  const roleSwitch = roles.length > 1 && <div role="group" aria-label="Recipient" className="flex flex-wrap gap-1.5">{roles.map((r) => (
    <button key={r} aria-pressed={r === current} onClick={() => setRole(r)} className={cn('rounded-md border bg-card px-3 py-1.5 text-sm', r === current && 'border-primary bg-accent font-medium text-primary')}>{r}</button>))}</div>

  return (
    <div className="grid gap-4">
      <div>
        <button className="mb-2 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" onClick={() => navigate('/')}><ArrowLeft className="size-4" />Companies</button>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><CompanyIcon key={lead.id} id={lead.id} name={lead.company || lead.domain} className="size-11 rounded-lg" /><div className="min-w-0"><h1 className="truncate text-2xl font-semibold">{lead.company || lead.domain}</h1>
            <p className="text-sm text-muted-foreground"><a className="hover:underline" href={lead.website} target="_blank" rel="noreferrer">{lead.domain}</a>{lead.contact_email && ` · ${lead.contact_email}`}{!!run?.cost?.calls && <> · <a className="hover:underline" href="#/usage">AI cost {money(run.cost.cost)}</a></>}</p></div></div>
          {canWork() && run && !working && <Button variant="outline" onClick={() => setAgain(true)}>Research again</Button>}
          {canWork() && working && <Button variant="outline" onClick={cancel}>Cancel research</Button>}
        </header>
      </div>

      {run && !working && !lead.contact_email && <MissingContact lead={lead} onSaved={() => load()} />}
      <Journey lead={lead} run={run} draft={draft} onOpen={setTab} />

      <Sheet wide open={again} onClose={() => setAgain(false)} title="Research again" description="Change anything you like, then run it. Approved drafts are withdrawn.">
        <SetupPanel config={config} form={form} onChange={setForm} onSubmit={() => research(form)} submitting={busy} /></Sheet>
      {run?.status === 'cancelled' && <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card px-4 py-2.5 text-sm">This research was cancelled.{canWork() && <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => research(run.input)}>Run it again</Button>}</div>}
      {run?.status === 'failed' && <div className="flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">Research failed: {run.error}{canWork() && <Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => research(run.input)}>Try again</Button>}</div>}

      <div role="tablist" className="flex gap-6 overflow-x-auto border-b">{tabs.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={view === k} onClick={() => setTab(k)} className={cn('-mb-px shrink-0 border-b-2 border-transparent pb-2.5 text-[15px] text-muted-foreground hover:text-foreground', view === k && 'border-primary font-semibold text-foreground')}>{label}</button>))}</div>

      <div key={view} className="page-in grid gap-4">
      {!run && (view === 'research' || view === 'email') && <div className="rounded-lg border bg-card px-6 py-12 text-center">
        <p className="font-medium">Not researched yet</p><p className="mt-1 text-sm text-muted-foreground">Read the website and draft an email, using your saved campaign settings.</p>
        {canWork() && <Button className="mt-4" disabled={busy} onClick={() => research({})}>{busy && <Loader2 className="animate-spin" />}Research this company</Button>}</div>}

      {run && view === 'research' && <>{roleSwitch}<Analysis part="summary" run={run} role={current} activeOpportunity={draft?.opportunity_id} onUse={writeAbout} busy={busy || working} /><Intelligence run={run} /><Analysis part="scores" run={run} role={current} activeOpportunity={draft?.opportunity_id} onUse={writeAbout} busy={busy || working} /></>}
      {run && view === 'email' && <>{roleSwitch}
        {approved && <div className="flex flex-wrap items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">Approved and waiting to be sent.<Button size="sm" className="ml-auto" onClick={() => setTab('sending')}>Go to sending</Button></div>}
        <DraftPanel admin={admin} lead={lead} onLead={() => api<Lead>(`/leads/${id}`).then(setLead)} run={run} draft={draft} role={current} onRun={onRun} busy={busy || working} setBusy={setBusy} /></>}
      {view === 'sending' && <OutreachTab lead={lead} onLead={() => load()} />}
      {view === 'lighthouse' && <Lighthouse leadId={lead.id} website={lead.website} />}
      {view === 'history' && <CompanyHistory leadId={lead.id} />}
      {view === 'contacts' && <><Details lead={lead} onSaved={() => load()} /><CrmTab key={`${lead.contact_email}|${lead.contact_phone}`} lead={lead} onChange={() => load()} /></>}
      </div>
    </div>
  )
}
