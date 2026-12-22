import { Check, ExternalLink, Lightbulb, Minus, Type, X } from 'lucide-react'
import Tile from '@/components/Tile'
import { cn } from '@/lib/utils'
import type { Draft } from '@/lib/engine'

// The checks the server's code runs, grouped by what a reader cares about (server/engine/rules.js and factcheck.js)
const CHECKS: [string, RegExp][] = [
  ['Statements match their website', /not supported by their|does not mention|quotes words|figure|unsupported|fabricat/i],
  ['Guesses are worded as possibilities', /stated as fact/i],
  ['Length is right and nothing is cut off', /words; the maximum|too short|mid-sentence/i],
  ['Ends with one clear next step', /closing next step/i],
  ['Three honest subject lines', /subject/i],
  ['Only the approved button link', /contains a link/i],
  ['No banned phrases, placeholders or free offers', /banned|placeholder|greeting|free/i],
  ['Uses an approved service with evidence', /capability|verified evidence/i],
  ['No instructions picked up from a website', /instructions to an AI/i],
]

export function Score({ qa, max }: { qa: Draft['qa']; max: Record<string, [string, number]> }) {
  const need = qa.approve_score ?? 85, failed = qa.hard_gate_failures.length > 0
  const colour = qa.total >= need ? '#047857' : '#b45309'
  return (
    <Tile title="Quality score">
      <div className="flex items-center gap-4">
        <span className="journey-step grid size-24 shrink-0 place-items-center rounded-full" role="img" aria-label={`Score ${qa.total} out of 100`} style={{ background: `conic-gradient(${colour} ${qa.total}%, var(--muted) 0)` }}>
          <span className="grid size-[76px] place-items-center rounded-full bg-card"><span className="text-3xl font-semibold tabular-nums" style={{ color: colour }}>{qa.total}</span></span></span>
        <p className="text-sm text-muted-foreground">{failed ? <span className="text-red-700">A required check failed. Read it before you approve.</span> : `${need} or more with every check passed can be approved.`}</p>
      </div>
      <dl className="mt-4 grid gap-2.5 text-xs">{Object.entries(max).map(([k, [label, top]]) => (
        <div key={k}><div className="flex justify-between gap-2"><dt>{label}</dt><dd className="tabular-nums text-muted-foreground">{qa.scores[k]}/{top}</dd></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', qa.scores[k] === top ? 'bg-emerald-600' : qa.scores[k] >= top / 2 ? 'bg-primary' : 'bg-amber-500')} style={{ width: `${(qa.scores[k] / top) * 100}%` }} /></div></div>))}</dl>
    </Tile>
  )
}

export function Checks({ qa }: { qa: Draft['qa'] }) {
  const rows = CHECKS.map(([label, re], i) => ({ label, state: qa.hard_gate_failures.some((f) => re.test(f)) ? 'fail' : i === 0 && !qa.claims ? 'none' : 'pass' }))
  const other = qa.hard_gate_failures.filter((f) => !CHECKS.some(([, re]) => re.test(f)))
  if (other.length) rows.push({ label: 'The AI reviewer raised a problem', state: 'fail' })
  const passed = rows.filter((r) => r.state === 'pass').length
  return (
    <Tile title="Checks" aside={<span className="text-xs text-muted-foreground">{passed} of {rows.length} passed</span>}>
      <ul className="grid gap-2">{rows.map((r) => (
        <li key={r.label} className="flex items-start gap-2.5 text-sm">
          <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', r.state === 'pass' ? 'bg-emerald-100 text-emerald-700' : r.state === 'fail' ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground')}>
            {r.state === 'pass' ? <Check className="size-3" /> : r.state === 'fail' ? <X className="size-3" /> : <Minus className="size-3" />}</span>
          <span>{r.label}{r.state === 'none' && <span className="block text-xs text-muted-foreground">Not run on this older version. Regenerate to check it.</span>}</span>
        </li>))}</ul>
    </Tile>
  )
}

export function Notes({ draft }: { draft: Draft }) {
  const c = draft.content
  const blocks = [
    { title: 'Why this subject', Icon: Type, items: [c.subject_rationale], tone: 'bg-sky-50 text-sky-700' },
    { title: 'Assumptions to check', Icon: Lightbulb, items: c.assumptions, tone: 'bg-amber-50 text-amber-700' },
    { title: 'Reviewer notes', Icon: Check, items: draft.qa.reasons, tone: 'bg-muted text-muted-foreground' },
  ].map((b) => ({ ...b, items: (b.items || []).filter(Boolean) })).filter((b) => b.items.length)
  return (
    <Tile title="Behind this draft" aside={<a className="inline-flex max-w-60 items-center gap-1 text-xs text-primary hover:underline" href={c.cta_url} target="_blank" rel="noreferrer" title={c.cta_url}><span className="truncate">Test the button link</span><ExternalLink className="size-3" /></a>}>
      <div className="grid gap-3 md:grid-cols-2">{blocks.map(({ title, Icon, items, tone }) => (
        <div key={title} className="flex gap-3">
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', tone)}><Icon className="size-4" /></span>
          <div className="min-w-0 text-sm"><p className="font-medium">{title}</p>{items.map((x, i) => <p key={i} className="mt-0.5 text-muted-foreground">{x}</p>)}</div>
        </div>))}</div>
    </Tile>
  )
}
