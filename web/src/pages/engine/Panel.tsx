import { cn } from '@/lib/utils'

export function Panel({ title, aside, className, children }: { title: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('rounded-lg border bg-card', className)}>
      <header className="flex items-center gap-2.5 border-b px-4 py-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </header>
      <div className="p-3">{children}</div>
    </section>
  )
}
const TONES = { green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-800', red: 'bg-red-50 text-red-700', blue: 'bg-blue-50 text-blue-700', grey: 'bg-muted text-muted-foreground' }
export const Chip = ({ tone = 'grey', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => (
  <span className={cn('inline-block shrink-0 rounded px-1.5 py-0.5 text-xs font-medium', TONES[tone])}>{children}</span>
)
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-2 py-8 text-center text-sm text-muted-foreground">{children}</p>
