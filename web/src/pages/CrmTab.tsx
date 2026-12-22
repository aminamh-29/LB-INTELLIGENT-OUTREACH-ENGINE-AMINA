import { useState } from 'react'
import { toast } from 'sonner'
import { Mail, Phone, Star, Trash2, UserCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Pick } from '@/components/Pick'
import { api, STAGES, STAGE_LABEL, type Activity, type Contact, type Customer, type Lead } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { useConfirm } from '@/components/Confirm'
import Tile from '@/components/Tile'
import { canWork } from '@/lib/perms'
import AddContact from '@/components/AddContact'

type Crm = { stage: string; contacts: Contact[]; activities: Activity[]; customer: Customer | null }

export default function CrmTab({ lead, onChange }: { lead: Lead; onChange: () => void }) {
  const confirm = useConfirm()
  const { data, reload } = usePoll(() => api<Crm>(`/leads/${lead.id}/crm`), [lead.id])
  const [note, setNote] = useState(''), [open, setOpen] = useState(false), [plan, setPlan] = useState(''), [value, setValue] = useState('')
  if (!data) return null
  const done = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast.success(ok); await reload(); onChange() } catch (e) { toast.error((e as Error).message) } }
  const emails = data.contacts.filter((c) => c.type === 'email'), phones = data.contacts.filter((c) => c.type === 'phone')

  const list = (items: Contact[], Icon: typeof Mail, empty: string) => (
    <div className="grid gap-1.5">
      {items.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {items.map((c) => (
        <div key={c.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <Icon className="size-4 text-muted-foreground" />
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2 font-medium">{c.value}{c.primary && <Badge className="gap-1"><Star className="size-3" />Primary</Badge>}{c.label && <Badge variant="outline">{c.label}</Badge>}</div>
            <div className="truncate text-xs text-muted-foreground">{c.confidence}% confidence · {c.source}</div></div>
          {canWork() && !c.primary && <Button size="sm" variant="outline" onClick={() => done(() => api(`/contacts/${c.id}/primary`, { method: 'POST' }), 'Primary updated')}>Use as primary</Button>}
          {canWork() && <Button size="icon" variant="ghost" aria-label="Remove contact" onClick={async () => { if (await confirm({ title: `Remove ${c.value}?`, description: c.primary ? 'This is the primary contact for this lead. Outreach will have no address until you pick another.' : 'It will be removed from this lead.', confirmText: 'Remove', destructive: true })) done(() => api(`/contacts/${c.id}`, { method: 'DELETE' })) }}><Trash2 /></Button>}
        </div>))}
    </div>)

  return (
    <div className="grid gap-3 md:grid-cols-6">
        {canWork() && <Tile title="Lifecycle stage" className="md:col-span-6"><div className="flex flex-wrap items-center gap-3">
          <Pick className="w-44" value={data.stage} onChange={async (v) => { if (v === 'lost' && !(await confirm({ title: 'Mark this lead as lost?', description: 'Outreach continues only if you resume it. You can move them back any time.', confirmText: 'Mark as lost', destructive: true }))) return; done(() => api(`/leads/${lead.id}/stage`, { body: { stage: v } }), 'Stage updated') }} options={STAGES.filter((s) => s !== 'customer' || data.stage === 'customer').map((s) => ({ value: s, label: STAGE_LABEL[s] }))} />
          {data.stage !== 'customer' && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger render={<Button variant="outline" />}><UserCheck />Convert to customer</DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Convert {lead.company || lead.domain} to a customer</DialogTitle>
                  <DialogDescription>Saves them in Customers, stops outreach, and flags any other leads from this domain as warm.</DialogDescription></DialogHeader>
                <div className="grid gap-3"><Input placeholder="Plan (e.g. Standard SEO)" value={plan} onChange={(e) => setPlan(e.target.value)} /><Input placeholder="Value (e.g. Rs. 6,999 / month)" value={value} onChange={(e) => setValue(e.target.value)} /></div>
                <DialogFooter><Button onClick={() => done(() => api(`/leads/${lead.id}/convert`, { body: { plan, value } }).then(() => setOpen(false)), 'Customer saved')}>Convert</Button></DialogFooter>
              </DialogContent>
            </Dialog>)}
          {data.customer && <Badge variant="secondary">Customer since {data.customer.since}{data.customer.plan ? ` · ${data.customer.plan}` : ''}</Badge>}
        </div></Tile>}
        <Tile title="Emails" className="md:col-span-3"><div className="grid gap-3">{list(emails, Mail, 'None found on their website. Add one below.')}<AddContact leadId={lead.id} type="email" onSaved={() => done(async () => {})} /></div></Tile>
        <Tile title="Phone numbers" className="md:col-span-3"><div className="grid gap-3">{list(phones, Phone, 'None found on their website. Add one below.')}<AddContact leadId={lead.id} type="phone" onSaved={() => done(async () => {})} /></div></Tile>
        <Tile title="Notes and history" className="md:col-span-6"><div className="grid gap-3">
        <div className="flex gap-2"><Textarea rows={2} placeholder="Log a call, a meeting, or a note..." value={note} onChange={(e) => setNote(e.target.value)} />
          <Button variant="outline" disabled={!note.trim()} onClick={() => done(() => api(`/leads/${lead.id}/notes`, { body: { text: note } }).then(() => setNote('')), 'Note saved')}>Save</Button></div>
        <ol className="grid max-h-72 gap-2 overflow-y-auto">
          {data.activities.map((a) => (
            <li key={a.id} className="rounded-md border px-3 py-2 text-sm"><div className={a.type === 'note' ? 'whitespace-pre-wrap' : ''}>{a.text}</div>
              <div className="mt-0.5 text-xs text-muted-foreground capitalize">{a.type} · {new Date(a.created_at.replace(' ', 'T') + 'Z').toLocaleString()}</div></li>))}
          {data.activities.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
        </ol>
        </div></Tile>
    </div>
  )
}
