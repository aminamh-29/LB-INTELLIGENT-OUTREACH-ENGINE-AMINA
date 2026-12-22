import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type Lead } from '@/lib/api'
import { canWork } from '@/lib/perms'

const FIELDS = [['company', 'Company name'], ['industry', 'Industry'], ['geography', 'Location'], ['contact_name', 'Contact person'], ['contact_email', 'Email'], ['contact_phone', 'Phone, with country code']] as const
type Key = (typeof FIELDS)[number][0]

export default function Details({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const [edits, setEdits] = useState<Partial<Record<Key, string>>>({})
  const value = (k: Key) => edits[k] ?? lead[k] ?? ''
  const dirty = FIELDS.some(([k]) => edits[k] !== undefined && edits[k] !== (lead[k] ?? ''))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await api(`/engine/companies/${lead.id}`, { method: 'PATCH', body: edits }); setEdits({}); toast.success('Saved'); onSaved() }
    catch (err) { toast.error((err as Error).message) }
  }
  return (
    <form onSubmit={save} className="journey-step grid gap-3 rounded-xl border bg-card p-4">
      <h2 className="text-[15px] font-semibold">Company details</h2>
      {lead.summary && <p className="max-w-[75ch] text-sm text-muted-foreground">{lead.summary}</p>}
      <div className="grid gap-3 sm:grid-cols-3">{FIELDS.map(([k, label]) => (
        <div key={k} className="grid gap-1.5"><Label htmlFor={k} className="text-[13px]">{label}</Label>
          <Input id={k} readOnly={!canWork()} value={value(k)} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })} /></div>))}</div>
      {canWork() && <Button type="submit" className="w-fit" disabled={!dirty}>Save details</Button>}
    </form>
  )
}
