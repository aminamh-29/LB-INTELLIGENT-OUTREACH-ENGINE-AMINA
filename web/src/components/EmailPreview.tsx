import { useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'

/** Renders the draft exactly as the recipient's mail app will show it. */
export default function EmailPreview({ subject, body, brand, height = 560, title = 'Preview', leadId }: { subject: string; body: string; brand?: Record<string, unknown>; height?: number; title?: string; leadId?: number }) {
  const [html, setHtml] = useState(''), [mobile, setMobile] = useState(false), [failed, setFailed] = useState(false)
  const brandKey = JSON.stringify(brand ?? {})
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ html: string }>('/email/preview', { body: { subject, body, brand, lead_id: leadId } }).then((r) => { setHtml(r.html); setFailed(false) }).catch(() => setFailed(true))
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, body, brandKey, leadId])
  return (
    <div className="grid content-start gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        <div className="flex gap-1">
          <Button type="button" size="icon" variant={mobile ? 'ghost' : 'secondary'} aria-label="Desktop width" onClick={() => setMobile(false)}><Monitor /></Button>
          <Button type="button" size="icon" variant={mobile ? 'secondary' : 'ghost'} aria-label="Mobile width" onClick={() => setMobile(true)}><Smartphone /></Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border bg-[#f4f5f7]">
        {failed && <p className="p-3 text-xs text-destructive">Preview could not load.</p>}
        <iframe title="Email preview" sandbox="" srcDoc={html} style={{ height, width: mobile ? 390 : '100%', maxWidth: '100%' }} className="mx-auto block border-0 bg-transparent transition-[width]" />
      </div>
    </div>
  )
}
