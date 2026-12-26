import { useRef, useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Pick } from '@/components/Pick'
import ButtonPicker from '@/components/ButtonPicker'
import type { EngineConfig, RunInput } from '@/lib/engine'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

export type Form = RunInput & { company_url: string }
export const blankForm = (c: EngineConfig): Form => ({
  ...c.kb.campaign, company_url: '', company_name: '', industry: '', geography: '', icp_mode: 'auto', icp_description: '',
  customer_segment: '', known_pain_points: '', recipient_roles: [], recipient_names: {}, selected_lb_service: '',
})

const Group = ({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) => (
  <fieldset className="grid gap-3 border-b p-4 last-of-type:border-0 md:grid-cols-[170px_minmax(0,1fr)] md:gap-5">
    <div><legend className="text-[15px] font-semibold">{title}</legend><p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p></div>
    <div className="grid content-start gap-3 sm:grid-cols-2">{children}</div>
  </fieldset>
)
const Field = ({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: React.ReactNode }) => (
  <div className={cn('grid content-start gap-1.5', wide && 'sm:col-span-2')}><Label className="text-[13px]">{label}{required && <span className="text-destructive">*</span>}</Label>{children}</div>
)
const opts = (list: string[], cur: string) => [...new Set([...list, cur])].filter(Boolean).map((v) => ({ value: v, label: v }))

export default function SetupPanel({ config, form, onChange, onSubmit, submitting, adding, disabled, children }: { config: EngineConfig; form: Form; onChange: (f: Form) => void; onSubmit: () => void; submitting: boolean; adding?: boolean; disabled?: boolean; children?: React.ReactNode }) {
  const [more, setMore] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => onChange({ ...form, [k]: v })
  const role = form.recipient_roles[0] || 'auto'
  const extra = form.recipient_roles.slice(1)
  const active = config.kb.capabilities.filter((c) => c.status === 'active')

  // Fills name, industry and geography when the website box is left. Anything the user typed is kept.
  const latest = useRef(form)
  latest.current = form
  const filled = useRef<Partial<Record<'company_name' | 'industry' | 'geography', string>>>({})
  const lookedUp = useRef('')
  const [detecting, setDetecting] = useState(false)
  const [detectError, setDetectError] = useState('')
  const [manual, setManual] = useState(false)
  const hint = (auto: string) => (adding && manual ? 'Type here (optional)' : auto)
  const chooseMode = (next: boolean) => {
    setManual(next)
    setDetectError('')
    lookedUp.current = '' // drops a lookup still in flight, and lets auto mode look the site up again
    setDetecting(false)
    if (!next) detect(true)
  }
  const detect = async (forceAuto = false) => {
    const site = latest.current.company_url.trim()
    if (!adding || (manual && !forceAuto) || site === lookedUp.current || !/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(site)) return
    lookedUp.current = site
    setDetecting(true); setDetectError('')
    // values filled for an earlier website no longer apply
    const cleared = { ...latest.current }
    for (const k of ['company_name', 'industry', 'geography'] as const) if (cleared[k] === filled.current[k]) cleared[k] = ''
    filled.current = {}
    onChange(latest.current = cleared)
    try {
      const found = await api<{ name: string; industry: string; geography: string }>('/engine/detect', { method: 'POST', body: { company_url: site } })
      if (lookedUp.current !== site || latest.current.company_url.trim() !== site) return
      const next = { ...latest.current }
      for (const [k, v] of [['company_name', found.name], ['industry', found.industry], ['geography', found.geography]] as const) if (v && !next[k]) next[k] = filled.current[k] = v
      onChange(latest.current = next)
    } catch (e) {
      if (lookedUp.current !== site) return
      lookedUp.current = ''
      setDetectError(e instanceof Error ? e.message : 'Could not read that website')
    } finally {
      if (lookedUp.current === site || !lookedUp.current) setDetecting(false)
    }
  }
  return (
    <form className="overflow-hidden rounded-xl border bg-card" onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
      <Group title="Company" hint="Only the website is needed. The rest is detected.">
        <Field wide label="Website" required><Input readOnly={!adding} disabled={!adding} autoFocus={adding} required placeholder="https://www.company.com" value={form.company_url} onChange={(e) => set('company_url', e.target.value)} onBlur={() => detect()} />
          {detecting && <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />Detecting company details…</p>}
          {adding && <div role="group" aria-label="How to fill company details" className="flex w-fit gap-1 rounded-lg border p-0.5">
            {[false, true].map((m) => <button type="button" key={String(m)} aria-pressed={manual === m} onClick={() => { if (manual !== m) chooseMode(m) }}
              className={cn('rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground', manual === m && 'bg-accent text-primary')}>{m ? 'Enter manually' : 'Auto-detect'}</button>)}
          </div>}
          {!detecting && detectError && <p role="status" className="text-xs text-amber-600">Could not auto-detect: {detectError}. You can still continue.</p>}
        </Field>
        <Field label="Company name"><Input readOnly={!adding} disabled={!adding} title={adding ? undefined : 'Change this on the Details tab'} placeholder={hint('Auto-detect')} value={form.company_name} onChange={(e) => set('company_name', e.target.value)} /></Field>
        <Field label="Industry"><Input placeholder={hint('Auto-detect')} value={form.industry} onChange={(e) => set('industry', e.target.value)} /></Field>
        <Field label="Geography"><Input placeholder={hint('Auto-detect')} value={form.geography} onChange={(e) => set('geography', e.target.value)} /></Field>
        {children}
      </Group>
      <Group title="Audience" hint="Who should read this, and who counts as a fit.">
        <Field label="Decision-maker"><Pick className="w-full" value={role} options={[{ value: 'auto', label: 'AI recommended' }, ...Object.keys(config.roles).map((r) => ({ value: r, label: r }))]}
          onChange={(v) => set('recipient_roles', v === 'auto' ? [] : [v, ...extra.filter((r) => r !== v)])} /></Field>
        <Field label="Ideal customer profile"><Pick className="w-full" value={form.icp_mode} onChange={(v) => set('icp_mode', v as Form['icp_mode'])} options={[{ value: 'auto', label: 'AI recommended' }, { value: 'human_defined', label: 'I will describe it' }]} /></Field>
        {form.icp_mode === 'human_defined' && <Field wide label="Describe the ideal customer" required><Textarea rows={3} placeholder="Size, industry, geography, needs, exclusions" value={form.icp_description} onChange={(e) => set('icp_description', e.target.value)} /></Field>}
        <Field wide label="Known pain points (unverified)"><Textarea rows={2} value={form.known_pain_points} onChange={(e) => set('known_pain_points', e.target.value)} /></Field>
      </Group>
      <Group title="Message" hint="The tone, and the one button in the email.">
        <Field label="Objective"><Pick className="w-full" value={form.campaign_objective} onChange={(v) => set('campaign_objective', v)} options={opts(['Generate discovery meetings', 'Discuss a use case', 'Offer an assessment'], form.campaign_objective)} /></Field>
        <Field label="Tone"><Pick className="w-full" value={form.email_tone} onChange={(v) => set('email_tone', v)} options={opts(['Consultative & executive', 'Direct & concise', 'Warm & conversational'], form.email_tone)} /></Field>
        <div className="sm:col-span-2"><ButtonPicker campaign={config.kb.campaign} text={form.cta_text} url={form.cta_url} onPick={(b) => onChange({ ...form, cta_text: b.text, cta_url: b.url })} /></div>
        <Field label="Button text" required><Input required placeholder="Explore automation opportunities" value={form.cta_text} onChange={(e) => set('cta_text', e.target.value)} /></Field>
        <Field label="Button link" required><Input required type="url" placeholder="https://your-site.com/book" value={form.cta_url} onChange={(e) => set('cta_url', e.target.value)} /></Field>
        <Field label="Length"><Pick className="w-full" value={String(form.word_limit)} onChange={(v) => set('word_limit', Number(v))} options={[{ value: '80', label: '60–80 words' }, { value: '100', label: '60–100 words' }, { value: '120', label: '80–120 words' }]} /></Field>
      </Group>
      {more && <Group title="More options" hint="Extra roles, names, service and signature.">
        {role !== 'auto' && <>
          <Field wide label="Also write for (up to 3 more)"><div className="flex flex-wrap gap-1.5">{Object.keys(config.roles).filter((r) => r !== role).map((r) => (
            <button type="button" key={r} aria-pressed={extra.includes(r)} onClick={() => set('recipient_roles', extra.includes(r) ? form.recipient_roles.filter((x) => x !== r) : [...form.recipient_roles, r].slice(0, 4))}
              className={cn('rounded-md border px-2 py-1 text-xs', extra.includes(r) && 'border-primary bg-accent text-primary')}>{r}</button>))}</div></Field>
          {form.recipient_roles.map((r) => <Field key={r} label={`${r}: verified name`}><Input placeholder="Leave empty for “Hello,”" value={form.recipient_names[r] || ''} onChange={(e) => set('recipient_names', { ...form.recipient_names, [r]: e.target.value })} /></Field>)}
        </>}
        <Field label="Preferred service"><Pick className="w-full" value={form.selected_lb_service || 'auto'} onChange={(v) => set('selected_lb_service', v === 'auto' ? '' : v)} options={[{ value: 'auto', label: 'Auto' }, ...active.map((c) => ({ value: c.id, label: c.name }))]} /></Field>
        <Field label="Their customers (hint)"><Input value={form.customer_segment} onChange={(e) => set('customer_segment', e.target.value)} /></Field>
        <Field wide label="Signature"><Textarea rows={2} value={form.signature} onChange={(e) => set('signature', e.target.value)} /></Field>
      </Group>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
        <button type="button" className="flex items-center gap-1 text-sm font-medium text-primary" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Fewer options' : 'More options'}<ChevronDown className={cn('size-4 transition-transform', more && 'rotate-180')} /></button>
        <Button type="submit" size="lg" className="h-10 px-5" disabled={submitting || disabled}>{submitting ? <Loader2 className="animate-spin" /> : null}{adding ? 'Research & generate outreach' : 'Research and draft'}</Button>
      </div>
    </form>
  )
}
