import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Persona } from '@/lib/engine'
import { Section } from './parts'

export default function Personas({ list, onChange }: { list: Persona[]; onChange: (l: Persona[]) => void }) {
  const set = (i: number, patch: Partial<Persona>) => onChange(list.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  return (
    <Section title="Decision-makers" hint="Who an email can be written for, and what each one cares about. New research uses this."
      action={<Button variant="outline" disabled={list.length >= 20} onClick={() => onChange([...list, { name: '', priority: '' }])}><Plus />Add role</Button>}>
      {list.map((p, i) => (
        <div key={i} className="grid gap-2 px-4 py-3 sm:grid-cols-[220px_minmax(0,1fr)_auto] sm:px-5">
          <Input aria-label="Role name" placeholder="Role, e.g. Head of Operations" value={p.name} onChange={(e) => set(i, { name: e.target.value })} />
          <Input aria-label={`What ${p.name || 'this role'} cares about`} placeholder="What they care about" value={p.priority} onChange={(e) => set(i, { priority: e.target.value })} />
          <Button size="icon" variant="ghost" aria-label={`Remove ${p.name || 'role'}`} disabled={list.length === 1} onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>))}
    </Section>
  )
}
