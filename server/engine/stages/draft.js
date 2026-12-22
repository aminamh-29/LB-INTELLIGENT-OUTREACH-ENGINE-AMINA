// Stages E and F: write with COVA, apply hard gates in code, review independently, repair up to twice.
import { callModel } from '../llm.js'
import { TOOLS } from '../prompts.js'
import { getPrompts } from '../promptStore.js'
import { draftGates, scoreDraft, wordCount } from '../rules.js'
import { checkFacts } from '../factcheck.js'
import { quotable } from '../kb.js'
import { runs } from '../store.js'

export function context({ run, kb, role, opportunityId }) {
  const recipient = run.recipients.find((r) => r.role === role)
  if (!recipient) throw new Error('That role is not part of this run')
  if (recipient.blocked) throw new Error(recipient.blocked)
  const opportunity = run.analysis.opportunities.find((o) => o.id === (opportunityId || recipient.selected_opportunity_id))
  if (!opportunity || !recipient.rankings.find((r) => r.opportunity_id === opportunity.id)?.eligible) throw new Error('That opportunity is not eligible for this role')
  const capability = kb.capabilities.find((c) => c.id === opportunity.capability_id)
  if (capability?.status !== 'active') throw new Error(`“${capability?.name || opportunity.capability_id}” is not approved. Approve it under Configure, then try again`)
  const evidence = run.research.evidence.filter((e) => opportunity.evidence_ids.includes(e.id))
  const proofs = quotable(kb, capability) // approved, with the client's permission, and relevant to this service
  return { recipient, opportunity, capability, evidence, proofs }
}

/** Runs the gates and the independent reviewer against any draft, generated or hand-edited. */
export async function review({ draft, run, kb, ctx }) {
  const { evidence, opportunity, capability, proofs, recipient } = ctx
  const gates = draftGates({ draft, evidence: run.research.evidence, opportunity, capability, wordLimit: run.input.word_limit, company: run.research.company.name, allowedText: [run.research.company.name, draft.cta_text, capability.approved_claims, ...proofs.flatMap((p) => [p.claim, p.baseline, p.timeframe])].filter(Boolean).join(' ') })
  const prompts = getPrompts(kb.brand)
  const [out, facts] = await Promise.all([callModel({
    system: prompts.system, task: prompts.tasks.qa, tool: TOOLS.qa, temperature: 0, // judging, not writing
    data: { draft, role: recipient.role, priority: recipient.priority, company: run.research.company, opportunity, capability, evidence, approved_proof: proofs, campaign: { objective: run.input.campaign_objective, cta_text: draft.cta_text, cta_url: draft.cta_url, word_limit: run.input.word_limit } },
  }), checkFacts({ subject: draft.subject, subjects: (draft.subject_options || []).map((s) => s.text), body: draft.body, company: run.research.company.name, evidence: run.research.evidence, pages: run.research.corpus, sender: kb.brand, capability, proofs })])
  addEvidence(run, facts.added)
  const failures = [...gates, ...facts.problems, ...(out.hard_gate_failures || []).filter(Boolean)]
  const { scores, total, status } = scoreDraft(out.scores, failures, kb.thresholds.approve_score)
  return { qa: { claims: facts.claims, scores, total, hard_gate_failures: failures, warnings: facts.warnings, subjects_checked: true, reasons: out.reasons || [], repair: out.repair_instructions || [], approve_score: kb.thresholds.approve_score, prompt_version: prompts.version }, status }
}

/** A claim supported by page text gets its own evidence record, so every accepted claim has an ID. */
function addEvidence(run, added) {
  if (!added.length) return
  run.research.evidence.push(...added)
  const stored = runs.get(run.id).research
  runs.update(run.id, { research: { ...stored, evidence: [...stored.evidence, ...added.filter((a) => !stored.evidence.some((e) => e.id === a.id))] } })
}

export async function write({ run, kb, role, opportunityId, instruction, previous, part, onProgress = () => {} }) {
  const keep = part ? previous : null // regenerating one part leaves the other exactly as it was
  const ctx = context({ run, kb, role, opportunityId })
  const { recipient, opportunity, capability, evidence, proofs } = ctx
  const { input } = run
  const fixed = {
    greeting: recipient.name ? `Hi ${recipient.name.split(' ')[0]},` : 'Hello,',
    signature: input.signature, cta_text: input.cta_text, cta_url: input.cta_url,
  }
  let best, feedback = instruction || ''
  for (let attempt = 0; attempt < 3; attempt++) { // first draft plus two repairs
    onProgress(attempt ? `Repairing the draft (${attempt} of 2)` : 'Writing the draft')
    const prompts = getPrompts(kb.brand)
    const out = await callModel({
      system: prompts.system, task: prompts.tasks.writing, tool: TOOLS.writing,
      data: {
        company: run.research.company, recipient: { role, priority: recipient.priority, message_angle: recipient.message_angle }, opportunity, capability, evidence, approved_proof: proofs, lb_positioning: kb.positioning,
        campaign: { objective: input.campaign_objective, tone: input.email_tone, language: input.language, maximum_body_words: input.word_limit, target_body_words: `60-${input.word_limit}`, cta_text: input.cta_text, cta_url: input.cta_url },
        revise: previous ? { subject: previous.subject, body: previous.body } : null, feedback: feedback || null,
      },
    })
    const subjects = out.subject_options.map((s, i) => ({ id: `S${i + 1}`, angle: s.angle, text: s.text.trim() }))
    const pick = subjects.find((s) => s.angle === out.recommended_angle) || subjects[0]
    const draft = {
      ...fixed, subject_options: subjects, recommended_subject_id: pick?.id || null, subject_rationale: out.subject_rationale,
      subject: pick?.text || '', body: out.body.trim(), word_count: wordCount(out.body),
      claim_evidence_ids: out.claim_evidence_ids.filter((id) => evidence.some((e) => e.id === id)), assumptions: out.assumptions,
    }
    if (keep && part === 'subject') Object.assign(draft, { greeting: keep.greeting, body: keep.body, word_count: keep.word_count, claim_evidence_ids: keep.claim_evidence_ids, assumptions: keep.assumptions })
    if (keep && part === 'body') Object.assign(draft, { subject: keep.subject, subject_options: keep.subject_options, recommended_subject_id: keep.recommended_subject_id, subject_rationale: keep.subject_rationale })
    onProgress('Checking claims and quality')
    const result = await review({ draft, run, kb, ctx })
    if (!best || rankResult(result) > rankResult(best.result)) best = { draft, result }
    if (result.status === 'ready_for_review') break
    if (part === 'subject' && !result.qa.hard_gate_failures.some((f) => /subject/i.test(f))) break // rewriting subjects cannot fix the body
    feedback = [instruction, ...result.qa.hard_gate_failures, ...result.qa.repair].filter(Boolean).join('\n')
    previous = draft
  }
  // a cut-off answer is a model failure, not a draft: keep the previous version instead
  if (wordCount(best.draft.body) < 30) throw new Error('The AI returned an incomplete email. Your previous version is unchanged, so please try again')
  return { content: best.draft, qa: best.result.qa, status: best.result.status, opportunity_id: opportunity.id }
}
const rankResult = (r) => r.qa.total - r.qa.hard_gate_failures.length * 100
