import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import { Chip } from '@/pages/engine/Panel'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { money, STATUS_LABEL, type Draft, type Run } from '@/lib/engine'
import { cn } from '@/lib/utils'

export type Row = { id: number; lead_id: number | null; owner: string; owner_name: string | null; company: string | null; url: string; status: string; error: string | null; latency_ms: number | null; created_at: string; kb_version: number | null; prompt_version: string | null; versions: number; cost: number }
export const when = (v: string) => new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const took = (ms: number | null) => (ms == null ? '' : ms < 60000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`)
const TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'grey'> = { approved: 'green', exported: 'green', ready_for_review: 'blue', needs_review: 'amber', failed: 'red', rejected: 'red', superseded: 'grey' }
export const Status = ({ value }: { value: string }) => <Chip tone={TONE[value] ?? 'grey'}>{STATUS_LABEL[value] ?? value}</Chip>

function Version({ d }: { d: Draft & { created_at?: string; reviewer?: string | null; origin?: string } }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="rounded-lg border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
        <span className="w-8 shrink-0 text-sm font-semibold tabular-nums">v{d.version}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm">{d.content.subject}</span>
          <span className="block truncate text-xs text-muted-foreground">{[d.origin === 'edited' ? 'Edited by hand' : 'Written by AI', d.created_at && when(d.created_at), d.reviewer && `reviewed by ${d.reviewer}`].filter(Boolean).join(', ')}</span></span>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground" title="Quality score">{d.qa.total}</span>
        <Status value={d.status} />
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="page-in grid gap-2 border-t px-3 py-3 text-sm">
        <p>{d.content.greeting}</p><p className="whitespace-pre-line">{d.content.body}</p>
        <p className="text-xs text-muted-foreground">Button: {d.content.cta_text}, {d.content.cta_url}</p>
        {d.qa.hard_gate_failures.length > 0 && <ul className="list-disc rounded-md bg-red-50 py-2 pr-3 pl-7 text-xs text-red-800">{d.qa.hard_gate_failures.map((f, i) => <li key={i}>{f}</li>)}</ul>}
        {!!d.qa.warnings?.length && <ul className="list-disc rounded-md bg-amber-50 py-2 pr-3 pl-7 text-xs text-amber-900">{d.qa.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul>}
      </div>}
    </li>)
}

export function Detail({ row, linked = true }: { row: Row; linked?: boolean }) {
  const { data, error, reload } = usePoll(() => api<Run>(`/engine/runs/${row.id}`), [row.id, row.versions, row.status])
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />
  const roles = [...new Set(data.drafts.map((d) => d.role))]
  const facts: [string, React.ReactNode][] = [['Status', <Status value={row.status} />], ['Started by', row.owner_name || row.owner], ['Started', when(row.created_at)], ['Took', took(row.latency_ms) || 'Not finished'],
    ['AI cost', money(row.cost)], ['Versions of prompts and settings', `${row.prompt_version ?? 'none'} / ${row.kb_version ?? 'none'}`]]
  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{facts.map(([k, v]) => <div key={k} className="rounded-lg bg-muted/50 p-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 text-sm font-medium">{v}</dd></div>)}</dl>
      {row.error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{row.error}</p>}
      {roles.length === 0 && <p className="text-sm text-muted-foreground">No email was written in this run.</p>}
      {roles.map((role) => <section key={role} className="grid gap-2"><h3 className="text-sm font-semibold">{role}</h3>
        <ul className="grid gap-2">{data.drafts.filter((d) => d.role === role).map((d) => <Version key={d.id} d={d} />)}</ul></section>)}
      {linked && row.lead_id && <a className="text-sm text-primary hover:underline" href={`#/company/${row.lead_id}`}>Open the company</a>}
    </div>
  )
}

