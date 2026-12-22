import { useState } from 'react'
import { cn } from '@/lib/utils'

/** The company's website icon, or its first letter when the site has none. */
export default function CompanyIcon({ id, name, className }: { id: number; name: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  const box = cn('size-8 shrink-0 rounded-md border bg-white', className)
  return failed ? <span aria-hidden className={cn(box, 'grid place-items-center text-sm font-semibold text-muted-foreground')}>{name.slice(0, 1).toUpperCase()}</span>
    : <img src={`/api/companies/${id}/icon`} alt="" loading="lazy" onError={() => setFailed(true)} className={cn(box, 'object-contain p-0.5')} />
}
