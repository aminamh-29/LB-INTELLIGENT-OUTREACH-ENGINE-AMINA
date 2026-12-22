// Stages B, C and D: challenges, ICP fit, capability mapping, then code-computed ranking.
import { callModel } from '../llm.js'
import { TOOLS } from '../prompts.js'
import { getPrompts } from '../promptStore.js'
import { scoreOpportunity, rankOpportunities, icpFit } from '../rules.js'
import { rolesOf } from '../kb.js'

export async function intelligence({ research, input, kb }) {
  const ROLES = rolesOf(kb), prompts = getPrompts(kb.brand)
  const out = await callModel({
    system: prompts.system, task: prompts.tasks.intelligence, tool: TOOLS.intelligence,
    data: {
      company: research.company, evidence: research.evidence, icp_mode: input.icp_mode, human_icp: input.icp_mode === 'human_defined' ? input.icp_description : null,
      customer_segment: input.customer_segment || null, known_pain_points_unverified: input.known_pain_points || null,
      selected_roles: input.recipient_roles, available_roles: ROLES, campaign_objective: input.campaign_objective,
    },
  })
  const ids = new Set(research.evidence.map((e) => e.id))
  const opportunities = out.opportunities.slice(0, 5).map((o, i) => {
    const evidence_ids = (o.evidence_ids || []).filter((x) => ids.has(x))
    return { ...o, id: `O${String(i + 1).padStart(2, '0')}`, evidence_ids, confidence: evidence_ids.length ? o.confidence : 'low' }
  })
  const recommended = ROLES[out.recommended_role] ? out.recommended_role : Object.keys(ROLES)[0]
  const roles = input.recipient_roles.length ? input.recipient_roles : [recommended]
  return {
    opportunities, roles, recommended_role: recommended, role_reason: out.role_reason,
    icp: { ...out.icp, mode: input.icp_mode, fit: icpFit(input.icp_mode, out.icp) },
    angles: roles.map((r) => out.angles.find((a) => a.role === r) || { role: r, priority: ROLES[r], message_angle: ROLES[r] }),
  }
}

export async function mapping({ research, analysis, input, kb }) {
  const active = kb.capabilities.filter((c) => c.status === 'active')
  const out = analysis.opportunities.length && active.length
    ? await callModel({
        system: getPrompts(kb.brand).system, task: getPrompts(kb.brand).tasks.mapping, tool: TOOLS.mapping,
        data: { opportunities: analysis.opportunities, evidence: research.evidence, roles: analysis.angles, active_capabilities: active, preferred_capability: input.selected_lb_service || 'auto' },
      })
    : { mappings: [], ratings: [] }
  const opportunities = analysis.opportunities.map((o) => {
    const m = out.mappings.find((x) => x.opportunity_id === o.id)
    const c = active.find((x) => x.id === m?.capability_id)
    return { ...o, capability_id: c?.id || null, capability_name: c?.name || null, outcome: m?.outcome || o.outcome, recommendation: c ? m.recommendation : null }
  })
  const recipients = analysis.angles.map((angle) => {
    const rankings = rankOpportunities(opportunities.map((o) => {
      const rating = out.ratings.find((r) => r.opportunity_id === o.id && r.role === angle.role) || out.ratings.find((r) => r.opportunity_id === o.id)
      const scored = scoreOpportunity(rating, active.find((c) => c.id === o.capability_id), kb.thresholds)
      return { opportunity_id: o.id, ...scored, rationale: rating?.rationale || '' }
    }))
    const top = rankings.find((r) => r.eligible)
    return {
      role: angle.role, priority: angle.priority, message_angle: angle.message_angle, name: input.recipient_names?.[angle.role] || null,
      rankings, selected_opportunity_id: top?.opportunity_id || null,
      blocked: blockReason({ research, analysis, active, top }),
    }
  })
  return { analysis: { ...analysis, opportunities }, recipients }
}

function blockReason({ research, analysis, active, top }) {
  if (research.completeness === 'insufficient') return 'Not enough verifiable evidence on the website'
  if (analysis.icp.mode === 'human_defined' && ['mismatch', 'unknown'].includes(analysis.icp.fit)) return `ICP fit is ${analysis.icp.fit} on a mandatory criterion`
  if (!active.length) return 'No approved capabilities. Approve them in Engine settings, then run this again'
  if (!top) return 'No opportunity scores 70 or more with strong enough evidence and capability fit'
  return null
}
