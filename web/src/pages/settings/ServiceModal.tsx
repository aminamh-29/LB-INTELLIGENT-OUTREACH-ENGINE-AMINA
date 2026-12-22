import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { record, type Capability, type CaseStudy } from '@/lib/engine'
import { cn } from '@/lib/utils'

const FIELDS = [
  { k: 'description', label: 'Problem it solves', hint: 'Orders are confirmed by hand over chat and details get lost', required: true, wide: true },
  { k: 'outcome', label: 'Result for the client', hint: 'Faster confirmations and fewer wrong orders', required: true, wide: true },
  { k: 'includes', label: 'What you actually deliver', hint: 'Order forms, automatic confirmations, a status dashboard', wide: true },
  { k: 'best_for', label: 'Best suited to', hint: 'Online shops and made-to-order businesses, 5 to 50 staff' },
  { k: 'signals', label: 'Signs on a website that they need it', hint: '“Message us to order”, long manual enquiry forms' },
  { k: 'avoid', label: 'Never claim', hint: 'Guaranteed savings, fixed delivery dates', wide: true },
  { k: 'approved_claims', label: 'Claims you can stand behind', hint: 'Set up in under two weeks for a single order form', wide: true },
] as const

/** Mounted only while open, so it always starts from the entry being edited. */
export default function ServiceModal({ service, studies, isNew, onClose, onSave, onRemove }: { studies: CaseStudy[]; service: Capability; isNew: boolean; onClose: () => void; onSave: (c: Capability) => Promise<void>; onRemove: () => void }) {
  const [f, setF] = useState(service), [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await onSave(f) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto p-5 sm:max-w-2xl">
        <DialogHeader><DialogTitle>{isNew ? 'Add a service' : 'Edit service'}</DialogTitle>
          <DialogDescription>The more you say here, the more specific the emails can be. The grey text shows the kind of detail that helps.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <label className="grid gap-1.5 text-[13px] font-medium sm:col-span-2">Service name<Input autoFocus required maxLength={100} className="font-normal" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          {FIELDS.map((x) => (
            <label key={x.k} className={cn('grid content-start gap-1.5 text-[13px] font-medium', 'wide' in x && 'sm:col-span-2')}>
              <span>{x.label}{!('required' in x) && <span className="font-normal text-muted-foreground"> (optional)</span>}</span>
              <Textarea rows={2} maxLength={400} required={'required' in x} className="font-normal" placeholder={x.hint} value={f[x.k] ?? ''} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />
            </label>))}
          {studies.length > 0 && <fieldset className="grid gap-1.5 sm:col-span-2"><legend className="mb-1.5 text-[13px] font-medium">Case studies that support it <span className="font-normal text-muted-foreground">(none ticked means any)</span></legend>
            {studies.map((s) => <label key={s.id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.proof_ids?.includes(s.id) ?? false} onChange={(e) => setF({ ...f, proof_ids: e.target.checked ? [...(f.proof_ids ?? []), s.id] : (f.proof_ids ?? []).filter((x) => x !== s.id) })} />{s.claim || s.id}</label>)}</fieldset>}
          {!isNew && <p className="text-xs text-muted-foreground sm:col-span-2">{record(f)}</p>}
          <label className="flex items-center gap-2.5 text-sm sm:col-span-2"><Switch checked={f.status === 'active'} onCheckedChange={(v) => setF({ ...f, status: v ? 'active' : 'proposed' })} />We really offer this, so emails may mention it</label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            {!isNew && <Button type="button" variant="ghost" className="text-destructive" onClick={onRemove}>Remove service</Button>}
            <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{isNew ? 'Add service' : 'Save service'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
