import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Persona } from '@/lib/engine'
import { Section } from './parts'
import { Chip } from '../engine/Panel'

const ICP_RULES = [
  ['Mismatch', 'red', 'A mandatory requirement or an exclusion is not met.'],
  ['Unknown', 'grey', 'A mandatory requirement cannot be confirmed. Needs manual review.'],
  ['Partial', 'amber', 'No mandatory requirement fails, but an optional one is missing or unconfirmed.'],
  ['Match', 'green', 'Every requirement is met.'],
] as const

export default function Personas({ list, onChange }: { list: Persona[]; onChange: (l: Persona[]) => void }) {
  const set = (i: number, patch: Partial<Persona>) => onChange(list.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  return (
    <div className="grid gap-4">
    <Section title="Decision-makers" hint="Who an email can be written for, and what each one cares about. New research uses this."
      action={<Button variant="outline" disabled={list.length >= 20} onClick={() => onChange([...list, { name: '', priority: '' }])}><Plus />Add role</Button>}>
      {list.map((p, i) => (
        <div key={i} className="grid gap-2 px-4 py-3 sm:grid-cols-[220px_minmax(0,1fr)_auto] sm:px-5">
          <Input aria-label="Role name" placeholder="Role, e.g. Head of Operations" value={p.name} onChange={(e) => set(i, { name: e.target.value })} />
          <Input aria-label={`What ${p.name || 'this role'} cares about`} placeholder="What they care about" value={p.priority} onChange={(e) => set(i, { priority: e.target.value })} />
          <Button size="icon" variant="ghost" aria-label={`Remove ${p.name || 'role'}`} disabled={list.length === 1} onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>))}
    </Section>
    <Section title="ICP fit rules" hint="How a company is compared with your ideal customer profile. Each requirement is marked match, mismatch or unknown.">
      {ICP_RULES.map(([fit, tone, rule]) => (
        <div key={fit} className="grid items-center gap-2 px-4 py-3 text-sm sm:grid-cols-[220px_minmax(0,1fr)] sm:px-5">
          <span><Chip tone={tone}>{fit}</Chip></span><p>{rule}</p>
        </div>))}
      <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">When you describe the ideal customer yourself, Mismatch or Unknown stops the email from being drafted. With "AI recommended", the AI proposes a profile and explains the fit. The result for each company is in the Fit box on its Research tab.</p>
    </Section>
    </div>
  )
}
