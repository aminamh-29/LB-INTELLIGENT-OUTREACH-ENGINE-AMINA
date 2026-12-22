export type Capability = { id: string; name: string; description: string; outcome: string; includes?: string; best_for?: string; signals?: string; avoid?: string; status: 'active' | 'proposed'; approved_claims?: string; proof_ids?: string[] } & Stamp
export type Stamp = { version?: number; updated_at?: string; approved_by?: string }
export type CaseStudy = { id: string; claim: string; context: string; baseline?: string; timeframe?: string; source?: string; permission?: boolean; status: 'active' | 'proposed' } & Stamp
export type Campaign = { cta_text: string; cta_url: string; signature: string; campaign_objective: string; email_tone: string; language: string; word_limit: number; buttons?: Button[] }
export type Button = { text: string; url: string }
export type Persona = { name: string; priority: string }
export type Thresholds = { eligible_score: number; min_evidence: number; min_fit: number; approve_score: number }
export type Kb = { personas: Persona[]; thresholds: Thresholds; version: number; brand: string; positioning: string; capabilities: Capability[]; caseStudies: CaseStudy[]; campaign: Campaign }
export type EngineConfig = { kb: Kb; roles: Record<string, string> }

export type RunInput = Campaign & {
  company_name: string; industry: string; geography: string; icp_mode: 'auto' | 'human_defined'; icp_description: string
  customer_segment: string; known_pain_points: string; recipient_roles: string[]; recipient_names: Record<string, string>; selected_lb_service: string
}
export type Evidence = { id: string; url: string; title: string; excerpt: string; retrieved_at: string }
export type Opportunity = {
  id: string; workflow: string; challenge: string; function: string; rationale: string; outcome: string; recommendation: string | null
  capability_id: string | null; capability_name: string | null; evidence_ids: string[]; claim_type: 'fact' | 'inference'; confidence: 'high' | 'medium' | 'low'
}
export type Ranking = { opportunity_id: string; score: number; eligible: boolean; rationale: string; ratings: Record<string, number> }
export type Recipient = { role: string; name: string | null; priority: string; message_angle: string; rankings: Ranking[]; selected_opportunity_id: string | null; blocked: string | null }
export type Draft = {
  id: number; role: string; version: number; opportunity_id: string; origin: string; reviewer: string | null; reviewed_at: string | null; created_at: string
  status: 'ready_for_review' | 'needs_review' | 'approved' | 'exported' | 'rejected' | 'superseded'
  content: {
    greeting: string; body: string; signature: string; subject: string; cta_text: string; cta_url: string; word_count: number
    subject_options: { id: string; angle: string; text: string }[]; recommended_subject_id: string; subject_rationale: string
    claim_evidence_ids: string[]; assumptions: string[]
  }
  qa: { total: number; scores: Record<string, number>; hard_gate_failures: string[]; warnings?: string[]; approve_score?: number; claims?: { text: string; verdict: string; evidence_id: string }[]; reasons: string[] }
}
export type Run = {
  created_at: string;
  id: number; url: string; company: string | null; status: string; note: string | null; error: string | null; input: RunInput; latency_ms: number | null
  research: null | {
    completeness: string; limitations: string[]; evidence: Evidence[]; pages: { id: string; url: string; title: string }[]
    company: { name: string; industry: string; geography: string; summary: string; business_model: string; services: string[]; customers: string; growth_signals: string[]; technology_signals: string[] }
  }
  analysis: null | { opportunities: Opportunity[]; roles: string[]; recommended_role: string; role_reason: string; icp: { mode: string; fit: string; rationale: string; proposed_icp?: string; criteria: { criterion: string; result: string }[] } }
  recipients: Recipient[] | null
  drafts: Draft[]
  cost?: Totals
}
export type Totals = { calls: number; input: number; output: number; cost: number; unpriced: number }
export type Reads = { reads: number; ok: number; firecrawl: number; basic: number; failed: number; avg_ms: number }
export type Usage = { budget: number; today: Totals; month: Totals; all: Totals & { since: string | null }; steps: (Totals & { step: string })[]
  runs: (Totals & { id: number; lead_id: number | null; company: string | null; url: string | null; pages: number })[]
  pages: { today: Reads; month: Reads; all: Reads & { since: string | null } }; crawler: { hosted: 'cloud' | 'self-hosted'; ready: boolean; reachable: boolean } }
export const money = (usd: number) => (usd > 0 && usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`)
export type RunSummary = { id: number; url: string; company: string | null; status: string; created_at: string; versions: number }

export const WORKING = ['queued', 'researching', 'analyzing', 'mapping', 'drafting', 'validating']
export const STATUS_LABEL: Record<string, string> = {
  queued: 'Queued', researching: 'Researching', analyzing: 'Analyzing', mapping: 'Mapping opportunities', drafting: 'Drafting', validating: 'Validating',
  ready_for_review: 'Ready for review', needs_review: 'Needs review', failed: 'Failed', cancelled: 'Cancelled', approved: 'Approved', exported: 'Exported', rejected: 'Rejected', superseded: 'Replaced',
}
export const QA_LABEL: Record<string, [string, number]> = {
  personalization: ['Company specificity', 20], evidence: ['Research and evidence', 20], relevance: ['Challenge relevance', 15], persona: ['Persona alignment', 15],
  value: ['Value proposition', 10], subject: ['Subject lines', 10], clarity: ['Clarity', 5], cta: ['CTA strength', 5],
}

export type Company = {
  id: number; company: string; industry: string | null; geography: string | null; contact_name: string | null; contact_phone: string | null; domain: string; website: string; contact_email: string; fit_score: number | null; outreach_state: string
  run_id: number | null; run_status: string | null; draft_status: string | null; touch_status: string | null
}
type Tone = 'green' | 'amber' | 'red' | 'blue' | 'grey'
export const NEEDS_YOU = ['Email to approve', 'Email needs work', 'Follow-up to approve', 'Ready to send']
/** The one thing to know about a company: where it is and whether it is waiting for you. */
export function companyStatus(c: Company): [string, Tone] {
  if (c.outreach_state === 'replied') return ['Replied', 'green']
  if (c.outreach_state === 'unsubscribed') return ['Unsubscribed', 'red']
  if (c.outreach_state === 'bounced') return ['Bounced', 'red']
  if (c.run_status && WORKING.includes(c.run_status)) return ['Researching', 'blue']
  if (c.touch_status === 'pending_approval') return ['Follow-up to approve', 'amber']
  if (c.touch_status === 'approved') return ['Ready to send', 'blue']
  if (c.touch_status === 'sent') return ['Sent', 'green']
  if (c.run_status === 'failed') return ['Research failed', 'red']
  if (c.run_status === 'cancelled' && !c.draft_status) return ['Research cancelled', 'grey']
  if (c.draft_status === 'ready_for_review') return ['Email to approve', 'amber']
  if (c.draft_status === 'needs_review') return ['Email needs work', 'amber']
  if (c.draft_status === 'rejected') return ['Email rejected', 'grey']
  if (c.run_id) return ['No email yet', 'grey']
  return ['Not researched', 'grey']
}

/** Saved email buttons. A setup made before presets existed still shows its single button. */
export const buttonsOf = (c: Campaign): Button[] => (c.buttons?.length ? c.buttons : c.cta_text || c.cta_url ? [{ text: c.cta_text, url: c.cta_url }] : [])
export const sameButton = (a: Button, text: string, url: string) => a.text === text && a.url === url

/** Version and approval of a saved service or case study. */
export const record = (s: Stamp & { status: string }) => [`Version ${s.version ?? 1}`, s.updated_at && `changed ${new Date(s.updated_at).toLocaleDateString()}`,
  s.status !== 'active' ? 'not approved' : s.approved_by ? `approved by ${s.approved_by}` : 'approved before approvers were recorded'].filter(Boolean).join(', ')
