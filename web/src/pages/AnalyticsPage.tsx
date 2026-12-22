import { useState } from 'react'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { money } from '@/lib/engine'
import { cn } from '@/lib/utils'

type Point = { label: string; value: number }
type Report = {
  stages: Point[]; activity: Point[]; services: Point[]; industries: Point[]; blocks: Point[]
  engagement: { sent: number; clicked: number; replied: number; unsubscribed: number; bounced: number }
  quality: { drafts: number; ready: number; blocked: number; average: number | null }
  spend: { cost: number; calls: number; runs: number }
}
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–')
const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

const Panel = ({ title, note, className, children }: { title: string; note?: string; className?: string; children: React.ReactNode }) => (
  <section className={cn('rounded-lg border bg-card p-4 sm:p-5', className)}>
    <h2 className="text-[15px] font-semibold">{title}</h2>{note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
    <div className="mt-4">{children}</div>
  </section>)

const Tile = ({ label, value, note }: { label: string; value: React.ReactNode; note: string }) => (
  <div className="rounded-lg border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-3xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>)

/** One series, one colour, every bar labelled, so it reads without a legend or hover. */
function Bars({ data, empty, extra }: { data: Point[]; empty: string; extra?: (p: Point, i: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  if (!data.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="grid gap-2">{data.map((d, i) => (
      <li key={d.label} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_auto] items-center gap-3 text-sm" title={`${d.label}: ${d.value}`}>
        <span className="truncate">{d.label}</span>
        <span className="h-4"><span className="block h-4 rounded-r-[4px] bg-[var(--brand)]" style={{ width: `${(d.value / max) * 100}%` }} /></span>
        <span className="min-w-16 text-right tabular-nums">{d.value}{extra && <span className="ml-1.5 text-xs text-muted-foreground">{extra(d, i)}</span>}</span>
      </li>))}</ul>)
}

function Columns({ data }: { data: Point[] }) {
  const max = Math.max(1, ...data.map((d) => d.value)), total = data.reduce((t, d) => t + d.value, 0)
  const [at, setAt] = useState<number | null>(null)
  const shown = at === null ? null : data[at]
  return (
    <div>
      <p className="mb-2 text-sm tabular-nums" aria-live="polite">{shown ? `${day(shown.label)}: ${shown.value}` : `${total} in total, busiest day ${total ? max : 0}`}</p>
      <div className="flex h-32 items-end gap-0.5 border-b" onMouseLeave={() => setAt(null)}>
        {data.map((d, i) => (
          <div key={d.label} tabIndex={0} aria-label={`${day(d.label)}: ${d.value}`} className="flex h-full flex-1 items-end justify-center outline-none hover:bg-muted focus-visible:bg-muted" onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)}>
            <div className="w-full max-w-6 rounded-t-[4px] bg-[var(--brand)]" style={{ height: `${(d.value / max) * 100}%` }} /></div>))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{day(data[0].label)}</span><span>Today</span></div>
    </div>)
}

const RANGES = [[7, 'Last 7 days'], [30, 'Last 30 days'], [0, 'All time']] as const

export default function AnalyticsPage() {
  const [days, setDays] = useState(30)
  const { data, error, reload } = usePoll(() => api<Report>(`/analytics?days=${days}`), [days])
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />
  const { stages, engagement: e, quality: k, spend } = data
  const added = stages[0].value

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <div className="flex rounded-md bg-muted p-0.5" role="group" aria-label="Time range">{RANGES.map(([n, label]) => (
          <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={cn('rounded px-3 py-1 text-sm', days === n ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')}>{label}</button>))}</div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Companies added" value={added} note={`${stages[1].value} researched`} />
        <Tile label="Emails sent" value={e.sent} note="Includes follow-ups and test sends" />
        <Tile label="Click rate" value={share(e.clicked, e.sent)} note={e.sent ? `${e.clicked} of ${e.sent} sent${e.sent < 30 ? '. Too few to judge yet' : ''}` : 'Nothing sent in this period'} />
        <Tile label="Reply rate" value={share(e.replied, e.sent)} note={`${e.replied} replies, as marked by your team`} />
      </div>

      <Panel title="From added to reply" note="Companies added in this period, and how far each has got. The percentage is of the step above.">
        <Bars data={stages} empty="" extra={(p, i) => (i ? share(p.value, stages[i - 1].value) : '')} />
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Companies researched per day" note={days === 0 ? 'The last 30 days' : undefined}><Columns data={data.activity} /></Panel>
        <Panel title="Email quality" note="Latest draft for each company and role.">
          {k.drafts === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No drafts in this period.</p> : <>
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div><dt className="text-muted-foreground">Average score</dt><dd className="text-2xl font-semibold">{k.average}</dd></div>
              <div><dt className="text-muted-foreground">Passed checks</dt><dd className="text-2xl font-semibold">{k.ready}</dd></div>
              <div><dt className="text-muted-foreground">Need work</dt><dd className="text-2xl font-semibold">{k.blocked}</dd></div>
            </dl>
            {data.blocks.length > 0 && <div className="mt-4 border-t pt-3"><p className="text-sm font-medium">What blocks them</p>
              <ul className="mt-1 grid gap-1 text-sm">{data.blocks.map((b) => <li key={b.label} className="flex justify-between gap-3"><span className="text-muted-foreground">{b.label}</span><span className="tabular-nums">{b.value}</span></li>)}</ul></div>}
          </>}
        </Panel>
        <Panel title="Services being offered" note="Drafts written about each service."><Bars data={data.services} empty="No drafts yet." /></Panel>
        <Panel title="Industries" note="Companies added, by the industry on their record."><Bars data={data.industries} empty="No industries recorded yet." /></Panel>
      </div>

      <Panel title="Cost and delivery">
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-muted-foreground">AI spend</dt><dd className="text-2xl font-semibold">{money(spend.cost)}</dd><dd className="text-xs text-muted-foreground"><a className="underline" href="#/usage">See usage</a></dd></div>
          <div><dt className="text-muted-foreground">Average per research run</dt><dd className="text-2xl font-semibold">{spend.runs ? money(spend.cost / spend.runs) : '–'}</dd><dd className="text-xs text-muted-foreground">{spend.runs} runs, rewrites included</dd></div>
          <div><dt className="text-muted-foreground">Unsubscribed</dt><dd className="text-2xl font-semibold">{e.unsubscribed}</dd></div>
          <div><dt className="text-muted-foreground">Bounced</dt><dd className="text-2xl font-semibold">{e.bounced}</dd><dd className="text-xs text-muted-foreground">Marked by your team</dd></div>
        </dl>
      </Panel>
    </div>
  )
}
