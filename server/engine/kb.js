// LB knowledge base, personas and campaign defaults (developer spec p.07 and p.09).
import { q } from '../db.js'

const cap = (id, name, description, outcome) => ({ id, name, description, outcome, status: 'proposed' })

export const ROLES = {
  'CEO / Owner': 'Profitability, growth, scale without proportional overhead',
  'Managing Director': 'Business execution, organizational efficiency',
  'COO': 'Capacity, productivity, turnaround, fewer handovers',
  'CFO': 'Cost, financial controls, visibility and ROI potential',
  'CTO / CIO': 'Architecture, integration, practical modernization',
  'IT Head / Manager': 'Reliability, workload, integration with existing systems',
  'Digital Transformation Lead': 'Use-case execution, adoption, transformation outcomes',
  'AI Automation Lead': 'Prioritization, deployment and AI value realization',
  'Sales Director': 'Lead leakage, response time, revenue conversion',
}

// Limits an admin may tune. The floors stop the checks being tuned away.
export const DEFAULT_THRESHOLDS = { eligible_score: 70, min_evidence: 3, min_fit: 3, approve_score: 85 }
export const THRESHOLD_RANGE = { eligible_score: [50, 100], min_evidence: [1, 5], min_fit: [1, 5], approve_score: [70, 100] }
export const rolesOf = (kb) => Object.fromEntries(kb.personas.map((p) => [p.name, p.priority]))

export const DEFAULT_KB = {
  personas: Object.entries(ROLES).map(([name, priority]) => ({ name, priority })),
  thresholds: DEFAULT_THRESHOLDS,
  brand: 'LB',
  positioning: 'LB helps growing businesses eliminate operational inefficiencies, simplify complex workflows and unlock greater business performance through AI-enabled automation, intelligent system integration and purpose-built technology solutions.',
  capabilities: [
    cap('WF', 'Workflow automation', 'Repetitive manual tasks', 'Lower processing effort'),
    cap('AI', 'AI-enabled process automation', 'Routine information handling', 'Greater productivity'),
    cap('INT', 'API & system integration', 'Disconnected apps', 'Smoother information flow'),
    cap('LEG', 'Legacy modernization', 'Outdated technology', 'Scalability'),
    cap('APP', 'Custom application development', 'Poor workflow fit', 'Operational effectiveness'),
    cap('DOC', 'Intelligent document processing', 'Manual capture', 'Faster processing, fewer errors'),
    cap('CRM', 'Sales & CRM automation', 'Delayed follow-ups', 'Improved revenue potential'),
    cap('BI', 'Reporting & business intelligence', 'Limited visibility', 'Better decisions'),
    cap('AGT', 'AI agents and assistants', 'Routine activities', 'Greater operational capacity'),
    cap('APR', 'Approval & task automation', 'Handover bottlenecks', 'Shorter turnaround'),
  ],
  caseStudies: [], // { id, claim, context, status: 'active' | 'proposed' }
  campaign: {
    cta_text: '', cta_url: '', signature: 'Best regards,\nLB Team', campaign_objective: 'Generate discovery meetings',
    email_tone: 'Consultative & executive', language: 'English', word_limit: 100,
  },
}

export function getKb() {
  const row = q.get(`SELECT value FROM settings WHERE key='engine_kb'`)
  const saved = row ? JSON.parse(row.value) : {}
  return { version: 1, ...DEFAULT_KB, ...saved, thresholds: { ...DEFAULT_THRESHOLDS, ...saved.thresholds }, campaign: { ...DEFAULT_KB.campaign, ...saved.campaign } }
}

const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '')
/** Version, date and approver are set here, never taken from the browser. */
function stamp(item, before, by) {
  const changed = !before || Object.keys(item).some((k) => !same(item[k], before[k] ?? (Array.isArray(item[k]) ? [] : typeof item[k] === 'boolean' ? false : '')))
  return {
    ...item,
    version: before ? (before.version || 1) + (changed ? 1 : 0) : 1,
    updated_at: changed ? new Date().toISOString() : before.updated_at || '',
    approved_by: item.status !== 'active' ? '' : changed ? by : before.approved_by || '',
  }
}

export function saveKb(next, by = '') {
  const cur = getKb()
  const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max)
  const kb = {
    version: cur.version + 1,
    brand: str(next.brand, 60) || cur.brand,
    positioning: str(next.positioning) || cur.positioning,
    capabilities: (Array.isArray(next.capabilities) ? next.capabilities : cur.capabilities)
      .map((c) => ({ id: str(c.id, 12).toUpperCase(), name: str(c.name, 100), description: str(c.description, 400), outcome: str(c.outcome, 400), includes: str(c.includes, 400), best_for: str(c.best_for, 400), signals: str(c.signals, 400), avoid: str(c.avoid, 400), status: c.status === 'active' ? 'active' : 'proposed', approved_claims: str(c.approved_claims, 1000), proof_ids: (Array.isArray(c.proof_ids) ? c.proof_ids : []).map((x) => str(x, 20)).filter(Boolean).slice(0, 20) }))
      .filter((c) => c.id && c.name)
      .map((c) => stamp(c, cur.capabilities.find((x) => x.id === c.id), by)),
    caseStudies: (Array.isArray(next.caseStudies) ? next.caseStudies : cur.caseStudies)
      .map((c) => ({ id: str(c.id, 20), claim: str(c.claim, 500), context: str(c.context, 500), baseline: str(c.baseline, 200), timeframe: str(c.timeframe, 200), source: str(c.source, 300), permission: c.permission === true, status: c.status === 'active' ? 'active' : 'proposed' }))
      .filter((c) => c.id && c.claim)
      .map((c) => stamp(c, cur.caseStudies.find((x) => x.id === c.id), by)),
    campaign: { ...cur.campaign, ...next.campaign },
    personas: (Array.isArray(next.personas) ? next.personas : cur.personas)
      .map((p) => ({ name: str(p.name, 60), priority: str(p.priority, 300) })).filter((p, i, all) => p.name && all.findIndex((x) => str(x.name, 60) === p.name) === i).slice(0, 20),
    thresholds: Object.fromEntries(Object.entries(THRESHOLD_RANGE).map(([k, [min, max]]) => {
      const v = Math.round(Number(next.thresholds?.[k] ?? cur.thresholds[k]))
      return [k, Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : DEFAULT_THRESHOLDS[k]]
    })),
  }
  if (!kb.personas.length) throw new Error('Keep at least one decision-maker')
  kb.campaign.buttons = (Array.isArray(kb.campaign.buttons) ? kb.campaign.buttons : []).slice(0, 20)
    .map((b) => ({ text: str(b.text, 60), url: str(b.url, 500) })).filter((b) => b.text && /^https?:\/\/[^\s]+\.[^\s]+$/i.test(b.url))
  kb.campaign.word_limit = Math.min(120, Math.max(40, Number(kb.campaign.word_limit) || 100))
  q.run(`INSERT INTO settings(key,value) VALUES('engine_kb',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, JSON.stringify(kb))
  return kb
}

/** A case study may be quoted only when approved and the client has allowed it. */
export const quotable = (kb, capability) => kb.caseStudies.filter((c) => c.status === 'active' && c.permission && (!capability?.proof_ids?.length || capability.proof_ids.includes(c.id)))
