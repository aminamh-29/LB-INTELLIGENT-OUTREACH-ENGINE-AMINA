export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
      credentials: 'same-origin',
    })
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && path !== '/login' && path !== '/me') window.dispatchEvent(new Event('session-expired'))
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status)
  return data
}

export type Lead = {
  id: number; website: string; domain: string; company: string; contact_name: string; contact_email: string
  status: 'queued' | 'crawling' | 'auditing' | 'analyzing' | 'writing' | 'ready' | 'failed'; error?: string; step_note?: string
  fit_score: number | null; warm: number; service: string | null; email_subject?: string; email_body?: string
  review: 'pending' | 'approved' | 'rejected'; updated_at: string
  report?: {
    summary: string; what_they_sell: string; who_buys: string; matched_service: string; matched_problem?: string
    rationale: string; fit_score: number; hook: string
    problems: { issue: string; evidence: string; severity?: string }[]
  } | null
  pages?: { url: string; title: string }[]
  industry?: string; geography?: string; summary?: string; design?: string | null
  contact_phone?: string; stage?: string; outreach_state?: string; batch_id?: number
  audit?: { items: AuditItem[]; checkedAt: string } | null
  proposal?: { objective: string; keywords: string[]; conclusion: string } | null
  template?: { company: Settings['company']; proposal: ProposalTemplate }
}
export type AuditItem = { no: number; section: string; task: string; status: 'pass' | 'issue' | 'manual'; value: string; comment: string }
export type ProposalTemplate = {
  packageName: string; price: string; basis: string; preparedBy: string
  scope: { title: string; text: string }[]; deliverables: [string, string][]; process: string; terms: string[]
}
export type Channel = 'email' | 'whatsapp' | 'linkedin' | 'call'
export type Touch = {
  id: number; lead_id: number; step: number; channel: Channel; case_type: string; subject: string; body: string
  status: 'pending_approval' | 'approved' | 'sent' | 'rejected' | 'cancelled'; clicks: number
  outcome: 'none' | 'opened' | 'clicked' | 'replied' | 'unsubscribed' | 'bounced'; sent_at?: string; sent_via?: string; note?: string; created_at: string; updated_at?: string
  company?: string; domain?: string; contact_name?: string; contact_email?: string; contact_phone?: string; warm?: number; outreach_state?: string
}
export type Contact = { id: number; type: 'email' | 'phone'; value: string; source: string; label: string; confidence: number; primary: boolean }
export type Activity = { id: number; type: string; text: string; created_at: string }
export type CrmLead = {
  id: number; company: string; domain: string; website: string; contact_name: string; contact_email: string; contact_phone: string
  stage: string; fit_score: number | null; service: string | null; warm: number; outreach_state: string; status: string
  emails_found: number; phones_found: number; last_activity: string | null; updated_at: string
}
export type Customer = { id: number; name: string; domain: string; email: string; phone: string; contact_name: string; plan: string; value: string; notes: string; since: string }
export const STAGES = ['new', 'researched', 'contacted', 'engaged', 'qualified', 'proposal', 'customer', 'lost', 'unsubscribed'] as const
export const STAGE_LABEL: Record<string, string> = { new: 'New', researched: 'Researched', contacted: 'Contacted', engaged: 'Engaged', qualified: 'Qualified', proposal: 'Proposal sent', customer: 'Customer', lost: 'Lost', unsubscribed: 'Unsubscribed' }
export type Batch = { id: number; name: string; created_at: string; total: number; ready: number; failed: number; approved: number; rejected: number }
export type Settings = {
  emailBrand?: { design?: string; color?: string; [k: string]: unknown }
  crawler: string; ai: string; emailPrompt: string
  company: { name: string; description: string; whatsapp: string; senderName: string; address: string; phone: string; email: string }
  proposal: { packageName: string; price: string; basis: string; preparedBy: string }
  sequence: { days: number; channel: Channel }[]
  playbook: { ignored: string; opened: string; clicked: string }
  services: { name: string; fixes: string }[]
}
export type Providers = { crawlers: { id: string; label: string; ready: boolean }[]; ai: { id: string; label: string; ready: boolean }[]; smtp: boolean; smtpTest: boolean; publicUrl: string }

