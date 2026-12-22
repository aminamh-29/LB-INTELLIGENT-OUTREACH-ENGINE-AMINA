import { Skeleton } from '@/components/ui/skeleton'

/** Placeholders shaped like the page that is coming, so nothing jumps when it arrives. */
export default function Loading({ shape = 'list' }: { shape?: 'list' | 'company' | 'form' }) {
  return (
    <div className="loading-in grid gap-4" role="status" aria-label="Loading">
      <Skeleton className="h-8 w-48" />
      {shape === 'company' && <><Skeleton className="h-4 w-72" /><Skeleton className="h-9 w-full max-w-sm" /></>}
      {shape === 'list' && <Skeleton className="h-9 w-64" />}
      <div className="grid gap-px overflow-hidden rounded-lg border bg-card">
        {[0, 1, 2, 3].map((i) => <div key={i} className="flex items-center gap-6 px-4 py-4">
          <Skeleton className={shape === 'form' ? 'h-9 w-full' : 'h-4 w-1/4'} />{shape !== 'form' && <><Skeleton className="h-4 w-1/3" /><Skeleton className="ml-auto h-4 w-20" /></>}
        </div>)}
      </div>
    </div>
  )
}
