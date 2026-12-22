import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import Logo, { logoChanged, useLogo } from '@/components/Logo'
import { api } from '@/lib/api'
import { Row } from './parts'

export default function LogoRow() {
  const src = useLogo(), file = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await fn(); logoChanged(); toast.success(done) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const upload = (f?: File) => {
    if (!f) return
    const body = new FormData(); body.append('file', f)
    run(async () => {
      const r = await fetch('/api/brand/logo', { method: 'POST', body, credentials: 'same-origin' })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Upload failed')
    }, 'Logo saved')
  }
  return (
    <Row label="Logo" help="Shown in this app, the browser tab and the top of emails. PNG, JPG, GIF or ICO, up to 512 KB.">
      <div className="grid gap-3">
        <div className="flex items-center gap-3" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files[0]) }}>
          <Logo className="size-14 border" />
          <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/x-icon,.ico" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => file.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}Upload image</Button>
          {src && <Button type="button" variant="ghost" disabled={busy} onClick={() => run(() => api('/brand/logo', { method: 'DELETE' }), 'Logo removed')}>Remove</Button>}
        </div>
        <div className="flex gap-2"><Input aria-label="Your website address" placeholder="Or take the icon from your website" value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="button" variant="outline" disabled={busy || !url.trim()} onClick={() => run(async () => { await api('/brand/logo/website', { body: { url } }); setUrl('') }, 'Icon taken from your website')}>Use icon</Button></div>
      </div>
    </Row>
  )
}
