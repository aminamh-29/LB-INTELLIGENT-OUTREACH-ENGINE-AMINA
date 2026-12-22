import { useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="min-w-0"><h2 className="text-[15px] font-semibold">{title}</h2>{hint && <p className="max-w-[65ch] text-sm text-muted-foreground">{hint}</p>}</div>
        {action}
      </header>
      <div className="divide-y">{children}</div>
    </section>
  )
}

/** Label and help on the left, control on the right. Stacks on narrow screens. */
export function Row({ label, help, htmlFor, children }: { label: string; help?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 px-4 py-4 sm:px-5 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6">
      <div><Label htmlFor={htmlFor}>{label}</Label>{help && <p className="mt-1 text-xs text-muted-foreground">{help}</p>}</div>
      <div className="min-w-0 max-w-xl">{children}</div>
    </div>
  )
}

/** One entry of a list that may grow long: a summary line that opens to edit. */
export function Item({ name, summary, on, onToggle, onRemove, startOpen, children }: { name: string; summary: string; on: boolean; onToggle: (v: boolean) => void; onRemove: () => void; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!startOpen)
  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <Switch checked={on} onCheckedChange={onToggle} aria-label={`Approve ${name || 'new entry'}`} />
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="min-w-0 flex-1"><span className={cn('block truncate text-sm font-medium', !on && 'text-muted-foreground')}>{name || 'Untitled'}</span><span className="block truncate text-xs text-muted-foreground">{summary}</span></span>
          <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      {open && <div className="page-in grid gap-3 bg-muted/40 px-4 py-4 sm:grid-cols-2 sm:px-5">{children}
        <Button type="button" variant="ghost" size="sm" className="w-fit text-destructive sm:col-span-2" onClick={onRemove}><Trash2 />Remove</Button></div>}
    </div>
  )
}

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <label className={cn('grid gap-1.5 text-[13px] font-medium', wide && 'sm:col-span-2')}>{label}{children}</label>
}
