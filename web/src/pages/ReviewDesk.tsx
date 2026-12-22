import { useEffect, useRef, useState } from 'react'
import { Inbox, Link2, Mail, MessageCircle, Phone } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import type { Touch } from '@/lib/api'
import { cn } from '@/lib/utils'
import { canApprove } from '@/lib/perms'
import TouchCard from './TouchCard'

const ICON = { email: Mail, whatsapp: MessageCircle, linkedin: Link2, call: Phone }
const CASE: Record<string, string> = { initial: 'First email', ignored: 'No reply', opened: 'Opened', clicked: 'Clicked' }
const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || e.metaKey || e.ctrlKey || e.altKey }

export default function ReviewDesk({ items, smtp, onChange, empty }: { items: Touch[]; smtp: boolean; onChange: () => void; empty: string }) {
  const [sel, setSel] = useState<number | null>(null)
  const lastIdx = useRef(0)
  const idx = items.findIndex((i) => i.id === sel)
  const current = idx >= 0 ? items[idx] : items[Math.min(lastIdx.current, items.length - 1)]

  useEffect(() => { if (idx >= 0) lastIdx.current = idx }, [idx])
  useEffect(() => { if (current && current.id !== sel) setSel(current.id) }, [current, sel])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (typing(e) || !items.length) return
      const i = Math.max(0, items.findIndex((x) => x.id === sel))
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setSel(items[Math.min(i + 1, items.length - 1)].id) }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setSel(items[Math.max(i - 1, 0)].id) }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [items, sel])

  if (!items.length) return <Card><CardContent className="grid place-items-center gap-2 py-16 text-center"><Inbox className="size-7 text-muted-foreground" /><p className="text-sm text-muted-foreground">{empty}</p></CardContent></Card>
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="grid gap-2 lg:sticky lg:top-6">
        <Card className="max-h-[70vh] gap-0 overflow-y-auto p-1.5">
          {items.map((t) => {
            const Icon = ICON[t.channel], on = t.id === current?.id
            return (
              <button key={t.id} onClick={() => setSel(t.id)} aria-current={on}
                className={cn('relative grid gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted', on && 'bg-muted')}>
                {on && <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-r bg-[var(--brand)]" />}
                <span className="truncate text-sm font-medium">{t.company || t.domain}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3" />Attempt {t.step} · {CASE[t.case_type] ?? t.case_type}</span>
                {t.subject && <span className="truncate text-xs text-muted-foreground">{t.subject}</span>}
              </button>)
          })}
        </Card>
        <p className="px-1 text-xs text-muted-foreground"><kbd className="rounded border bg-card px-1">J</kbd> <kbd className="rounded border bg-card px-1">K</kbd> move{canApprove() && current?.status === 'pending_approval' && <> · <kbd className="rounded border bg-card px-1">A</kbd> approve · <kbd className="rounded border bg-card px-1">R</kbd> reject</>}</p>
      </div>
      {current && <TouchCard key={current.id} t={current} smtp={smtp} onChange={onChange} showLead shortcuts />}
    </div>
  )
}
