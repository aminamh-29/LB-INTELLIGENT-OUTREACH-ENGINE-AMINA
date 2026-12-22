import Loading from '@/components/Loading'
import ErrorState from '@/components/ErrorState'
import Tile from '@/components/Tile'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { money, type Usage } from '@/lib/engine'
import { cn } from '@/lib/utils'

const STEP: Record<string, string> = {
  submit_research: 'Company research', submit_intelligence: 'Challenges and ICP', submit_mapping: 'Opportunity ranking', submit_draft: 'Email writing', submit_review: 'Quality review',
  submit_claims: 'Fact check', submit_report: 'Batch research', submit_proposal: 'Batch proposal', submit_email: 'Batch email', submit_message: 'Follow-up message',
}
const n = (v: number) => v.toLocaleString()
const Big = ({ value, note }: { value: React.ReactNode; note: React.ReactNode }) => <><p className="text-3xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></>

export default function UsagePage() {
  const { data, error } = usePoll(() => api<Usage>('/engine/usage'), [], () => false, 'usage')
  if (error && !data) return <ErrorState message={error} />
  if (!data) return <Loading />
  const { pages, crawler } = data
  const used = data.budget ? Math.min(100, (data.month.cost / data.budget) * 100) : 0
  const state = !crawler.ready ? ['Not set up', 'bg-muted-foreground'] : crawler.reachable ? ['Connected', 'bg-emerald-500'] : ['Not reachable', 'bg-red-500']
  const top = Math.max(...data.steps.map((s) => s.cost), 0)
  return (
    <div className="grid gap-3">
      <div>
        <h1 className="text-2xl font-semibold">Usage</h1>
        <p className="text-sm text-muted-foreground">AI cost is worked out from token counts at list price. Your provider’s bill is the final figure.</p>
      </div>
      {data.all.unpriced > 0 && <p className="text-sm text-amber-700">{data.all.unpriced} calls used a model with no price set, so they are not in the totals.</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile title="AI cost today"><Big value={money(data.today.cost)} note={`${data.today.calls} AI calls`} /></Tile>
        <Tile title="AI cost this month">
          <Big value={money(data.month.cost)} note={data.budget ? `${data.month.calls} calls, limit $${data.budget}` : `${data.month.calls} AI calls`} />
          {data.budget > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${Math.round(used)}% of the monthly limit used`}><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(used, 1)}%` }} /></div>}
        </Tile>
        <Tile title="AI cost so far"><Big value={money(data.all.cost)} note={`${data.all.calls} calls${data.all.since ? ` since ${data.all.since.slice(0, 10)}` : ''}`} /></Tile>
        <Tile title="Firecrawl" aside={<span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn('size-2 rounded-full', state[1])} />{state[0]}</span>}>
          <Big value={n(pages.month.firecrawl)} note={`pages read this month, ${n(pages.today.firecrawl)} today. ${crawler.hosted === 'cloud' ? 'Billed by Firecrawl.' : 'Self-hosted, so no per-page fee.'}`} />
        </Tile>
      </div>

      <div className="grid items-start gap-3 xl:grid-cols-12">
        <Tile title="By research run" className="xl:col-span-7">
          {data.runs.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> :
            <div className="max-h-[22rem] overflow-auto"><table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground"><tr><th className="pb-2 font-medium">Company</th>{['Pages', 'AI calls', 'Tokens', 'Cost'].map((h) => <th key={h} className="pb-2 pl-3 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y">{data.runs.map((r) => <tr key={r.id}>
                <td className="py-2">{r.lead_id ? <a className="text-primary hover:underline" href={`#/company/${r.lead_id}`}>{r.company || r.url}</a> : r.company || r.url || `Run ${r.id}`}</td>
                <td className="pl-3 text-right tabular-nums">{r.pages}</td><td className="pl-3 text-right tabular-nums">{r.calls}</td><td className="pl-3 text-right tabular-nums">{n(r.input + r.output)}</td><td className="pl-3 text-right tabular-nums">{money(r.cost)}</td></tr>)}</tbody>
            </table></div>}
        </Tile>
        <div className="grid gap-3 xl:col-span-5">
          <Tile title="Page reading">
            <dl className="grid grid-cols-4 gap-2 text-center">{([['Firecrawl', n(pages.all.firecrawl)], ['Built-in reader', n(pages.all.basic)], ['Failed', n(pages.all.failed)], ['Average time', pages.all.avg_ms ? `${(pages.all.avg_ms / 1000).toFixed(1)}s` : '0s']] as const).map(([k, v]) => (
              <div key={k} className="rounded-lg bg-muted/50 px-1 py-2"><dd className="text-lg font-semibold tabular-nums">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>))}</dl>
            <p className="mt-2 text-xs text-muted-foreground">{pages.all.since ? `Counted since ${pages.all.since.slice(0, 10)}.` : 'Counting starts with your next research run.'}</p>
          </Tile>
          <Tile title="AI cost by step">
            {data.steps.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> :
              <ul className="grid max-h-48 gap-2 overflow-y-auto">{data.steps.map((s) => <li key={s.step} className="text-xs">
                <div className="flex justify-between gap-3"><span>{STEP[s.step] || s.step}</span><span className="tabular-nums text-muted-foreground">{s.calls} calls, {money(s.cost)}</span></div>
                <div className="mt-1 h-1 rounded-full bg-muted"><div className="h-1 rounded-full bg-primary" style={{ width: `${top ? (s.cost / top) * 100 : 0}%` }} /></div></li>)}</ul>}
          </Tile>
        </div>
      </div>
    </div>
  )
}
