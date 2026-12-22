import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Bold, BookmarkPlus, Check, Italic, Link as LinkIcon, List, Loader2, Quote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Pick } from '@/components/Pick'
import { useConfirm } from '@/components/Confirm'
import EmailPreview from '@/components/EmailPreview'
import { api, type Channel } from '@/lib/api'
import { usePoll } from '@/lib/hooks'

type Tpl = { id: number; name: string }
type Props = {
  leadId?: number; channel: Channel; subject: string; body: string
  onChange: (subject: string, body: string) => void
  saved: { subject: string; body: string }
  onSave: (subject: string, body: string) => Promise<void>
  readOnly?: boolean
}

export default function EmailEditor({ leadId, channel, subject, body, onChange: onChangeProp, saved, onSave, readOnly }: Props) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const touched = useRef(false) // autosave only ever runs after a person edited something here
  const onChange = (s: string, b: string) => { touched.current = true; onChangeProp(s, b) }
  const confirm = useConfirm()
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle'), [name, setName] = useState(''), [open, setOpen] = useState(false)
  const { data: templates, reload: reloadTpl } = usePoll(() => api<Tpl[]>('/templates'), [])
  const dirty = subject !== saved.subject || body !== saved.body
  const isEmail = channel === 'email'

  // autosave 1.2s after the last keystroke
  useEffect(() => {
    if (!dirty || readOnly || !touched.current) return
    if (!body.trim()) { setStatus('error'); return } // never autosave an empty message
    setStatus('idle')
    const t = setTimeout(async () => {
      setStatus('saving')
      try { await onSave(subject, body); touched.current = false; setStatus('saved') } catch { setStatus('error') }
    }, 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, body])

  const edit = (fn: (v: string, a: number, b: number) => { text: string; from: number; to: number }) => {
    const el = ta.current; if (!el) return
    const r = fn(el.value, el.selectionStart, el.selectionEnd)
    onChange(subject, r.text)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.from, r.to) })
  }
  const wrap = (before: string, after: string, ph: string) => edit((v, a, b) => { const sel = v.slice(a, b) || ph; return { text: v.slice(0, a) + before + sel + after + v.slice(b), from: a + before.length, to: a + before.length + sel.length } })
  const prefix = (p: string) => edit((v, a, b) => {
    const start = v.lastIndexOf('\n', a - 1) + 1, block = v.slice(start, b).split('\n').map((l) => p + l).join('\n')
    return { text: v.slice(0, start) + block + v.slice(b), from: start, to: start + block.length }
  })
  const key = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return
    const k = e.key.toLowerCase()
    if (k === 'b') { e.preventDefault(); wrap('**', '**', 'bold text') }
    else if (k === 'i') { e.preventDefault(); wrap('*', '*', 'italic text') }
    else if (k === 'k') { e.preventDefault(); wrap('[', '](https://)', 'link text') }
  }
  const applyTemplate = async (id: string) => {
    if (!leadId) return
    if (body.trim() && !(await confirm({ title: 'Replace the draft with this template?', description: 'Your current subject and text are replaced. Placeholders like the contact name and finding are filled in from the research.', confirmText: 'Use template', destructive: true }))) return
    try { const r = await api<{ subject: string; body: string }>(`/leads/${leadId}/apply-template`, { body: { template_id: Number(id) } }); onChange(r.subject, r.body); toast.success('Template applied') } catch (e) { toast.error((e as Error).message) }
  }
  const saveTemplate = async () => {
    try { await api('/templates', { body: { name, subject, body } }); toast.success('Template saved'); setOpen(false); setName(''); reloadTpl() } catch (e) { toast.error((e as Error).message) }
  }

  const tool = (label: string, Icon: typeof Bold, onClick: () => void) => <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={label} title={label} onClick={onClick}><Icon /></Button>
  const state = status === 'saving' ? <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" />Saving</span>
    : dirty ? <span>{!body.trim() ? 'The message is empty. It is not saved until you write something' : status === 'error' ? 'Could not save. Retrying on next edit' : 'Unsaved edits'}</span> : <span className="flex items-center gap-1 text-emerald-600"><Check className="size-3" />Draft saved</span>

  if (!isEmail) return (
    <div className="grid gap-1.5">
      <Textarea rows={channel === 'call' ? 9 : 5} value={body} disabled={readOnly} onChange={(e) => onChange(subject, e.target.value)} className="text-sm" />
      {!readOnly && <span className="text-xs text-muted-foreground">{state}</span>}
    </div>)

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="grid content-start gap-2">
        <Input value={subject} disabled={readOnly} onChange={(e) => onChange(e.target.value, body)} placeholder="Subject" aria-label="Subject" className="font-medium" />
        {!readOnly && (
          <div className="flex items-center gap-0.5 rounded-lg border bg-muted/40 p-1">
            {tool('Bold (Ctrl+B)', Bold, () => wrap('**', '**', 'bold text'))}
            {tool('Italic (Ctrl+I)', Italic, () => wrap('*', '*', 'italic text'))}
            {tool('Link (Ctrl+K)', LinkIcon, () => wrap('[', '](https://)', 'link text'))}
            {tool('Bulleted list', List, () => prefix('- '))}
            {tool('Quote', Quote, () => prefix('> '))}
            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1">
              {leadId && <Pick className="h-8 w-full min-w-0 max-w-40 text-xs" value="" onChange={applyTemplate} options={[{ value: '', label: 'Use a template...' }, ...(templates ?? []).map((t) => ({ value: String(t.id), label: t.name }))]} />}
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger render={<Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Save as template" title="Save as template" />}><BookmarkPlus /></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Save as template</DialogTitle><DialogDescription>Reuse this email for other leads. Use placeholders {'{{first_name}}'}, {'{{company}}'}, {'{{finding}}'}, {'{{service}}'} and {'{{sender}}'} to personalise it.</DialogDescription></DialogHeader>
                  <Input placeholder="Template name" value={name} onChange={(e) => setName(e.target.value)} />
                  <DialogFooter><Button disabled={!name.trim()} onClick={saveTemplate}>Save template</Button></DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>)}
        <Textarea ref={ta} rows={16} value={body} disabled={readOnly} onChange={(e) => onChange(subject, e.target.value)} onKeyDown={key} className="font-mono text-[13px] leading-relaxed" aria-label="Email body in Markdown" />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Markdown: **bold**, *italic*, [link](https://), - list, &gt; quote</span>
          {!readOnly && state}
        </div>
      </div>
      <EmailPreview leadId={leadId} subject={subject} body={body} title="Preview as the recipient sees it" />
    </div>
  )
}
