import { useRef, useState } from 'react'
import CompanyIcon from '@/components/CompanyIcon'
import { canWork } from '@/lib/perms'
import { toast } from 'sonner'
import { Loader2, Search, Trash2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Loading from '@/components/Loading'
import Sheet from '@/components/ui/sheet'
import ButtonPicker from '@/components/ButtonPicker'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import ErrorState from '@/components/ErrorState'
import { useConfirm } from '@/components/Confirm'
import { api, type CrmLead } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { navigate } from '@/lib/router'
import { companyStatus, NEEDS_YOU, type Company, type EngineConfig } from '@/lib/engine'
import { cn } from '@/lib/utils'
import { Chip } from './engine/Panel'
import PipelineBoard from './PipelineBoard'
import Clients from './Clients'

const SAMPLE = 'data:text/csv;charset=utf-8,' + encodeURIComponent('Company,Website,Contact Name,Email,Phone\nExample Traders,example.com,Asha,,\n')
const blank = { company_url: '', company: '', contact_name: '', contact_email: '', cta_text: '', cta_url: '' }

function AddSheet({ admin, open, mode, onClose, onDone }: { admin: boolean; open: boolean; mode: 'one' | 'sheet'; onClose: () => void; onDone: () => void }) {
  const { data: cfg, reload } = usePoll(() => api<EngineConfig>('/engine/config'), [open], () => false, 'config')
  const [f, setF] = useState(blank), [busy, setBusy] = useState(false), [button, setButton] = useState<{ text: string; url: string } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  if (!cfg) return null
  const unset = !cfg.kb.campaign.cta_text || !cfg.kb.campaign.cta_url
  const missing = unset && admin
  const noOffer = !cfg.kb.capabilities.some((c) => c.status === 'active')
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (missing) { await api('/engine/config', { method: 'PUT', body: { ...cfg.kb, campaign: { ...cfg.kb.campaign, cta_text: f.cta_text, cta_url: f.cta_url } } }); await reload() }
      if (mode === 'one') {
        const r = await api<{ leadId: number }>('/engine/companies', { body: { company_url: f.company_url, company: f.company, contact_name: f.contact_name, contact_email: f.contact_email, ...(button && { cta_text: button.text, cta_url: button.url }) } })
        onClose(); setF(blank); setButton(null); navigate(`/company/${r.leadId}`)
      } else {
        const picked = file.current?.files?.[0]
        if (!picked) throw new Error('Choose an Excel or CSV file')
        const form = new FormData(); form.append('file', picked)
        const r = await api<{ added: number; skipped: number; badEmails: string[] }>('/engine/companies/import', { form })
        toast.success(`Researching ${r.added} companies${r.skipped ? `. ${r.skipped} rows skipped` : ''}`)
        if (r.badEmails.length) toast.warning(`Not usable, so left out: ${r.badEmails.slice(0, 5).join(', ')}. Check the recipient on those companies before sending`, { duration: 15000 })
        onClose(); onDone()
      }
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={mode === 'one' ? 'Add a company' : 'Import companies'}
      description={mode === 'one' ? 'Only the website is needed. Research starts straight away.' : 'Excel or CSV with a Website column, and optionally Company, Contact Name, Email, Phone. Up to 100 rows.'}>
        <form className="grid gap-3" onSubmit={submit}>
          {unset && !admin && <p className="border-l-2 border-amber-500 pl-3 text-sm">An admin needs to set the email button in Settings before you can add companies.</p>}
          {noOffer && <p className="border-l-2 border-amber-500 pl-3 text-sm">No service is approved yet, so research will run but no email can be written. <a className="text-primary underline" href="#/settings/services" onClick={onClose} hidden={!admin}>Approve services</a></p>}
          {mode === 'one' ? <>
            <Input autoFocus required aria-label="Website" placeholder="Website, e.g. company.com" value={f.company_url} onChange={set('company_url')} />
            <Input aria-label="Company name" placeholder="Company name (optional)" value={f.company} onChange={set('company')} />
            <Input aria-label="Contact name" placeholder="Contact name (optional)" value={f.contact_name} onChange={set('contact_name')} />
            <Input aria-label="Email" type="email" placeholder="Email (optional, we also look for it)" value={f.contact_email} onChange={set('contact_email')} />
          </> : <Input aria-label="File" ref={file} type="file" accept=".xlsx,.csv" />}
          {mode === 'one' && <ButtonPicker campaign={cfg.kb.campaign} text={button?.text ?? cfg.kb.campaign.cta_text} url={button?.url ?? cfg.kb.campaign.cta_url} onPick={setButton} />}
          {missing && <div className="grid gap-2 border-t pt-3"><Label>The button in your emails (asked once)</Label>
            <Input required placeholder="Button text, e.g. Book a short call" value={f.cta_text} onChange={set('cta_text')} />
            <Input required type="url" placeholder="Button link, https://..." value={f.cta_url} onChange={set('cta_url')} /></div>}
          {mode === 'sheet' && <a className="w-fit text-sm text-primary underline" download="companies-sample.csv" href={SAMPLE}>Download a sample sheet</a>}
          <Button type="submit" className="mt-2" disabled={busy || (unset && !admin)}>{busy && <Loader2 className="animate-spin" />}{mode === 'one' ? 'Add and research' : 'Import and research'}</Button>
        </form>
    </Sheet>
  )
}

export default function Companies({ admin }: { admin: boolean }) {
  const confirm = useConfirm()
  const { data, error, reload } = usePoll(() => api<Company[]>('/engine/companies'), [], () => true, 'companies')
  const { data: leads, reload: reloadLeads } = usePoll(() => api<CrmLead[]>('/crm/leads'), [], () => false, 'leads')
  const [panel, setPanel] = useState<{ open: boolean; mode: 'one' | 'sheet' }>({ open: false, mode: 'one' }), [view, setView] = useState<'list' | 'board' | 'clients'>('list')
  const [search, setSearch] = useState(''), [mine, setMine] = useState(false)
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />

  const needsYou = data.filter((c) => NEEDS_YOU.includes(companyStatus(c)[0]))
  const q = search.trim().toLowerCase()
  const rows = (mine ? needsYou : data).filter((c) => !q || [c.company, c.domain, c.contact_email, c.contact_name, c.industry, c.geography].some((v) => v?.toLowerCase().includes(q)))
  const ids = new Set(data.map((c) => c.id))
  const done = () => { reload(); reloadLeads() }
  const remove = async (c: Company) => {
    if (!(await confirm({ title: `Delete ${c.company || c.domain}?`, description: 'Its research, drafts, messages and notes are removed for good.', confirmText: 'Delete company', destructive: true }))) return
    try { await api(`/engine/companies/${c.id}`, { method: 'DELETE' }); toast.success('Company deleted'); done() } catch (e) { toast.error((e as Error).message) }
  }
  const seg = (on: boolean) => cn('rounded px-3 py-1 text-sm', on ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Companies</h1>
        {canWork() && <div className="flex gap-2"><Button variant="outline" onClick={() => setPanel({ open: true, mode: 'sheet' })}>Import sheet</Button><Button onClick={() => setPanel({ open: true, mode: 'one' })}>Add company</Button></div>}
      </header>
      {data.length === 0 ? (
        <div className="rounded-lg border bg-card px-6 py-16 text-center"><p className="font-medium">Add your first company</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Give a website. You get the research, one opportunity and an email to approve.</p>{canWork() && <Button className="mt-4" onClick={() => setPanel({ open: true, mode: 'one' })}>Add company</Button>}</div>
      ) : (<>
        <div className="flex flex-wrap items-center gap-2">
          {view !== 'clients' && <><div className="relative w-64"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" /><Input className="bg-card pl-8" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div className="flex rounded-md bg-muted p-0.5"><button className={seg(!mine)} aria-pressed={!mine} onClick={() => setMine(false)}>All {data.length}</button><button className={seg(mine)} aria-pressed={mine} onClick={() => setMine(true)}>Waiting for you {needsYou.length}</button></div></>}
          <div className="ml-auto flex rounded-md bg-muted p-0.5"><button className={seg(view === 'list')} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button><button className={seg(view === 'board')} aria-pressed={view === 'board'} onClick={() => setView('board')}>Pipeline</button><button className={seg(view === 'clients')} aria-pressed={view === 'clients'} onClick={() => setView('clients')}>Clients</button></div>
        </div>
        {view === 'clients' ? <Clients /> : view === 'board' ? <PipelineBoard leads={(leads ?? []).filter((l) => ids.has(l.id))} onChanged={done} /> : (
          <div className="overflow-hidden rounded-lg border bg-card">
            <Table><TableHeader><TableRow className="hover:bg-transparent"><TableHead className="pl-4">Company</TableHead><TableHead className="hidden md:table-cell">Industry</TableHead><TableHead>Contact</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Score</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
              <TableBody>
                {rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Nothing here.</TableCell></TableRow>}
                {rows.map((c) => { const [label, tone] = companyStatus(c); return (
                  <TableRow key={c.id} className="h-14 cursor-pointer" onClick={() => navigate(`/company/${c.id}`)}>
                    <TableCell className="pl-4"><div className="flex items-center gap-3"><CompanyIcon id={c.id} name={c.company || c.domain} /><div><a className="font-medium" href={`#/company/${c.id}`}>{c.company || c.domain}</a><div className="text-xs text-muted-foreground">{c.domain}</div></div></div></TableCell>
                    <TableCell className="hidden max-w-56 text-sm md:table-cell"><div className="truncate" title={c.industry ?? ''}>{c.industry}</div><div className="truncate text-xs text-muted-foreground">{c.geography}</div></TableCell>
                    <TableCell className="text-sm">{c.contact_email || <span className="text-muted-foreground">No email yet</span>}<div className="text-xs text-muted-foreground">{[c.contact_name, c.contact_phone].filter(Boolean).join(', ')}</div></TableCell>
                    <TableCell><Chip tone={tone}>{label}</Chip></TableCell>
                    <TableCell className="text-right tabular-nums">{c.fit_score ?? ''}</TableCell>
                    <TableCell>{admin && <Button size="icon" variant="ghost" className="text-muted-foreground" aria-label={`Delete ${c.company || c.domain}`} onClick={(e) => { e.stopPropagation(); remove(c) }}><Trash2 /></Button>}</TableCell>
                  </TableRow>) })}
              </TableBody></Table>
          </div>)}
        {view !== 'clients' && <a className={buttonVariants({ variant: 'link', className: 'w-fit px-0 text-muted-foreground' })} href="/api/crm/export.csv">Export companies</a>}
      </>)}
      <AddSheet admin={admin} {...panel} onClose={() => setPanel((p) => ({ ...p, open: false }))} onDone={done} />
    </div>
  )
}
