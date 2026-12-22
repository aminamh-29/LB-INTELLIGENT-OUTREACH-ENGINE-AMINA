import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import ChangeList from '@/components/ChangeList'
import { Detail, Status, when, type Row } from '@/components/RunDetail'
import Tile from '@/components/Tile'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { money } from '@/lib/engine'
import { cn } from '@/lib/utils'

/** Everything that happened for one company: each research run with its drafts, and who changed what. */
export default function CompanyHistory({ leadId }: { leadId: number }) {
  const { data } = usePoll(() => api<Row[]>(`/engine/runs?lead=${leadId}`), [leadId])
  const [picked, setPicked] = useState<number | null>(null)
  const open = picked ?? data?.[0]?.id
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <Tile title="Research runs" aside={data && <span className="text-xs text-muted-foreground">{data.length} so far, {money(data.reduce((n, r) => n + r.cost, 0))}</span>}>
        {!data ? <p className="text-sm text-muted-foreground">Loading…</p> : data.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Nothing has been run for this company yet.</p> :
          <ul className="grid gap-2">{data.map((r) => (
            <li key={r.id} className="rounded-lg border">
              <button type="button" aria-expanded={open === r.id} onClick={() => setPicked(open === r.id ? 0 : r.id)} className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left">
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Run {r.id}, {when(r.created_at)}</span><span className="block text-xs text-muted-foreground">{r.owner_name || r.owner}, {r.versions} {r.versions === 1 ? 'version' : 'versions'}</span></span>
                <Status value={r.status} />
                <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open === r.id && 'rotate-180')} />
              </button>
              {open === r.id && <div className="page-in border-t p-3"><Detail row={r} linked={false} /></div>}
            </li>))}</ul>}
      </Tile>
      <Tile title="Changes by your team"><div className="max-h-[32rem] overflow-y-auto"><ChangeList lead={leadId} /></div></Tile>
    </div>
  )
}
