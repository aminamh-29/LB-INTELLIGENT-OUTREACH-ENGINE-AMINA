import { useState } from 'react'
import { canWork } from '@/lib/perms'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useConfirm } from '@/components/Confirm'
import { api, type Customer } from '@/lib/api'
import { usePoll } from '@/lib/hooks'

function AddCustomer({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false), [f, setF] = useState({ name: '', website: '', contact_name: '', email: '', phone: '', plan: '', value: '' })
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {canWork() && <DialogTrigger render={<Button />}><Plus />Add client</DialogTrigger>}
      <DialogContent>
        <DialogHeader><DialogTitle>Add a client</DialogTitle><DialogDescription>Companies you already work with.</DialogDescription></DialogHeader>
        <div className="grid gap-3"><Input placeholder="Company name" value={f.name} onChange={set('name')} /><Input placeholder="Website" value={f.website} onChange={set('website')} />
          <Input placeholder="Contact name" value={f.contact_name} onChange={set('contact_name')} /><Input placeholder="Email" value={f.email} onChange={set('email')} /><Input placeholder="Phone" value={f.phone} onChange={set('phone')} />
          <Input placeholder="Plan" value={f.plan} onChange={set('plan')} /><Input placeholder="Value (e.g. Rs. 6,999 / month)" value={f.value} onChange={set('value')} /></div>
        <DialogFooter><Button onClick={async () => { try { await api('/customers/new', { body: f }); toast.success('Client saved'); setOpen(false); onDone() } catch (e) { toast.error((e as Error).message) } }}>Save client</Button></DialogFooter>
      </DialogContent>
    </Dialog>)
}

export default function Clients() {
  const confirm = useConfirm()
  const { data: customers, reload } = usePoll(() => api<Customer[]>('/customers'), [])
  return (
    <div className="grid gap-3">
      <div className="flex gap-2"><AddCustomer onDone={reload} /><a className={buttonVariants({ variant: 'outline' })} href="/api/crm/export.csv?type=customers">Export clients</a></div>
          <div className="overflow-hidden rounded-lg border bg-card"><Table>
            <TableHeader><TableRow><TableHead className="pl-4">Client</TableHead><TableHead>Contact</TableHead><TableHead>Plan</TableHead><TableHead>Since</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
            <TableBody>
              {(customers ?? []).length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">No clients yet. Add one here, or convert a company from its Details tab.</TableCell></TableRow>}
              {(customers ?? []).map((c) => (
                <TableRow key={c.id}>
                  <TableCell><div className="font-medium">{c.name || c.domain || c.email}</div><div className="text-xs text-muted-foreground">{c.domain}</div></TableCell>
                  <TableCell className="text-sm">{c.contact_name && <div>{c.contact_name}</div>}<div className="text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(' · ') || '—'}</div></TableCell>
                  <TableCell className="text-sm">{c.plan || '—'}{c.value && <div className="text-xs text-muted-foreground">{c.value}</div>}</TableCell>
                  <TableCell className="text-sm">{c.since || '—'}</TableCell>
                  <TableCell>{canWork() && <Button size="icon" variant="ghost" aria-label="Remove client" onClick={async () => { if (await confirm({ title: `Remove ${c.name || c.domain || c.email}?`, destructive: true, confirmText: 'Remove client', description: 'They will no longer be flagged as warm when they appear as leads. The lead record and its history are kept.' })) { try { await api(`/customers/${c.id}`, { method: 'DELETE' }); toast.success('Client removed'); reload() } catch (e) { toast.error((e as Error).message) } } }}><Trash2 /></Button>}</TableCell>
                </TableRow>))}
            </TableBody></Table></div>
    </div>
  )
}
