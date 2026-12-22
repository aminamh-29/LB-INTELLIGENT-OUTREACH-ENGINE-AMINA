import { useState } from 'react'
import { toast } from 'sonner'
import { Gauge, Loader2, Monitor, RefreshCw, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Loading from '@/components/Loading'
import Tile from '@/components/Tile'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { canWork } from '@/lib/perms'
import { cn } from '@/lib/utils'

type Result = { at: string; scores: Record<string, number | null>; metrics: { label: string; value: string; score: number | null }[]; issues: { category: string; title: string; detail: string; value: string }[] }
type Data = { keyed: boolean; results: Partial<Record<'mobile' | 'desktop', Result>> }
const NAMES: Record<string, string> = { performance: 'Performance', accessibility: 'Accessibility', 'best-practices': 'Best practices', seo: 'Search (SEO)' }
// Lighthouse's own bands: 90 and up good, 50 to 89 needs work, below 50 poor
const colour = (v: number) => (v >= 90 ? '#047857' : v >= 50 ? '#b45309' : '#b91c1c')

export default function Lighthouse({ leadId, website }: { leadId: number; website: string }) {
  const { data, reload } = usePoll(() => api<Data>(`/leads/${leadId}/lighthouse`), [leadId])
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile'), [busy, setBusy] = useState(false)
  if (!data) return <Loading />
  const result = data.results[strategy]
  const run = async () => {
    setBusy(true)
    try { await api(`/leads/${leadId}/lighthouse`, { body: { strategy } }); await reload() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const seg = (on: boolean) => cn('flex items-center gap-1.5 rounded px-3 py-1 text-sm', on ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-md bg-muted p-0.5">{([['mobile', 'Mobile', Smartphone], ['desktop', 'Desktop', Monitor]] as const).map(([k, label, Icon]) => <button key={k} aria-pressed={strategy === k} className={seg(strategy === k)} onClick={() => setStrategy(k)}><Icon className="size-3.5" />{label}</button>)}</div>
        <p className="text-xs text-muted-foreground">{result ? `Checked ${new Date(result.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Not checked yet'}. Separate from research: nothing here goes into emails.</p>
        {canWork() && <Button className="ml-auto" variant={result ? 'outline' : 'default'} disabled={busy} onClick={run}>{busy ? <Loader2 className="animate-spin" /> : result ? <RefreshCw /> : <Gauge />}{busy ? 'Checking, up to a minute' : result ? 'Check again' : 'Run Lighthouse'}</Button>}
      </div>
      {!result ? <Tile><p className="py-10 text-center text-sm text-muted-foreground">Google Lighthouse tests how fast and usable {website.replace(/^https?:\/\//, '').replace(/\/$/, '')} is. The website address is sent to Google to run it.</p></Tile> : <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(NAMES).map(([k, label]) => { const v = result.scores[k]; return (
          <Tile key={k}><div className="flex items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-full" style={{ background: v == null ? 'var(--muted)' : `conic-gradient(${colour(v)} ${v}%, var(--muted) 0)` }}><span className="grid size-[50px] place-items-center rounded-full bg-card text-lg font-semibold tabular-nums" style={{ color: v == null ? undefined : colour(v) }}>{v ?? '–'}</span></span>
            <span className="text-sm font-medium">{label}</span></div></Tile>) })}</div>
        <div className="grid items-start gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Tile title="Loading"><dl className="grid gap-2">{result.metrics.map((m) => <div key={m.label} className="flex justify-between gap-3 text-sm"><dt>{m.label}</dt><dd className="font-semibold tabular-nums" style={{ color: m.score == null ? undefined : colour(m.score * 100) }}>{m.value}</dd></div>)}</dl></Tile>
          <Tile title="What to fix">{result.issues.length === 0 ? <p className="text-sm text-muted-foreground">No problems found.</p> :
            <ul className="max-h-96 divide-y overflow-y-auto">{result.issues.map((i) => <li key={i.title} className="flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="block">{i.title}</span><span className="block text-xs text-muted-foreground">{i.detail}</span></span>
              <span className="text-xs text-muted-foreground">{[NAMES[i.category], i.value].filter(Boolean).join(', ')}</span></li>)}</ul>}</Tile>
        </div>
      </>}
    </div>
  )
}
