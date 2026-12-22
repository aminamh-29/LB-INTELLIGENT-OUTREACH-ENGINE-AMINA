import { useEffect, useState } from 'react'
import { Radar } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Tells every logo on screen, and the browser tab, that the file changed. */
export const logoChanged = () => dispatchEvent(new Event('logo'))

export function useLogo() {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    const load = () => {
      const url = `/brand/logo?v=${Date.now()}`, img = new Image()
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
      const set = (ok: boolean) => { setSrc(ok ? url : null); if (link) { link.removeAttribute('type'); link.href = ok ? url : '/favicon.svg' } }
      img.onload = () => set(true); img.onerror = () => set(false); img.src = url
    }
    load(); addEventListener('logo', load)
    return () => removeEventListener('logo', load)
  }, [])
  return src
}

export default function Logo({ className }: { className?: string }) {
  const src = useLogo()
  return src ? <img src={src} alt="" className={cn('size-8 rounded-lg bg-white object-contain p-0.5', className)} />
    : <span className={cn('grid size-8 place-items-center rounded-lg bg-[var(--brand)] text-white', className)}><Radar className="size-[18px]" /></span>
}
