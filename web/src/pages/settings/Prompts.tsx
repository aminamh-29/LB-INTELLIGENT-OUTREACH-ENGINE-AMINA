import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import Loading from '@/components/Loading'
import { Pick } from '@/components/Pick'
import { useConfirm } from '@/components/Confirm'
import { api } from '@/lib/api'
import { usePoll } from '@/lib/hooks'
import { Row, Section } from './parts'

type Text = { master: string; tasks: Record<string, string> }
type Version = Text & { n: number; at: string; by: string; note: string }
type Data = { current: number; versions: Version[]; built_in: Text; built_in_version: string }
const PART: [string, string][] = [['master', 'Main instructions'], ['research', 'Reading the website'], ['intelligence', 'Challenges and fit'], ['mapping', 'Matching services'], ['writing', 'Writing the email'], ['qa', 'Reviewing the email']]

export default function Prompts() {
  const confirm = useConfirm()
  const { data, reload } = usePoll(() => api<Data>('/engine/prompts'), [])
  const [part, setPart] = useState('master'), [edit, setEdit] = useState<Text | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  if (!data) return <Loading shape="form" />
  const current = data.versions.find((v) => v.n === data.current) ?? data.built_in
  const text = edit ?? { master: current.master, tasks: { ...data.built_in.tasks, ...current.tasks } }
  const value = part === 'master' ? text.master : text.tasks[part]
  const change = (v: string) => setEdit(part === 'master' ? { ...text, master: v } : { ...text, tasks: { ...text.tasks, [part]: v } })
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await fn(); setEdit(null); setNote(''); await reload(); toast.success(done) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const use = async (n: number) => {
    if (edit && !(await confirm({ title: 'Discard your edits?', description: 'Switching version replaces the text you have changed.', confirmText: 'Discard', destructive: true }))) return
    run(() => api('/engine/prompts/use', { body: { n } }), 'Version switched')
  }
  const save = async () => {
    if (await confirm({ title: 'Use these prompts from now on?', description: 'New research and rewrites follow this wording. The code checks on facts, length and links still apply. You can switch back to any version.', confirmText: 'Save new version' }))
      run(() => api('/engine/prompts', { body: { ...text, note } }), 'New version saved and in use')
  }
  const options = [{ value: '0', label: `Built-in (${data.built_in_version})` }, ...[...data.versions].reverse().map((v) => ({ value: String(v.n), label: `Version ${v.n}: ${v.note || new Date(v.at).toLocaleDateString()}` }))]
  return (
    <Section title="Prompts" hint="The instructions the AI works from. Changing them changes what it writes, so test on one company first.">
      <Row label="Version in use" help={data.current ? `Saved by ${data.versions.find((v) => v.n === data.current)?.by}` : 'From the specification.'}><Pick className="w-full max-w-sm" value={String(data.current)} onChange={(v) => use(Number(v))} options={options} /></Row>
      <div className="grid gap-3 px-4 py-4 sm:px-5">
        <Pick className="w-full max-w-sm" value={part} onChange={setPart} options={PART.map(([v, label]) => ({ value: v, label }))} />
        <Textarea aria-label="Prompt text" rows={18} className="font-mono text-[12.5px] leading-relaxed" value={value} onChange={(e) => change(e.target.value)} />
        {part === 'master' && <p className="text-xs text-muted-foreground">“LB” is replaced by your brand name.</p>}
        {edit && <div className="flex flex-wrap items-center gap-2"><Input className="max-w-sm" placeholder="What did you change? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button disabled={busy} onClick={save}>Save new version</Button><Button variant="ghost" disabled={busy} onClick={() => setEdit(null)}>Discard</Button></div>}
      </div>
    </Section>
  )
}
