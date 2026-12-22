import { Input } from '@/components/ui/input'
import type { Thresholds } from '@/lib/engine'
import { Row, Section } from './parts'

const LIMITS: [keyof Thresholds, string, string, number, number][] = [
  ['approve_score', 'Score needed to approve', 'Out of 100. A draft with a failed check is refused whatever it scores.', 70, 100],
  ['eligible_score', 'Score for an opportunity', 'Out of 100. Weaker opportunities get no email.', 50, 100],
  ['min_evidence', 'Evidence rating needed', 'Out of 5.', 1, 5],
  ['min_fit', 'Service fit rating needed', 'Out of 5.', 1, 5],
]

export default function Limits({ value, onChange }: { value: Thresholds; onChange: (t: Thresholds) => void }) {
  return (
    <Section title="Score limits" hint="These apply to drafts written or rechecked after you save.">
      {LIMITS.map(([k, label, help, min, max]) => (
        <Row key={k} label={label} help={help} htmlFor={k}>
          <div className="flex items-center gap-2"><Input id={k} type="number" min={min} max={max} className="w-24" value={value[k]} onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })} /><span className="text-xs text-muted-foreground">{min} to {max}</span></div>
        </Row>))}
    </Section>
  )
}
