import { cn } from '@/lib/utils'

/** One box of a bento grid. Set its size with `className` (column and row spans). */
export default function Tile({ title, aside, className, children }: { title?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('journey-step min-w-0 rounded-xl border bg-card p-4', className)}>
      {(title || aside) && <header className="mb-3 flex items-center justify-between gap-2"><h3 className="text-xs text-muted-foreground">{title}</h3>{aside}</header>}
      {children}
    </section>
  )
}
