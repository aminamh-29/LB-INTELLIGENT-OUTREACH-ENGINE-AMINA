import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'

export type Change = { id: number; user_email: string; name: string | null; action: string; lead_id: number | null; company: string | null; domain: string | null; created_at: string }
const when = (v: string) => new Date(v.replace(' ', 'T') + 'Z').toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Who did what, newest first. With `lead`, only that company. */
export default function ChangeList({ lead, user, showCompany }: { lead?: number; user?: string; showCompany?: boolean }) {
  const query = lead ? `?lead=${lead}` : user ? `?user=${encodeURIComponent(user)}` : ''
  const { data } = usePoll(() => api<Change[]>(`/audit${query}`), [query])
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (!data.length) return <p className="py-6 text-center text-sm text-muted-foreground">No changes recorded yet.</p>
  return (
    <ol className="divide-y">{data.map((c) => (
      <li key={c.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
        <span className="font-medium" title={c.user_email}>{c.name || c.user_email}</span>
        <span>{c.action}</span>
        {showCompany && c.lead_id && c.domain && <a className="text-primary hover:underline" href={`#/company/${c.lead_id}`}>{c.company || c.domain}</a>}
        <time className="ml-auto text-xs text-muted-foreground">{when(c.created_at)}</time>
      </li>))}</ol>
  )
}
