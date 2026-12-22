import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const COLORS = [['#1A56DB', 'Blue'], ['#0F1E3D', 'Navy'], ['#0F766E', 'Teal'], ['#15803D', 'Green'], ['#B45309', 'Amber'], ['#BE123C', 'Rose'], ['#6D28D9', 'Violet']] as const
type Design = { id: string; name: string; note: string }

/** Each thumbnail is the real renderer, scaled down, so it matches what gets sent. */
function Thumb({ design, color, body }: { design: string; color: string; body: string }) {
  const [html, setHtml] = useState('')
  useEffect(() => {
    const t = setTimeout(() => api<{ html: string }>('/email/preview', { body: { subject: 'Preview', body, brand: { design, accent: color } } }).then((r) => setHtml(r.html)).catch(() => setHtml('')), 250)
    return () => clearTimeout(t)
  }, [design, color, body])
  return <div className="pointer-events-none relative h-44 overflow-hidden border-b bg-white" aria-hidden>
    <iframe tabIndex={-1} title="" sandbox="" srcDoc={html} className="absolute left-0 top-0 h-[400px] w-[227.3%] origin-top-left scale-[0.44] border-0" /></div>
}

export default function Designs({ design, color, body, onDesign, onColor }: { design: string; color: string; body: string; onDesign: (v: string) => void; onColor: (v: string) => void }) {
  const [list, setList] = useState<Design[]>([])
  useEffect(() => { api<Design[]>('/email/designs').then(setList).catch(() => setList([])) }, [])
  return (
    <>
      <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3" role="radiogroup" aria-label="Email design">
        {list.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={design === d.id} onClick={() => onDesign(d.id)}
            className={cn('overflow-hidden rounded-lg border text-left transition-shadow hover:shadow-md', design === d.id && 'border-primary ring-2 ring-primary')}>
            <Thumb design={d.id} color={color} body={body} />
            <span className="flex items-start gap-2 px-3 py-2.5"><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{d.name}</span><span className="block text-xs text-muted-foreground">{d.note}</span></span>
              {design === d.id && <Check className="size-4 shrink-0 text-primary" />}</span>
          </button>))}
      </div>
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-4 sm:px-5" role="radiogroup" aria-label="Accent colour">
        <span className="mr-2 text-sm font-medium">Colour</span>
        {COLORS.map(([c, name]) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={name} title={name} onClick={() => onColor(c)}
            className={cn('grid size-7 place-items-center rounded-full text-white', color === c && 'ring-2 ring-foreground ring-offset-2')} style={{ background: c }}>{color === c && <Check className="size-3.5" />}</button>))}
      </div>
    </>
  )
}
