import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { buttonsOf, sameButton, type Campaign } from '@/lib/engine'

const IDEAS = ['Book a 15-minute call', 'Discuss a use case', 'See how it works', 'Get a process review']

export default function Buttons({ campaign, onChange }: { campaign: Campaign; onChange: (patch: Partial<Campaign>) => void }) {
  const list = buttonsOf(campaign)
  const isDefault = (i: number) => sameButton(list[i], campaign.cta_text, campaign.cta_url)
  const chosen = list.findIndex((_, i) => isDefault(i))
  // the default is copied into cta_text and cta_url, which is what new research uses
  const commit = (buttons: typeof list, def: number) => onChange({ buttons, cta_text: buttons[def]?.text ?? '', cta_url: buttons[def]?.url ?? '' })
  const edit = (i: number, patch: Partial<(typeof list)[number]>) => commit(list.map((b, j) => (j === i ? { ...b, ...patch } : b)), chosen < 0 ? 0 : chosen)
  const add = (text: string) => commit([...list, { text, url: list[0]?.url ?? '' }], Math.max(chosen, 0))
  return (
    <>
      {list.map((b, i) => (
        <div key={i} className="grid items-center gap-2 px-4 py-3 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto_auto]">
          <Input aria-label={`Button ${i + 1} text`} placeholder="Button text" value={b.text} onChange={(e) => edit(i, { text: e.target.value })} />
          <Input aria-label={`Button ${i + 1} link`} type="url" placeholder="https://" value={b.url} onChange={(e) => edit(i, { url: e.target.value })} />
          <label className="flex items-center gap-1.5 text-sm"><input type="radio" name="default-button" className="size-4 accent-primary" checked={chosen === i} onChange={() => commit(list, i)} />Default</label>
          <Button variant="ghost" size="icon" aria-label={`Remove button ${i + 1}`} onClick={() => commit(list.filter((_, j) => j !== i), chosen === i ? 0 : chosen - (i < chosen ? 1 : 0))}><Trash2 /></Button>
        </div>))}
      {list.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted-foreground">No button yet. Every email needs one.</p>}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
        <Button variant="outline" onClick={() => add('')}><Plus />Add button</Button>
        {IDEAS.filter((t) => !list.some((b) => b.text === t)).map((t) => (
          <button key={t} type="button" onClick={() => add(t)} className="rounded-full border border-dashed px-3 py-1 text-[13px] text-muted-foreground hover:border-primary hover:text-primary">+ {t}</button>))}
      </div>
    </>
  )
}
