import { useState } from 'react'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import Tile from '@/components/Tile'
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

const Big = ({ value, note }: { value: React.ReactNode; note: string }) => <><p className="text-3xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></>
const seg = (on: boolean) => cn('rounded px-2.5 py-1 text-xs', on ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')
const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>

/** One series, one colour, every bar labelled, so it reads without a legend or hover. */
function Bars({ data, empty, extra }: { data: Point[]; empty: string; extra?: (p: Point, i: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  if (!data.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="grid gap-2">{data.map((d, i) => (
      <li key={d.label} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_auto] items-center gap-3 text-sm" title={`${d.label}: ${d.value}`}>
        <span className="truncate">{d.label}</span>
        <span className="h-2.5 rounded-r-[4px] bg-muted/60"><span className="block h-2.5 rounded-r-[4px] bg-[var(--brand)]" style={{ width: `${(d.value / max) * 100}%` }} /></span>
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
  const [days, setDays] = useState(30), [by, setBy] = useState<'services' | 'industries'>('services')
  const { data, error, reload } = usePoll(() => api<Report>(`/analytics?days=${days}`), [days])
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />
  const { stages, engagement: e, quality: k, spend } = data
  const passed = k.drafts ? Math.round((k.ready / k.drafts) * 100) : 0

  return (
    <div className="grid gap-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <div className="flex rounded-md bg-muted p-0.5" role="group" aria-label="Time range">{RANGES.map(([n, label]) => (
          <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={cn('rounded px-3 py-1 text-sm', days === n ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')}>{label}</button>))}</div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-12">
        <Tile title="Companies added" className="xl:col-span-3"><Big value={stages[0].value} note={`${stages[1].value} researched`} /></Tile>
        <Tile title="Emails sent" className="xl:col-span-3"><Big value={e.sent} note="Includes follow-ups and test sends" /></Tile>
        <Tile title="Click rate" className="xl:col-span-3"><Big value={share(e.clicked, e.sent)} note={e.sent ? `${e.clicked} of ${e.sent} sent${e.sent < 30 ? '. Too few to judge yet' : ''}` : 'Nothing sent in this period'} /></Tile>
        <Tile title="Reply rate" className="xl:col-span-3"><Big value={share(e.replied, e.sent)} note={`${e.replied} replies, as marked by your team`} /></Tile>

        <Tile title="From added to reply" className="sm:col-span-2 xl:col-span-8" aside={<span className="text-xs text-muted-foreground">% of the step above</span>}>
          <Bars data={stages} empty="" extra={(p, i) => (i ? share(p.value, stages[i - 1].value) : '')} />
        </Tile>

        <Tile title="Email quality" className="sm:col-span-2 xl:col-span-4">
          {k.drafts === 0 ? <Empty>No drafts in this period.</Empty> : <>
            <div className="flex items-center gap-4">
              <span role="img" aria-label={`${passed}% of drafts passed every check`} className="grid size-24 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--brand) ${passed}%, var(--muted) 0)` }}>
                <span className="grid size-[76px] place-items-center rounded-full bg-card text-xl font-semibold tabular-nums">{passed}%</span></span>
              <dl className="grid gap-1 text-sm">
                <div className="flex gap-2"><dt className="text-muted-foreground">Passed checks</dt><dd className="font-semibold">{k.ready}</dd></div>
                <div className="flex gap-2"><dt className="text-muted-foreground">Need work</dt><dd className="font-semibold">{k.blocked}</dd></div>
                <div className="flex gap-2"><dt className="text-muted-foreground">Average score</dt><dd className="font-semibold">{k.average}</dd></div>
              </dl>
            </div>
            {data.blocks.length > 0 && <div className="mt-3 border-t pt-2"><p className="text-xs font-medium">What blocks them</p>
              <ul className="mt-1 grid max-h-20 gap-1 overflow-y-auto text-xs">{data.blocks.map((b) => <li key={b.label} className="flex justify-between gap-3"><span className="text-muted-foreground">{b.label}</span><span className="tabular-nums">{b.value}</span></li>)}</ul></div>}
          </>}
        </Tile>

        <Tile title={days === 0 ? 'Researched per day, last 30 days' : 'Researched per day'} className="sm:col-span-2 xl:col-span-5"><Columns data={data.activity} /></Tile>

        <Tile title="Breakdown" className="xl:col-span-4" aside={<div className="flex rounded-md bg-muted p-0.5" role="group" aria-label="Breakdown by">{([['services', 'Services'], ['industries', 'Industries']] as const).map(([v, label]) => <button key={v} aria-pressed={by === v} onClick={() => setBy(v)} className={seg(by === v)}>{label}</button>)}</div>}>
          <div className="max-h-44 overflow-y-auto"><Bars data={data[by]} empty={by === 'services' ? 'No drafts yet.' : 'No industries recorded yet.'} /></div>
        </Tile>

        <Tile title="Cost and delivery" className="xl:col-span-3" aside={<a className="text-xs text-primary hover:underline" href="#/usage">Usage</a>}>
          <dl className="grid grid-cols-2 gap-3">{([['AI spend', money(spend.cost)], ['Per research run', spend.runs ? money(spend.cost / spend.runs) : '–'], ['Unsubscribed', e.unsubscribed], ['Bounced', e.bounced]] as const).map(([label, v]) => (
            <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd></div>))}</dl>
        </Tile>
      </div>
    </div>
  )
}
