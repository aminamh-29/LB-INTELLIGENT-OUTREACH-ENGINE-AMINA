// Prompt versions an admin can edit. A saved version never changes; switching back is always possible.
// Editing wording cannot switch off the checks: those are code (rules.js, factcheck.js).
import { q } from '../db.js'
import { masterPrompt, TASKS, PROMPT_VERSION } from './prompts.js'

export const BUILT_IN = { master: masterPrompt('LB'), tasks: { ...TASKS } }
const PARTS = Object.keys(TASKS)

function read() {
  const row = q.get(`SELECT value FROM settings WHERE key='engine_prompts'`)
  return row ? JSON.parse(row.value) : { current: 0, versions: [] }
}
const write = (v) => q.run(`INSERT INTO settings(key,value) VALUES('engine_prompts',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, JSON.stringify(v))
const label = (n) => (n ? `${PROMPT_VERSION}-c${n}` : PROMPT_VERSION)

/** What the next model call should use. */
export function getPrompts(brand) {
  const s = read(), v = s.versions.find((x) => x.n === s.current) || BUILT_IN
  return { version: label(v.n), system: v.master.replace(/\bLB\b/g, brand), tasks: { ...BUILT_IN.tasks, ...v.tasks } }
}

export const listPrompts = () => ({ ...read(), built_in: BUILT_IN, built_in_version: PROMPT_VERSION })

export function savePrompts({ master, tasks, note }, by) {
  const s = read()
  const text = (v, name) => {
    const t = String(v ?? '').trim()
    if (t.length < 40) throw new Error(`The ${name} prompt is too short`)
    if (t.length > 20000) throw new Error(`The ${name} prompt is too long`)
    return t
  }
  const n = s.versions.reduce((m, v) => Math.max(m, v.n), 0) + 1
  const next = { n, at: new Date().toISOString(), by, note: String(note || '').trim().slice(0, 200), master: text(master, 'main'), tasks: Object.fromEntries(PARTS.map((k) => [k, text(tasks?.[k], k)])) }
  write({ current: n, versions: [...s.versions, next] })
  return listPrompts()
}

export function usePromptVersion(n) {
  const s = read()
  if (n !== 0 && !s.versions.some((v) => v.n === n)) throw new Error('No such version')
  write({ ...s, current: n })
  return listPrompts()
}
