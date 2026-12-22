import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Award, Briefcase, Building2, CircleAlert, CircleCheck, Cpu, Gauge, Loader2, Mail, Plus, Repeat, Search, SquareTerminal, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/Confirm'
import EmailPreview from '@/components/EmailPreview'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import { Pick } from '@/components/Pick'
import { api, type Channel, type Providers, type Settings } from '@/lib/api'
import { stash } from '@/lib/hooks'
import { buttonsOf, record, type Capability, type CaseStudy, type EngineConfig, type Kb } from '@/lib/engine'
import { cn } from '@/lib/utils'
import { Field, Item, Row, Section } from './settings/parts'
import Designs from './settings/Designs'
import ServiceModal from './settings/ServiceModal'
import Buttons from './settings/Buttons'
import LogoRow from './settings/LogoRow'
import Personas from './settings/Personas'
import Limits from './settings/Limits'
import Prompts from './settings/Prompts'

type Data = { kb: Kb; s: Settings }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const CHANNELS = [{ value: 'email', label: 'Email' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'linkedin', label: 'LinkedIn' }, { value: 'call', label: 'Call script' }]

/** Returns what is wrong before saving, because the server would silently drop incomplete entries. */
function problem(kb: Kb) {
  if (buttonsOf(kb.campaign).some((b) => !b.text.trim() || !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(b.url))) return 'Every button needs text and a link that starts with https://'
  if (kb.personas.some((p) => !p.name.trim())) return 'Every decision-maker needs a name.'
  if (new Set(kb.personas.map((p) => p.name.trim())).size !== kb.personas.length) return 'Two decision-makers have the same name.'
  if (kb.capabilities.some((c) => !c.name.trim() || !c.id.trim())) return 'Every service needs a name and a code.'
  if (kb.caseStudies.some((c) => !c.claim.trim())) return 'Every case study needs a claim. Fill it in or remove it.'
  for (const list of [kb.capabilities, kb.caseStudies]) {
    const ids = list.map((c) => c.id.trim().toUpperCase())
    if (new Set(ids).size !== ids.length) return 'Two entries have the same code.'
  }
}

export default function SettingsPage({ section }: { section: string }) {
  const confirm = useConfirm()
  const [saved, setSaved] = useState<Data | null>(null), [draft, setDraftState] = useState<Data | null>(null)
  const [prov, setProv] = useState<Providers | null>(null), [saving, setSaving] = useState(false), [error, setError] = useState('')
  const [search, setSearch] = useState(''), [added, setAdded] = useState(''), [editing, setEditing] = useState<Capability | null>(null)

  const load = () => {
    setError('')
    Promise.all([api<EngineConfig>('/engine/config'), api<{ settings: Settings; providers: Providers }>('/settings')]).then(([c, r]) => {
      const fresh = { kb: c.kb, s: r.settings }
      setSaved(fresh); setProv(r.providers); setDraftState((stash.get('settings') as Data) ?? fresh)
    }).catch((e) => setError(e.message))
  }
  useEffect(load, [])
  const dirty = !!saved && !!draft && !same(saved, draft)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [dirty])

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!saved || !draft || !prov) return <Loading shape="form" />
  const { kb, s } = draft

  // unsaved edits survive a visit to another page
  const setDraft = (next: Data, base: Data = saved) => { if (same(next, base)) stash.delete('settings'); else stash.set('settings', next); setDraftState(next) }
  const setKb = (patch: Partial<Kb>) => setDraft({ ...draft, kb: { ...kb, ...patch } })
  const setS = (patch: Partial<Settings>) => setDraft({ ...draft, s: { ...s, ...patch } })
  const campaign = (patch: Partial<Kb['campaign']>) => setKb({ campaign: { ...kb.campaign, ...patch } })
  const study = (i: number, patch: Partial<CaseStudy>) => setKb({ caseStudies: kb.caseStudies.map((c, j) => (j === i ? { ...c, ...patch } : c)) })

  const save = async () => {
    const wrong = problem(kb)
    if (wrong) return toast.error(wrong)
    setSaving(true)
    try {
      const next = { ...draft }, done = { ...saved }
      if (!same(kb, saved.kb)) { next.kb = done.kb = (await api<EngineConfig>('/engine/config', { method: 'PUT', body: kb })).kb; setSaved({ ...done }) }
      if (!same(s, saved.s)) { next.s = done.s = (await api<{ settings: Settings }>('/settings', { method: 'PUT', body: s })).settings; setSaved({ ...done }) }
      setDraft(next, done); toast.success('Settings saved')
    } catch (e) { toast.error((e as Error).message) } finally { setSaving(false) }
  }
  // service changes save at once, without saving the other edits on the page
  const commit = async (change: (list: Capability[]) => Capability[], done: string) => {
    try {
      const r = await api<EngineConfig>('/engine/config', { method: 'PUT', body: { ...saved.kb, capabilities: change(saved.kb.capabilities) } })
      const base = { ...saved, kb: r.kb }
      setSaved(base); setDraft({ ...draft, kb: { ...kb, capabilities: r.kb.capabilities, version: r.kb.version } }, base)
      toast.success(done)
      return true
    } catch (e) { toast.error((e as Error).message); return false }
  }
  const approve = (ids: string[], on: boolean) => commit((list) => list.map((c) => (ids.includes(c.id) ? { ...c, status: on ? 'active' as const : 'proposed' as const } : c)),
    on ? (ids.length > 1 ? 'All services approved' : 'Service approved') : 'Service switched off')
  const saveService = async (c: Capability) => {
    const isNew = !saved.kb.capabilities.some((x) => x.id === c.id)
    if (await commit((list) => (isNew ? [...list, c] : list.map((x) => (x.id === c.id ? c : x))), isNew ? 'Service added' : 'Service saved')) setEditing(null)
  }
  const removeService = async (c: Capability) => {
    if (!(await confirm({ title: `Remove ${c.name}?`, description: 'New emails can no longer offer it.', confirmText: 'Remove service', destructive: true }))) return
    if (await commit((list) => list.filter((x) => x.id !== c.id), 'Service removed')) setEditing(null)
  }
  const approveAll = async () => {
    if (await confirm({ title: 'Approve all services?', description: 'Emails may then offer any of them as something you deliver.', confirmText: 'Approve all' }))
      approve(kb.capabilities.map((c) => c.id), true)
  }
  const code = (prefix: string, list: { id: string }[]) => { let n = list.length + 1; while (list.some((c) => c.id === prefix + n)) n++; return prefix + n }

  const design = s.emailBrand?.design ?? 'classic', color = s.emailBrand?.color ?? '#1A56DB'
  const sample = `Hello,\n\nThe researched message about the company goes here.\n\n[${kb.campaign.cta_text || 'Button text'}](${kb.campaign.cta_url || 'https://example.com'})\n\n${kb.campaign.signature}`
  const active = kb.capabilities.filter((c) => c.status === 'active').length
  const sections = [
    { id: 'company', icon: Building2, group: 'Your business', label: 'Company', note: kb.brand },
    { id: 'services', icon: Briefcase, group: 'Your business', label: 'Services', note: `${active} of ${kb.capabilities.length} approved`, warn: !active },
    { id: 'proof', icon: Award, group: 'Your business', label: 'Case studies', note: kb.caseStudies.length ? `${kb.caseStudies.length} added` : 'None yet' },
    { id: 'personas', icon: Users, group: 'Your business', label: 'Decision-makers', note: `${kb.personas.length} roles` },
    { id: 'email', icon: Mail, group: 'Outreach', label: 'Email', note: kb.campaign.cta_url ? `${design[0].toUpperCase()}${design.slice(1)} design` : 'Button not set', warn: !kb.campaign.cta_url || !kb.campaign.cta_text },
    { id: 'followups', icon: Repeat, group: 'Outreach', label: 'Follow-ups', note: `${s.sequence.length} steps` },
    { id: 'limits', icon: Gauge, group: 'AI', label: 'Score limits', note: `Approve at ${kb.thresholds.approve_score}` },
    { id: 'prompts', icon: SquareTerminal, group: 'AI', label: 'Prompts', note: 'Versions' },
    { id: 'connections', icon: Cpu, group: 'AI', label: 'AI and crawler', note: prov.ai.find((p) => p.id === s.ai)?.label ?? s.ai, warn: !prov.ai.find((p) => p.id === s.ai)?.ready },
  ]
  const current = sections.find((x) => x.id === section)?.id ?? 'company'
  const q = search.trim().toLowerCase()

  const provider = (value: string, list: Providers['crawlers'], onChange: (v: string) => void) => (
    <div className="grid gap-1.5">
      <Pick className="w-full max-w-xs" value={value} onChange={onChange} options={list.map((p) => ({ value: p.id, label: p.ready ? p.label : `${p.label} (no API key)` }))} />
      {list.find((p) => p.id === value)?.ready ? <p className="flex items-center gap-1 text-xs text-emerald-700"><CircleCheck className="size-3" />Ready</p>
        : <p className="flex items-center gap-1 text-xs text-amber-700"><CircleAlert className="size-3" />Add the key to the server .env file and restart</p>}
    </div>)

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Settings sections" className="flex gap-0.5 overflow-x-auto lg:sticky lg:top-6 lg:grid">
          {sections.map((x, i) => (
            <a key={x.id} href={`#/settings/${x.id}`} aria-current={current === x.id ? 'page' : undefined}
              className={cn('flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:text-foreground', current === x.id && 'bg-card font-medium text-foreground shadow-xs', i > 0 && x.group !== sections[i - 1].group && 'lg:mt-4')}>
              <x.icon className="size-4 shrink-0" />{x.label}
              {x.warn && <span role="img" aria-label="Needs attention" title={x.note} className="ml-auto size-1.5 rounded-full bg-amber-500" />}
            </a>))}
        </nav>

        <div key={current} className="page-in grid min-w-0 gap-5">
          {current === 'company' && <Section title="Company" hint="Who the emails are from and what you do. The AI writes from this.">
            <LogoRow />
            <Row label="Brand name" htmlFor="brand"><Input id="brand" className="max-w-xs" value={kb.brand} onChange={(e) => setKb({ brand: e.target.value })} /></Row>
            <Row label="What the company does" htmlFor="pos"><Textarea id="pos" rows={4} value={kb.positioning} onChange={(e) => setKb({ positioning: e.target.value })} /></Row>
            <Row label="WhatsApp number" htmlFor="wa" help="With country code. Offered only after someone shows interest."><Input id="wa" className="max-w-xs" inputMode="tel" placeholder="919876543210" value={s.company.whatsapp} onChange={(e) => setS({ company: { ...s.company, whatsapp: e.target.value } })} /></Row>
          </Section>}

          {current === 'services' && <Section title="Services you offer" hint="An email can only offer a service that is switched on. Switches apply straight away."
            action={<div className="flex gap-2">{active < kb.capabilities.length && <Button variant="outline" onClick={approveAll}>Approve all</Button>}
              <Button onClick={() => { setSearch(''); setEditing({ id: code('S', kb.capabilities), name: '', description: '', outcome: '', status: 'proposed' }) }}><Plus />Add service</Button></div>}>
            {kb.capabilities.length > 6 && <div className="relative px-4 py-2 sm:px-5"><Search className="absolute left-7 top-4 size-4 text-muted-foreground sm:left-8" /><Input aria-label="Search services" className="max-w-xs pl-8" placeholder="Search services" value={search} onChange={(e) => setSearch(e.target.value)} /></div>}
            {kb.capabilities.filter((c) => !q || `${c.name} ${c.description} ${c.outcome} ${c.best_for ?? ''}`.toLowerCase().includes(q)).map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Switch checked={c.status === 'active'} onCheckedChange={(v) => approve([c.id], v)} aria-label={`Approve ${c.name}`} />
                <button type="button" onClick={() => setEditing(c)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="min-w-0 flex-1"><span className={cn('block truncate text-sm font-medium', c.status !== 'active' && 'text-muted-foreground')}>{c.name}</span><span className="block truncate text-xs text-muted-foreground">{[c.description, c.outcome].filter(Boolean).join(' · ')}</span></span>
                  {![c.includes, c.best_for, c.signals].some(Boolean) && <span className="hidden shrink-0 text-xs text-amber-700 sm:block">Needs detail</span>}
                  <span className="shrink-0 text-sm text-primary">Edit</span>
                </button>
              </div>))}
          </Section>}
          {editing && <ServiceModal studies={kb.caseStudies} service={editing} isNew={!saved.kb.capabilities.some((x) => x.id === editing.id)} onClose={() => setEditing(null)} onSave={saveService} onRemove={() => removeService(editing)} />}

          {current === 'proof' && <Section title="Case studies" hint="Only claims a client has allowed you to share, worded exactly. Without any, emails make no claims about past work."
            action={<Button onClick={() => { const id = code('P', kb.caseStudies); setAdded(id); setKb({ caseStudies: [...kb.caseStudies, { id, claim: '', context: '', status: 'proposed' }] }) }}><Plus />Add case study</Button>}>
            {kb.caseStudies.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted-foreground">No case studies yet. Add one to let emails point to work you have done.</p>}
            {kb.caseStudies.map((c, i) => (
              <Item key={i} name={c.claim} summary={c.status === 'active' && !c.permission ? 'Not used until the client has given permission' : c.context || 'No context added'} on={c.status === 'active'} startOpen={c.id === added}
                onToggle={(v) => study(i, { status: v ? 'active' : 'proposed' })} onRemove={() => setKb({ caseStudies: kb.caseStudies.filter((_, j) => j !== i) })}>
                <Field wide label="Exact claim"><Textarea rows={2} className="bg-card font-normal" value={c.claim} onChange={(e) => study(i, { claim: e.target.value })} /></Field>
                <Field wide label="Context"><Input className="bg-card font-normal" value={c.context} onChange={(e) => study(i, { context: e.target.value })} /></Field>
                <Field label="Starting point (baseline)"><Input className="bg-card font-normal" placeholder="4 hours of typing a day" value={c.baseline ?? ''} onChange={(e) => study(i, { baseline: e.target.value })} /></Field>
                <Field label="Timeframe"><Input className="bg-card font-normal" placeholder="Over three months in 2026" value={c.timeframe ?? ''} onChange={(e) => study(i, { timeframe: e.target.value })} /></Field>
                <Field wide label="Source"><Input className="bg-card font-normal" placeholder="Where this figure comes from" value={c.source ?? ''} onChange={(e) => study(i, { source: e.target.value })} /></Field>
                <label className="flex items-center gap-2.5 text-sm sm:col-span-2"><Switch checked={!!c.permission} onCheckedChange={(v) => study(i, { permission: v })} />The client has allowed us to share this</label>
                <p className="text-xs text-muted-foreground sm:col-span-2">{record(c)}</p>
              </Item>))}
          </Section>}

          {current === 'email' && <>
            <Section title="Design" hint="Applies to every email sent from now on, including follow-ups.">
              <Designs design={design} color={color} body={sample} onDesign={(v) => setS({ emailBrand: { ...s.emailBrand, design: v } })} onColor={(v) => setS({ emailBrand: { ...s.emailBrand, color: v } })} />
            </Section>
            <div className="grid items-start gap-5 2xl:grid-cols-2">
            <Section title="Buttons" hint="Save one for each kind of client, then pick per company. The default is used unless you choose another.">
              <Buttons campaign={kb.campaign} onChange={campaign} />
            </Section>
            <Section title="Signature and length" hint="Used by new research.">
              <Row label="Signature" htmlFor="sig"><Textarea id="sig" rows={3} value={kb.campaign.signature} onChange={(e) => campaign({ signature: e.target.value })} /></Row>
              <Row label="Longest email" help="Fewer words usually get read.">
                <div role="radiogroup" aria-label="Longest email" className="flex flex-wrap gap-1.5">{[[80, 'Short, 80 words'], [100, 'Standard, 100 words'], [120, 'Longer, 120 words']].map(([n, label]) => (
                  <Button key={n} type="button" role="radio" aria-checked={kb.campaign.word_limit === n} variant={kb.campaign.word_limit === n ? 'default' : 'outline'} onClick={() => campaign({ word_limit: n as number })}>{label}</Button>))}</div>
              </Row>
            </Section>
              <div className="min-w-0"><EmailPreview title="Full preview" height={460} subject="Sample subject" body={sample} brand={{ design, accent: color }} />
                {!same(kb, saved.kb) && <p className="mt-1 text-xs text-muted-foreground">Save to see a new brand name in the preview header.</p>}</div>
            </div>
          </>}

          {current === 'personas' && <Personas list={kb.personas} onChange={(personas) => setKb({ personas })} />}
          {current === 'limits' && <Limits value={kb.thresholds} onChange={(thresholds) => setKb({ thresholds })} />}
          {current === 'prompts' && <Prompts />}

          {current === 'followups' && <>
            <Section title="Sequence" hint="After the first email, each step waits, then drafts the next message for you to approve. Nothing sends by itself."
              action={<Button variant="outline" disabled={s.sequence.length >= 8} onClick={() => setS({ sequence: [...s.sequence, { days: 5, channel: 'email' }] })}><Plus />Add step</Button>}>
              {s.sequence.map((st, i) => { const step = (patch: Partial<typeof st>) => setS({ sequence: s.sequence.map((x, j) => (j === i ? { ...x, ...patch } : x)) }); return (
                <div key={i} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm sm:px-5">
                  <span className="w-24 font-medium">Attempt {i + 2}</span>after
                  <Input aria-label="Days to wait" type="number" min={1} max={60} className="w-20" value={st.days} onChange={(e) => step({ days: Number(e.target.value) })} />days by
                  <Pick className="w-36" value={st.channel} onChange={(v) => step({ channel: v as Channel })} options={CHANNELS} />
                  <Button variant="ghost" size="icon" className="ml-auto" aria-label={`Remove attempt ${i + 2}`} onClick={() => setS({ sequence: s.sequence.filter((_, j) => j !== i) })}><Trash2 /></Button>
                </div>) })}
              {s.sequence.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted-foreground">No follow-ups. Only the first email is sent.</p>}
              <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">WhatsApp steps go by email unless the contact clicked your link or is already a client.</p>
            </Section>
            <Section title="What to say next" hint="Depends on what the contact did. A reply or an unsubscribe always stops the sequence.">
              {([['ignored', 'No response'], ['opened', 'Opened it'], ['clicked', 'Clicked the button']] as const).map(([k, label]) => (
                <Row key={k} label={label} htmlFor={k}><Textarea id={k} rows={3} value={s.playbook[k]} onChange={(e) => setS({ playbook: { ...s.playbook, [k]: e.target.value } })} /></Row>))}
            </Section></>}

          {current === 'connections' && <Section title="AI and crawler" hint="API keys stay in the server's .env file and are never shown here.">
            <Row label="AI model" help="Researches and writes. See Usage for what it costs.">{provider(s.ai, prov.ai, (v) => setS({ ai: v }))}</Row>
            <Row label="Website reader" help="Firecrawl handles more sites. The built-in one needs no key.">{provider(s.crawler, prov.crawlers, (v) => setS({ crawler: v }))}</Row>
          </Section>}

          {dirty && <div role="status" className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-lg">
            <span className="text-sm">You have unsaved changes</span>
            <Button variant="ghost" className="ml-auto" disabled={saving} onClick={() => setDraft(saved)}>Discard</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="animate-spin" />}Save changes</Button>
          </div>}
        </div>
      </div>
    </div>
  )
}
