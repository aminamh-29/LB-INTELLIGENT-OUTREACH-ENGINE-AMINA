import { ChartColumn, ExternalLink, User, Zap } from 'lucide-react'
import type { Run } from '@/lib/engine'
import { cn } from '@/lib/utils'
import { Chip, Empty } from './Panel'
import { Button } from '@/components/ui/button'
import Tile from '@/components/Tile'

const FIT = { match: 'green', partial: 'amber', mismatch: 'red', unknown: 'grey' } as const
const CONFIDENCE = { high: 'red', medium: 'amber', low: 'grey' } as const
const BENTO = 'grid gap-3 md:grid-cols-6'
const FACTORS = [['company_relevance', 'Relevant to them'], ['evidence_strength', 'Evidence'], ['business_impact', 'Business impact'], ['persona_alignment', 'Matters to this role'], ['capability_fit', 'Fits our service']] as const

export function Intelligence({ run }: { run: Run | null }) {
  const r = run?.research, icp = run?.analysis?.icp
  if (!r) return <Tile><Empty>Enter a company website to see what its pages say about the business.</Empty></Tile>
  return (
    <div className={BENTO}>
      <Tile title="Business summary" className="md:col-span-4" aside={<Chip tone={r.completeness === 'sufficient' ? 'green' : 'amber'}>Research {r.completeness}</Chip>}>
        <p className="max-w-[75ch] text-[15px] leading-relaxed">{r.company.summary}</p>
        {r.company.business_model && <p className="mt-2 text-sm text-muted-foreground">{r.company.business_model}</p>}
      </Tile>
      <Tile title="Fit" className="md:col-span-2">
        {icp ? <><Chip tone={FIT[icp.fit as keyof typeof FIT] || 'grey'}>{icp.fit}</Chip><p className="mt-2 text-sm">{icp.rationale}</p>
          {icp.criteria?.length > 0 && <ul className="mt-2 text-xs text-muted-foreground">{icp.criteria.map((c, i) => <li key={i}>{c.criterion}: {c.result}</li>)}</ul>}</> : <p className="text-sm text-muted-foreground">Not assessed.</p>}
      </Tile>
      <Tile title="Services they offer" className="md:col-span-3">
        {r.company.services.length ? <ul className="flex flex-wrap gap-1.5">{r.company.services.map((x) => <li key={x} className="rounded-full bg-muted px-2.5 py-1 text-[13px]">{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Not found</p>}
      </Tile>
      <Tile title="Audiences and customers" className="md:col-span-3"><p className="text-sm">{r.company.customers || 'Not found'}</p></Tile>
      {([['Growth signals', r.company.growth_signals], ['Technology they use', r.company.technology_signals]] as const).map(([title, list]) => (
        <Tile key={title} title={title} className="md:col-span-3">{list?.length ? <ul className="flex flex-wrap gap-1.5">{list.map((x, i) => <li key={i} className="rounded-md bg-muted px-2.5 py-1 text-sm">{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing mentioned on their website.</p>}</Tile>))}
      {r.limitations.length > 0 && <Tile title="Limitations" className="border-amber-300 bg-amber-50 md:col-span-6"><ul className="grid gap-1 text-sm">{r.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul></Tile>}
      <Tile title={`Evidence: ${r.evidence.length} facts checked against ${r.pages.length} pages`} className="md:col-span-6">
        <ul className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{r.evidence.map((e) => (
          <li key={e.id} className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3 text-sm">
            <p><span className="mr-1.5 text-xs font-medium text-primary">{e.id}</span>“{e.excerpt}”</p>
            <a className="mt-auto inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:text-primary" href={e.url} target="_blank" rel="noreferrer" title={e.url}><span className="truncate">{e.title || e.url}</span><ExternalLink className="size-3 shrink-0" /></a>
            {e.retrieved_at && <time className="text-xs text-muted-foreground" dateTime={e.retrieved_at}>Retrieved {new Date(e.retrieved_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>}</li>))}
          {!r.evidence.length && <li className="text-sm text-muted-foreground">No excerpt could be verified against the pages.</li>}</ul>
      </Tile>
    </div>
  )
}

export function Analysis({ run, role, activeOpportunity, onUse, busy, part }: { run: Run | null; role: string; activeOpportunity?: string; onUse: (id: string) => void; busy: boolean; part: 'summary' | 'scores' }) {
  const rec = run?.recipients?.find((r) => r.role === role), a = run?.analysis
  if (!a || !rec) return <Tile><Empty>Ranked opportunities appear here once research is done.</Empty></Tile>
  const chosen = a.opportunities.find((o) => o.id === (activeOpportunity || rec.selected_opportunity_id))
  const evidence = new Map(run!.research!.evidence.map((e) => [e.id, e]))
  return (
    <div className={BENTO}>
      {part === 'summary' && <Tile className="md:col-span-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ChartColumn className="size-5 text-primary" />Opportunity Analysis</h2>
        <ol className="mt-3 divide-y">{rec.rankings.map((rank, i) => {
          const o = a.opportunities.find((x) => x.id === rank.opportunity_id)!
          return (
            <li key={o.id} className="flex items-center gap-3 py-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-primary">{i + 1}</span>
              <span className="min-w-0 flex-1 text-sm" title={o.challenge}>{o.workflow || o.challenge}{o.function && <span className="text-muted-foreground"> ({o.function})</span>}</span>
              <Chip tone={CONFIDENCE[o.confidence as keyof typeof CONFIDENCE] || 'grey'}>{o.confidence} confidence</Chip>
            </li>)
        })}</ol>
        <div className="mt-3 flex gap-3 rounded-lg border border-primary/20 bg-accent p-4">
          <Zap className="size-5 shrink-0 text-primary" />
          <div>
            <h3 className="font-semibold text-primary">Recommended automation opportunity</h3>
            <p className="mt-1 text-sm">{chosen?.recommendation ?? (rec.blocked ? `No draft for this role: ${rec.blocked}.` : 'No recommendation.')}</p>
            {chosen?.outcome && <p className="mt-1 text-sm text-muted-foreground">Result for them: {chosen.outcome}</p>}
          </div>
        </div>
        <div className="mt-2 flex gap-3 rounded-lg border border-primary/20 bg-accent p-4">
          <User className="size-5 shrink-0 text-primary" />
          <div>
            <h3 className="font-semibold text-primary">{rec.role === a.recommended_role ? 'Recommended decision-maker' : 'Selected decision-maker'}</h3>
            <p className="mt-1 text-sm"><span className="font-medium">{rec.role}</span>: {rec.role === a.recommended_role ? a.role_reason : rec.message_angle}</p>
          </div>
        </div>
      </Tile>}
      {part === 'scores' && rec.rankings.map((rank, i) => {
        const o = a.opportunities.find((x) => x.id === rank.opportunity_id)!, on = o.id === chosen?.id
        return (
          <Tile key={o.id} className={cn('md:col-span-6', on && 'border-primary ring-1 ring-primary')}>
            <div className="grid gap-4 md:grid-cols-[76px_minmax(0,1fr)_230px]">
              <div className="flex items-center gap-3 md:flex-col md:justify-start md:gap-1">
                <span className="grid size-16 place-items-center rounded-full" style={{ background: `conic-gradient(${rank.eligible ? 'var(--brand)' : '#94a3b8'} ${rank.score * 3.6}deg, var(--muted) 0)` }}>
                  <span className="grid size-[52px] place-items-center rounded-full bg-card text-lg font-semibold tabular-nums">{rank.score}</span></span>
                <span className="text-xs text-muted-foreground">{rank.eligible ? `Rank ${i + 1}` : 'Too weak'}</span>
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{o.challenge}</p>
                <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-accent px-2 py-0.5 text-primary">{o.capability_name || 'No approved service'}</span>
                  <Chip tone={o.confidence === 'high' ? 'green' : o.confidence === 'medium' ? 'amber' : 'grey'}>{o.confidence} confidence</Chip>
                  <span className="text-muted-foreground">{o.claim_type === 'fact' ? 'Stated on their site' : 'Our inference'}</span>
                </p>
                <ul className="mt-3 grid gap-1">{o.evidence_ids.map((id) => evidence.get(id)).filter(Boolean).map((e) => (
                  <li key={e!.id} className="border-l-2 pl-2.5 text-[13px] text-muted-foreground">“{e!.excerpt}” <a className="text-primary hover:underline" href={e!.url} target="_blank" rel="noreferrer">{e!.id}</a></li>))}</ul>
                {on && <p className="mt-3 text-xs font-medium text-primary">The email is written about this one</p>}
                {rank.eligible && !on && <Button size="sm" variant="outline" className="mt-3" disabled={busy} onClick={() => onUse(o.id)}>Write about this one instead</Button>}
              </div>
              <dl className="grid content-start gap-1.5 text-xs">{FACTORS.map(([k, label]) => (
                <div key={k} className="grid grid-cols-[minmax(0,1fr)_64px_24px] items-center gap-2"><dt className="truncate text-muted-foreground">{label}</dt>
                  <dd className="h-1.5 rounded-full bg-muted"><div className="journey-fill h-full rounded-full bg-[var(--brand)]" style={{ width: `${(rank.ratings[k] ?? 0) * 20}%` }} /></dd>
                  <dd className="text-right tabular-nums">{rank.ratings[k] ?? 0}/5</dd></div>))}</dl>
            </div>
          </Tile>)
      })}
      {part === 'scores' && !rec.rankings.length && <Tile className="md:col-span-6"><Empty>No plausible challenge could be tied to evidence.</Empty></Tile>}
    </div>
  )
}
