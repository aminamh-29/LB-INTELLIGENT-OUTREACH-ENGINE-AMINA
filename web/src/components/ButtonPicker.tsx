import { buttonsOf, sameButton, type Button as Preset, type Campaign } from '@/lib/engine'
import { cn } from '@/lib/utils'

/** One-tap choice between the saved buttons. Hidden when there is nothing to choose. */
export default function ButtonPicker({ campaign, text, url, disabled, onPick }: { campaign: Campaign; text: string; url: string; disabled?: boolean; onPick: (b: Preset) => void }) {
  const list = buttonsOf(campaign).filter((b) => b.text && b.url)
  if (list.length < 2) return null
  return (
    <div role="radiogroup" aria-label="Email button" className="flex flex-wrap gap-1.5">
      {list.map((b, i) => { const on = sameButton(b, text, url); return (
        <button key={i} type="button" role="radio" aria-checked={on} title={b.url} disabled={disabled} onClick={() => !on && onPick(b)}
          className={cn('max-w-full truncate rounded-full border px-3 py-1 text-[13px]', on ? 'border-primary bg-accent font-medium text-primary' : 'bg-card hover:bg-muted')}>{b.text}</button>) })}
    </div>
  )
}
