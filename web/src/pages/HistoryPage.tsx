import { useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import Sheet from '@/components/ui/sheet'
import ErrorState from '@/components/ErrorState'
import Loading from '@/components/Loading'
import { Pick } from '@/components/Pick'
import { Detail, Status, when, type Row } from '@/components/RunDetail'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { money } from '@/lib/engine'
import CompanyIcon from '@/components/CompanyIcon'
import { cn } from '@/lib/utils'

export default function HistoryPage() {
  const { data, error, reload } = usePoll(() => api<Row[]>('/engine/runs'), [], () => false, 'history')
  const [search, setSearch] = useState(''), [owner, setOwner] = useState('all'), [open, setOpen] = useState<Row | null>(null), [shown, setShown] = useState(false), [onlyFailed, setOnlyFailed] = useState(false)
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />
  const owners = [...new Map(data.map((r) => [r.owner, r.owner_name || r.owner]))]
  const term = search.trim().toLowerCase()
  const mine = data.filter((r) => (owner === 'all' || r.owner === owner) && `${r.company} ${r.url}`.toLowerCase().includes(term))
  const failed = mine.filter((r) => r.status === 'failed')
  const rows = onlyFailed ? failed : mine
  const show = (r: Row) => { setOpen(r); setShown(true) }
  const seg = (on: boolean) => cn('rounded px-3 py-1 text-sm', on ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground')
  const sum = `${rows.reduce((n, r) => n + r.versions, 0)} draft versions, ${money(rows.reduce((n, r) => n + r.cost, 0))} AI cost`
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Run history</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" /><Input aria-label="Search by company" className="bg-card pl-8" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="flex rounded-md bg-muted p-0.5"><button className={seg(!onlyFailed)} aria-pressed={!onlyFailed} onClick={() => setOnlyFailed(false)}>All {mine.length}</button><button className={seg(onlyFailed)} aria-pressed={onlyFailed} onClick={() => setOnlyFailed(true)}>Failed {failed.length}</button></div>
        {owners.length > 1 && <Pick className="w-52" value={owner} onChange={setOwner} options={[{ value: 'all', label: 'Everyone' }, ...owners.map(([value, label]) => ({ value, label }))]} />}
        <p className="ml-auto text-sm text-muted-foreground">{sum}</p>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table><TableHeader><TableRow className="hover:bg-transparent"><TableHead className="pl-4">Company</TableHead><TableHead className="hidden md:table-cell">Started</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Versions</TableHead><TableHead className="pr-4 text-right">Cost</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">{data.length ? 'Nothing here.' : 'No research has been run yet.'}</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id} className="h-14 cursor-pointer" onClick={() => show(r)}>
                <TableCell className="pl-4"><div className="flex items-center gap-3">{r.lead_id && <CompanyIcon id={r.lead_id} name={r.company || r.url} />}
                  <div><button type="button" className="text-left font-medium">{r.company || r.url}</button><div className="text-xs text-muted-foreground">{r.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</div></div></div></TableCell>
                <TableCell className="hidden text-sm md:table-cell">{when(r.created_at)}<div className="text-xs text-muted-foreground">by {r.owner_name || r.owner}</div></TableCell>
                <TableCell><Status value={r.status} /></TableCell>
                <TableCell className="text-right tabular-nums">{r.versions}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums">{money(r.cost)}</TableCell>
              </TableRow>))}
          </TableBody></Table>
      </div>
      <Sheet wide open={shown} onClose={() => setShown(false)} title={open?.company || open?.url || ''} description={open ? `Run ${open.id}` : ''}>{open && <Detail row={open} />}</Sheet>
    </div>
  )
}
