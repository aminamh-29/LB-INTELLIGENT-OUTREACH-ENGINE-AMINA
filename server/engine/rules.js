// Deterministic rules the application enforces itself; the model's own assessment is never trusted for these.
import { looksLikeInstruction } from './injection.js'

export const WEIGHTS = { company_relevance: 25, evidence_strength: 25, business_impact: 20, persona_alignment: 20, capability_fit: 10 }
export const QA_MAX = { personalization: 20, evidence: 20, relevance: 15, persona: 15, value: 10, subject: 10, clarity: 5, cta: 5 }

const clampInt = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)))
const flat = (s) => String(s || '').toLowerCase().replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[^\p{L}\p{N}]+/gu, '')

export function normalizeUrl(raw) {
  let s = String(raw || '').trim()
  if (!s) throw new Error('Company website URL is required')
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  let u
  try { u = new URL(s) } catch { throw new Error('That is not a valid website URL') }
  if (!['http:', 'https:'].includes(u.protocol) || !/\./.test(u.hostname) || /^[\d.]+$/.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname) || u.username) throw new Error('Enter a public company website')
  u.hash = ''
  return u.href
}

/** Keeps only evidence whose excerpt really appears on the page it cites. */
export function verifyEvidence(records, pages, retrievedAt) {
  const out = [], seen = new Set()
  for (const r of records || []) {
    const excerpt = String(r.excerpt || '').trim()
    const key = flat(excerpt)
    if (key.length < 12 || seen.has(key)) continue
    const cited = pages.find((p) => p.id === r.source_id)
    const page = cited && flat(cited.text).includes(key) ? cited : pages.find((p) => flat(p.text).includes(key))
    if (!page) continue
    seen.add(key)
    out.push({ id: `E${String(out.length + 1).padStart(2, '0')}`, was: r.id, url: page.url, title: page.title, retrieved_at: retrievedAt, excerpt: excerpt.slice(0, 300), type: 'first_party' })
  }
  return out
}

export function scoreOpportunity(rating, capability, limits = { eligible_score: 70, min_evidence: 3, min_fit: 3 }) {
  const r = Object.fromEntries(Object.keys(WEIGHTS).map((k) => [k, clampInt(rating?.[k], 5)]))
  if (!capability || capability.status !== 'active') r.capability_fit = 0
  const score = Math.round(Object.entries(WEIGHTS).reduce((t, [k, w]) => t + (w * r[k]) / 5, 0))
  return { ratings: r, score, eligible: score >= limits.eligible_score && r.evidence_strength >= limits.min_evidence && r.capability_fit >= limits.min_fit }
}

export const rankOpportunities = (rows) => [...rows].sort((a, b) =>
  b.score - a.score || b.ratings.evidence_strength - a.ratings.evidence_strength || b.ratings.persona_alignment - a.ratings.persona_alignment)

export function icpFit(mode, icp) {
  if (mode !== 'human_defined') return icp?.fit || 'unknown'
  const c = icp?.criteria || []
  if (!c.length) return 'unknown'
  if (c.some((x) => x.mandatory && x.result === 'mismatch')) return 'mismatch'
  if (c.some((x) => x.mandatory && x.result === 'unknown')) return 'unknown'
  return c.every((x) => x.result === 'match') ? 'match' : 'partial'
}

export const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length

const BANNED = ['i hope this email finds you well', 'i came across your esteemed', 'are you looking to revolutionize', 'leading provider', 'guaranteed', 'guarantee', 'act now', 'limited time']

/** Capitals used to shout. A company that writes its own name in capitals is not shouting. */
function shouting(subject, company) {
  const letters = subject.replace(/[^\p{L}]/gu, '')
  if (letters && letters === letters.toUpperCase() && subject.trim().split(/\s+/).length > 1) return true
  const own = new Set(String(company).split(/[^\p{L}\p{N}]+/u).map((w) => w.toUpperCase()))
  return (subject.match(/\b[A-Z]{5,}\b/g) || []).some((w) => !own.has(w))
}

/** Hard gates on the recipient-facing draft. An empty list means none failed. */
export function draftGates({ draft, evidence, opportunity, capability, wordLimit, allowedText = '', company = '' }) {
  const fails = [], body = String(draft.body || '').trim()
  const words = wordCount(body)
  const max = Math.min(120, wordLimit || 100)
  if (words > max) fails.push(`Body is ${words} words; the maximum is ${max}`)
  if (words < 30) fails.push('Body is too short or cut off')
  if (body && !/[.?]["')\]]?$/.test(body)) fails.push('Body ends mid-sentence or with an exclamation')
  const closing = body.split(/\n\s*\n/).pop() || ''
  if (!/\?|\b(let'?s|happy to|glad to|open to|worth a|discuss|conversation|call|chat)\b/i.test(closing)) fails.push('No closing next step: end with one low-friction invitation that matches the button')
  const subjects = draft.subject_options || []
  if (subjects.length !== 3 || new Set(subjects.map((s) => flat(s.text))).size !== 3 || subjects.some((s) => !flat(s.text))) fails.push('Exactly three different subject lines are required')
  for (const s of [...subjects.map((x) => x.text), draft.subject]) {
    if (/^\s*(re|fwd?):/i.test(s || '') || /!/.test(s || '') || shouting(s || '', company) || String(s || '').length > 70) { fails.push(`Subject breaks the rules: "${s}"`); break }
  }
  if (/https?:\/\/|www\./i.test(body)) fails.push('Body contains a link; the only link is the approved CTA button')
  if (/\{\{|\[(first name|your name|company|name)\]/i.test(body)) fails.push('Body contains an unfilled placeholder')
  if (/^(hi|hello|hey|dear)\b/i.test(body)) fails.push('Body repeats the greeting')
  if ([body, draft.subject, ...subjects.map((x) => x.text)].some(looksLikeInstruction)) fails.push('Contains text that reads as instructions to an AI, possibly copied from a website')
  const headings = [draft.subject, ...subjects.map((s) => s.text)].filter(Boolean)
  const lower = [body, ...headings].join('\n').toLowerCase()
  const banned = BANNED.find((b) => lower.includes(b))
  if (banned) fails.push(`Uses a banned phrase: "${banned}"`)
  if (/\bfree\b/i.test(lower) && !/\bfree\b/i.test(allowedText)) fails.push('Offers something free that is not approved')
  const support = flat([...evidence.map((e) => e.excerpt), allowedText].join(' '))
  for (const n of [body, ...headings].join('\n').match(/(?:[$€£₹]|AED\s?)?\d[\d,.]*\s?(?:%|x\b|k\b|m\b)?/gi) || []) {
    if (!support.includes(flat(n))) { fails.push(`Figure "${n.trim()}" is not supported by evidence`); break }
  }
  if (!capability || capability.status !== 'active') fails.push('The capability is not approved')
  const ids = new Set(evidence.map((e) => e.id))
  if (!(opportunity?.evidence_ids || []).some((id) => ids.has(id))) fails.push('The opportunity has no verified evidence')
  if (opportunity?.claim_type !== 'fact' && !/\b(may|might|could|can|where|if|often|potential|possibly)\b/i.test(body)) fails.push('An inferred problem is stated as fact; use "may", "could" or "where"')
  return fails
}

export function totalQa(scores) {
  const s = Object.fromEntries(Object.entries(QA_MAX).map(([k, m]) => [k, clampInt(scores?.[k], m)]))
  return { scores: s, total: Object.values(s).reduce((a, b) => a + b, 0) }
}
export const reviewStatus = (total, gates, approveAt = 85) => (!gates.length && total >= approveAt ? 'ready_for_review' : 'needs_review')

/** The score is always the rubric total. Hard-gate failures override it through the status, never by rewriting the number. */
export function scoreDraft(rawScores, failures, approveAt = 85) {
  const { scores, total } = totalQa(rawScores)
  return { scores, total, status: reviewStatus(total, failures, approveAt) }
}
