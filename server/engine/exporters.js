// Export formats for approved drafts. Add a format by adding an entry here.
const clean = (s) => String(s).replace(/[\r\n]+/g, ' ')
const full = (c) => `${c.greeting}\n\n${c.body}\n\n${c.cta_text}: ${c.cta_url}\n\n${c.signature}`

export const EXPORTERS = {
  txt: { type: 'text/plain; charset=utf-8', render: (d) => `Subject: ${clean(d.content.subject)}\n\n${full(d.content)}\n` },
  eml: { type: 'message/rfc822', render: (d) => `Subject: ${clean(d.content.subject)}\nX-Unsent: 1\nMIME-Version: 1.0\nContent-Type: text/plain; charset=utf-8\n\n${full(d.content)}\n` },
  json: {
    type: 'application/json',
    render: (d, run) => JSON.stringify({ run_id: run.id, company: run.research.company, role: d.role, version: d.version, reviewer: d.reviewer, approved_at: d.reviewed_at, draft: d.content, qa: d.qa, evidence: run.research.evidence.filter((e) => d.content.claim_evidence_ids.includes(e.id) || d.qa.claims?.some((c) => c.evidence_id === e.id)), kb_version: run.kb_version, prompt_version: d.qa.prompt_version || run.prompt_version }, null, 2),
  },
}
