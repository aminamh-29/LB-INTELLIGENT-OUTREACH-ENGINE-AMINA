import { useState } from 'react'
import { canWork } from '@/lib/perms'
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { toast } from 'sonner'
import { Flame, GripVertical, Mail, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Pick } from '@/components/Pick'
import { useConfirm } from '@/components/Confirm'
import { api, STAGES, STAGE_LABEL, type CrmLead } from '@/lib/api'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'

const PIPE = ['new', 'researched', 'contacted', 'engaged', 'qualified', 'proposal', 'customer', 'lost'] as const
const TINT: Record<string, string> = { new: 'bg-slate-100', researched: 'bg-sky-50', contacted: 'bg-indigo-50', engaged: 'bg-violet-50', qualified: 'bg-amber-50', proposal: 'bg-orange-50', customer: 'bg-emerald-50', lost: 'bg-rose-50' }

function CardBody({ l }: { l: CrmLead }) {
  return (<>
    <div className="flex items-center gap-1.5 text-sm font-medium"><span className="truncate">{l.company || l.domain}</span>{l.warm ? <Flame className="size-3.5 shrink-0 text-orange-500" /> : null}</div>
    <div className="grid gap-0.5 text-xs text-muted-foreground">
      {l.contact_email ? <span className="flex items-center gap-1 truncate"><Mail className="size-3 shrink-0" />{l.contact_email}</span> : null}
      {l.contact_phone ? <span className="flex items-center gap-1"><Phone className="size-3 shrink-0" />{l.contact_phone}</span> : null}
      {!l.contact_email && !l.contact_phone && <span className="italic">No contact found yet</span>}
    </div>
  </>)
}

function LeadCard({ l, stage, onMove }: { l: CrmLead; stage: string; onMove: (id: number, to: string) => void }) {
  const locked = stage === 'customer'
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: l.id, disabled: locked || !canWork() })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={() => navigate(`/company/${l.id}`)}
      className={cn('grid gap-1.5 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-shadow hover:shadow-md', locked ? 'cursor-pointer' : 'cursor-grab touch-none active:cursor-grabbing', isDragging && 'opacity-30')}>
      <div className="flex items-start gap-1">{!locked && <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50" aria-hidden />}<div className="grid min-w-0 flex-1 gap-1.5"><CardBody l={l} /></div></div>
      <div className="flex items-center justify-between pt-0.5" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        {l.fit_score != null ? <span className="text-xs text-muted-foreground">Fit {l.fit_score}</span> : <span />}
        {!locked && <Pick className="h-7 w-28 text-xs" value={stage} onChange={(v) => onMove(l.id, v)} options={STAGES.filter((s) => s !== 'customer' && s !== 'unsubscribed').map((s) => ({ value: s, label: STAGE_LABEL[s] }))} />}
      </div>
    </div>
  )
}

function Column({ stage, items, onMove }: { stage: string; items: CrmLead[]; onMove: (id: number, to: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage })
  return (
    <div ref={setNodeRef} className={cn('flex w-64 shrink-0 flex-col rounded-lg p-2 transition-colors', TINT[stage], isOver && 'ring-2 ring-primary/60')}>
      <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">{STAGE_LABEL[stage]}<span className="rounded-full bg-background px-2 text-xs font-normal">{items.length}</span></div>
      <div className="grid min-h-24 content-start gap-2">
        {items.map((l) => <LeadCard key={l.id} l={l} stage={stage} onMove={onMove} />)}
        {items.length === 0 && <p className={cn('rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground', isOver && 'border-primary text-foreground')}>{isOver ? 'Drop here' : 'Drag a lead here'}</p>}
      </div>
    </div>
  )
}

export default function PipelineBoard({ leads, onChanged }: { leads: CrmLead[]; onChanged: () => void }) {
  const confirm = useConfirm()
  const [moved, setMoved] = useState<Record<number, string>>({}), [active, setActive] = useState<CrmLead | null>(null)
  const [convert, setConvert] = useState<CrmLead | null>(null), [plan, setPlan] = useState(''), [value, setValue] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor))
  const stageOf = (l: CrmLead) => moved[l.id] ?? l.stage

  const move = async (id: number, to: string) => {
    const lead = leads.find((l) => l.id === id)
    if (!lead || stageOf(lead) === to) return
    if (to === 'customer') { setConvert(lead); return }
    if (to === 'lost' && !(await confirm({ title: `Mark ${lead.company || lead.domain} as lost?`, description: 'Lost leads stay in the CRM but drop out of the active pipeline. You can drag them back any time.', confirmText: 'Mark as lost', destructive: true }))) return
    setMoved((m) => ({ ...m, [id]: to }))                      // move instantly, then confirm with the server
    try { await api(`/leads/${id}/stage`, { body: { stage: to } }); onChanged() }
    catch (e) { toast.error((e as Error).message) }
    finally { setMoved((m) => { const { [id]: _drop, ...rest } = m; return rest }) }
  }
  const end = (e: DragEndEvent) => { setActive(null); if (e.over) move(Number(e.active.id), String(e.over.id)) }
  const start = (e: DragStartEvent) => setActive(leads.find((l) => l.id === Number(e.active.id)) ?? null)

  return (
    <>
      <DndContext sensors={sensors} onDragStart={start} onDragEnd={end} onDragCancel={() => setActive(null)}>
        <div className="flex gap-3 overflow-x-auto pb-3">
          {PIPE.map((st) => <Column key={st} stage={st} items={leads.filter((l) => stageOf(l) === st)} onMove={move} />)}
        </div>
        <DragOverlay dropAnimation={{ duration: 160, easing: 'ease-out' }}>
          {active && <div className="grid w-64 gap-1.5 rounded-lg border bg-card p-3 shadow-xl ring-1 ring-primary/30"><CardBody l={active} /></div>}
        </DragOverlay>
      </DndContext>
      <p className="text-xs text-muted-foreground">Drag a card to change its stage, or use the stage menu on the card. Dropping on Customer creates the customer record.</p>

      <Dialog open={!!convert} onOpenChange={(o) => !o && setConvert(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Convert {convert?.company || convert?.domain} to a customer</DialogTitle>
            <DialogDescription>Saves them in Customers, stops outreach, and flags any other leads from this domain as warm.</DialogDescription></DialogHeader>
          <div className="grid gap-3"><Input placeholder="Plan (e.g. Standard SEO)" value={plan} onChange={(e) => setPlan(e.target.value)} /><Input placeholder="Value (e.g. Rs. 6,999 / month)" value={value} onChange={(e) => setValue(e.target.value)} /></div>
          <DialogFooter><Button variant="outline" onClick={() => setConvert(null)}>Cancel</Button>
            <Button onClick={async () => { try { await api(`/leads/${convert!.id}/convert`, { body: { plan, value } }); toast.success('Customer saved'); setConvert(null); setPlan(''); setValue(''); onChanged() } catch (e) { toast.error((e as Error).message) } }}>Convert</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
