// A company is a lead. This joins the engine (research and drafts) to contacts, stages and sending.
import crypto from 'node:crypto'
import { q } from '../db.js'
import { runs, drafts } from './store.js'
import { getKb } from './kb.js'
import { saveContacts, autoStage, logActivity } from '../crm.js'
import { extractContacts, mergeContacts, normalizeEmail, normalizePhone } from '../contacts.js'
import { applyTracking } from '../outreach.js'
import { fillProfile } from './tidy.js'

export const domainOf = (url) => new URL(url).hostname.replace(/^www\./, '').toLowerCase()

/** Returns the existing company for a website, or creates it. */
export function upsertCompany(url, fields = {}) {
  const domain = domainOf(url)
  const email = fields.contact_email ? normalizeEmail(fields.contact_email) || '' : ''
  const phone = fields.contact_phone ? normalizePhone(fields.contact_phone) || '' : ''
  const found = q.get('SELECT * FROM leads WHERE domain=? ORDER BY id DESC LIMIT 1', domain)
  if (found) {
    q.run(`UPDATE leads SET company=COALESCE(NULLIF(company,''),?), contact_name=COALESCE(NULLIF(contact_name,''),?), contact_email=COALESCE(NULLIF(contact_email,''),?), contact_phone=COALESCE(NULLIF(contact_phone,''),?) WHERE id=?`, fields.company || '', fields.contact_name || '', email, phone, found.id)
    return { id: found.id, created: false }
  }
  const batch = q.get(`SELECT id FROM batches WHERE name='Companies'`) || { id: Number(q.run(`INSERT INTO batches(name) VALUES('Companies')`).lastInsertRowid) }
  const id = Number(q.run('INSERT INTO leads(batch_id,website,domain,company,contact_name,contact_email,contact_phone,source,status) VALUES(?,?,?,?,?,?,?,?,?)', batch.id, url, domain, fields.company || '', fields.contact_name || '', email, phone, 'added', 'new').lastInsertRowid)
  logActivity(id, 'created', 'Company added')
  return { id, created: true }
}

/** Contacts published on the pages the research crawl read. */
export function recordContacts(leadId, pages, url) {
  if (!leadId) return
  const siteHost = new URL(url).hostname
  saveContacts(leadId, mergeContacts(pages.map((p) => extractContacts({ html: '', markdown: p.text, url: p.url, siteHost }))))
}

/** Copies the outcome of a run onto the company so lists, stages and follow-ups can use it. */
export function syncCompany(runId) {
  const run = runs.get(runId)
  if (!run?.lead_id || !run.research) return
  fillProfile(run.lead_id, run.research.company)
  const top = (run.recipients || []).flatMap((r) => r.rankings).sort((a, b) => b.score - a.score)[0]
  q.run(`UPDATE leads SET company=COALESCE(NULLIF(company,''),?), fit_score=?, status='ready', updated_at=CURRENT_TIMESTAMP WHERE id=?`, run.research.company.name, top?.score ?? null, run.lead_id)
  autoStage(run.lead_id, 'researched')
  logActivity(run.lead_id, 'research', `Researched: ${run.research.evidence.length} verified facts, ${run.analysis?.opportunities.length ?? 0} opportunities`)
}

const sentFirst = (leadId) => q.get(`SELECT 1 x FROM touches WHERE lead_id=? AND step=1 AND status='sent'`, leadId)

/** Any change to a draft withdraws an earlier approval from the send queue. */
export function withdraw(leadId) {
  if (leadId) q.run(`UPDATE touches SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE lead_id=? AND step=1 AND status<>'sent'`, leadId)
}

const firstEmailBody = (c, token) => applyTracking(`${c.greeting}\n\n${c.body}\n\n[${c.cta_text}](${c.cta_url})\n\n${c.signature}\n\nNot interested? Reply STOP and we will not email you again.`, token, c.cta_url)
// tracked links follow the current public address, so compare messages without the host
const comparable = (s) => String(s || '').replace(/\r\n/g, '\n').replace(/https?:\/\/[^\s()\[\]]+?\/(r|u)\/[\w-]+/g, '/$1').trim()

export const isEngineFirstEmail = (touch) => touch.step === 1 && !!q.get('SELECT 1 x FROM engine_runs WHERE lead_id=?', touch.lead_id)

/** True when this subject and body are exactly a draft that a person approved. */
export function matchesCheckedDraft(touch) {
  const rows = q.all(`SELECT d.content_json FROM engine_drafts d JOIN engine_runs r ON r.id=d.run_id WHERE r.lead_id=? AND d.status IN ('approved','exported')`, touch.lead_id)
  return rows.some((row) => {
    const c = JSON.parse(row.content_json)
    return touch.subject === c.subject && comparable(touch.body) === comparable(firstEmailBody(c, touch.token))
  })
}

/** An approved draft becomes the first message, waiting for someone to press Send. */
export function queueApproved(run, draft) {
  const leadId = run.lead_id
  if (!leadId) return
  if (sentFirst(leadId)) throw new Error('The first email to this company has already been sent. Use Follow-up for the next message')
  const c = draft.content
  const opportunity = run.analysis.opportunities.find((o) => o.id === draft.opportunity_id)
  const t = q.get('SELECT * FROM touches WHERE lead_id=? AND step=1', leadId)
  const token = t?.token || crypto.randomBytes(16).toString('base64url')
  const body = firstEmailBody(c, token)
  if (t) q.run(`UPDATE touches SET subject=?, body=?, status='approved', cta_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, c.subject, body, c.cta_url, t.id)
  else q.run(`INSERT INTO touches(lead_id,step,channel,case_type,subject,body,status,token,cta_url) VALUES(?,?,?,?,?,?,?,?,?)`, leadId, 1, 'email', 'initial', c.subject, body, 'approved', token, c.cta_url)
  // follow-up writing reads the company's report
  const report = { summary: run.research.company.summary, matched_service: opportunity?.capability_name || getKb().brand, matched_problem: opportunity?.challenge, hook: opportunity?.challenge, problems: run.research.evidence.map((e) => ({ issue: e.excerpt, evidence: e.url })) }
  q.run(`UPDATE leads SET report_json=?, service=?, review='approved', email_subject=?, email_body=?, outreach_state=CASE WHEN outreach_state='none' THEN 'active' ELSE outreach_state END WHERE id=?`, JSON.stringify(report), report.matched_service, c.subject, c.body, leadId)
  logActivity(leadId, 'outreach', 'First email approved')
}

/** One row per company (newest record per website), with what needs doing next. */
export function listCompanies() {
  return q.all(`
    SELECT l.id, l.company, l.industry, l.geography, l.domain, l.website, l.contact_name, l.contact_email, l.contact_phone, l.stage, l.warm, l.outreach_state, l.fit_score, l.updated_at,
      r.id run_id, r.status run_status, r.note run_note, r.error run_error,
      (SELECT status FROM engine_drafts d WHERE d.run_id=r.id AND d.status<>'superseded' ORDER BY d.id DESC LIMIT 1) draft_status,
      (SELECT status FROM touches t WHERE t.lead_id=l.id ORDER BY t.step DESC LIMIT 1) touch_status
    FROM leads l LEFT JOIN engine_runs r ON r.id=(SELECT MAX(id) FROM engine_runs WHERE lead_id=l.id)
    WHERE l.id IN (SELECT COALESCE((SELECT MAX(x.lead_id) FROM engine_runs x JOIN leads y ON y.id=x.lead_id WHERE y.domain=z.domain), MAX(z.id)) FROM leads z GROUP BY z.domain)
    ORDER BY COALESCE(r.updated_at, l.updated_at) DESC LIMIT 1000`)
}

/** Runs made before companies and runs were linked. */
export function linkOrphanRuns() {
  for (const r of q.all('SELECT id, url FROM engine_runs WHERE lead_id IS NULL')) {
    const { id } = upsertCompany(r.url)
    q.run('UPDATE engine_runs SET lead_id=? WHERE id=?', id, r.id)
    syncCompany(r.id)
  }
}
