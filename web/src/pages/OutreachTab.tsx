import { useState } from 'react'
import { toast } from 'sonner'
import { CirclePause, CirclePlay, Loader2, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Pick } from '@/components/Pick'
import { api, type Lead, type Providers, type Touch } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import TouchCard from './TouchCard'
import { canWork } from '@/lib/perms'
import Tile from '@/components/Tile'

const STATE: Record<string, string> = { none: 'Not started: approve the first email', active: 'Active', paused: 'Paused', replied: 'Replied: a human takes over', unsubscribed: 'Unsubscribed: never email again', bounced: 'Bounced', completed: 'Sequence complete' }

export default function OutreachTab({ lead, onLead }: { lead: Lead; onLead: () => void }) {
  const { data, reload } = usePoll(() => api<{ touches: Touch[]; state: string; contact_phone: string; whatsappAllowed: boolean }>(`/leads/${lead.id}/touches`), [lead.id])
  const { data: cfg } = usePoll(() => api<{ providers: Providers }>('/settings'), [])
  const [channel, setChannel] = useState('auto'), [busy, setBusy] = useState(false), [phone, setPhone] = useState<string | null>(null)
  if (!data) return null
  const stopped = ['replied', 'unsubscribed', 'bounced'].includes(data.state)
  const plan = async () => {
    setBusy(true)
    try { await api(`/leads/${lead.id}/plan-next`, { body: channel === 'auto' ? {} : { channel } }); toast.success('Next attempt drafted. Review it below.'); reload() }
    catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const setState = async (state: string) => { await api(`/leads/${lead.id}/outreach-state`, { body: { state } }); reload() }
  const touches = data.touches.map((t) => ({ ...t, contact_phone: lead.contact_phone, contact_email: lead.contact_email, company: lead.company }))
  return (
    <div className="grid gap-3 md:grid-cols-6">
      <Tile title="Sending status" className="md:col-span-2">
        <Badge variant={stopped ? 'destructive' : 'secondary'}>{STATE[data.state] ?? data.state}</Badge>
        {canWork() && !stopped && data.touches.length > 0 && <div className="mt-3">{data.state === 'active' ? <Button variant="outline" size="sm" onClick={() => setState('paused')}><CirclePause />Pause</Button> : <Button variant="outline" size="sm" onClick={() => setState('active')}><CirclePlay />Resume</Button>}</div>}
      </Tile>
      {canWork() && <><Tile title="Next attempt" className="md:col-span-2">
        {!stopped && data.touches.length > 0 ? <div className="grid gap-2">
          <Pick className="w-full" value={channel} onChange={setChannel} options={[{ value: 'auto', label: 'Next channel: per plan' }, { value: 'email', label: 'Email' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'linkedin', label: 'LinkedIn' }, { value: 'call', label: 'Call script' }]} />
          <Button variant="outline" disabled={busy} onClick={plan}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}Plan next attempt</Button></div>
          : <p className="text-sm text-muted-foreground">{stopped ? 'No more attempts.' : 'Available after the first email.'}</p>}
      </Tile>
      <Tile title="Phone for WhatsApp and calls" className="md:col-span-2">
        <div className="flex gap-2"><Input placeholder="With country code" value={phone ?? lead.contact_phone ?? ''} onChange={(e) => setPhone(e.target.value)} />
          <Button variant="outline" onClick={async () => { try { await api(`/leads/${lead.id}`, { method: 'PATCH', body: { contact_phone: phone ?? lead.contact_phone } }); toast.success('Saved'); reload() } catch (e) { toast.error((e as Error).message) } }}>Save</Button></div>
        <p className="mt-2 text-xs text-muted-foreground">{data.whatsappAllowed ? 'WhatsApp is unlocked for this company.' : 'WhatsApp unlocks after a click, or for existing clients.'}</p>
      </Tile></>}
      {touches.length === 0 && <Tile className="md:col-span-6"><p className="py-6 text-center text-sm text-muted-foreground">No attempts yet. Approve the email on the Email tab and it appears here, ready to send. Later attempts are drafted when they are due, and always wait for your approval.</p></Tile>}
      {touches.map((t) => <div key={`${t.id}-${t.status}-${t.outcome}`} className="journey-step min-w-0 rounded-xl bg-card md:col-span-6"><TouchCard t={t as Touch} smtp={!!cfg?.providers.smtp} onChange={() => { reload(); onLead() }} /></div>)}
    </div>
  )
}
