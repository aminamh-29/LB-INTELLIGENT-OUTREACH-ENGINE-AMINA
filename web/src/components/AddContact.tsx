import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { canWork } from '@/lib/perms'

/** One field and one button. The first email or phone added becomes the one used for sending. */
export default function AddContact({ leadId, type, onSaved }: { leadId: number; type: 'email' | 'phone'; onSaved: () => void }) {
  const [value, setValue] = useState(''), [busy, setBusy] = useState(false)
  const email = type === 'email'
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await api(`/leads/${leadId}/contacts`, { body: { type, value } }); setValue(''); toast.success(email ? 'Email saved' : 'Phone saved'); onSaved() }
    catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  if (!canWork()) return null
  return (
    <form onSubmit={save} className="flex gap-2">
      <Input required type={email ? 'email' : 'tel'} aria-label={email ? 'Email address' : 'Phone number'} placeholder={email ? 'name@company.com' : 'Phone with country code'} className="bg-card" value={value} onChange={(e) => setValue(e.target.value)} />
      <Button type="submit" disabled={busy || !value.trim()}>Add</Button>
    </form>
  )
}
