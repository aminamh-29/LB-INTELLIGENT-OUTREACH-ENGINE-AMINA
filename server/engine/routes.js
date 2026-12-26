import { firecrawlStatus } from '../providers.js'
import { requireAdmin } from '../auth.js'
import express from 'express'
import multer from 'multer'
import { readRows } from '../sheet.js'
import { upsertCompany, listCompanies, queueApproved, withdraw } from './companies.js'
import { q } from '../db.js'
import { DESIGNS } from '../emailTemplate.js'
import { logActivity } from '../crm.js'
import { normalizeEmail, normalizePhone } from '../contacts.js'
import { runs, drafts } from './store.js'
import { forRun, runCost, summary } from '../usage.js'
import { getKb, saveKb, rolesOf, quotable } from './kb.js'
import { listPrompts, savePrompts, usePromptVersion } from './promptStore.js'
import { normalizeUrl, wordCount } from './rules.js'
import { enqueueRun, cancelRun } from './pipeline.js'
import { write, review, context } from './stages/draft.js'
import { EXPORTERS } from './exporters.js'
import { detectCompany } from './detect.js'

export const engine = express.Router()
const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((e) => res.status(e.status || 400).json({ error: e.message }))
const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const str = (v, max = 600) => String(v ?? '').trim().slice(0, max)
const busy = (run) => !['ready_for_review', 'needs_review', 'failed', 'cancelled'].includes(run.status)

function campaignInput(b, kb) {
  const ROLES = rolesOf(kb)
  const d = kb.campaign
  const input = {
    company_name: str(b.company_name, 120), industry: str(b.industry, 120), geography: str(b.geography, 120),
    icp_mode: b.icp_mode === 'human_defined' ? 'human_defined' : 'auto', icp_description: str(b.icp_description, 1500),
    customer_segment: str(b.customer_segment), known_pain_points: str(b.known_pain_points),
    recipient_roles: (Array.isArray(b.recipient_roles) ? b.recipient_roles : []).filter((r) => ROLES[r]).slice(0, 4),
    recipient_names: Object.fromEntries(Object.entries(b.recipient_names || {}).filter(([r, n]) => ROLES[r] && str(n)).map(([r, n]) => [r, str(n, 80)])),
    selected_lb_service: str(b.selected_lb_service, 12), campaign_objective: str(b.campaign_objective, 120) || d.campaign_objective,
    email_tone: str(b.email_tone, 80) || d.email_tone, language: str(b.language, 40) || d.language,
    word_limit: Math.min(120, Math.max(40, Number(b.word_limit) || d.word_limit)),
    cta_text: str(b.cta_text, 60) || d.cta_text, cta_url: str(b.cta_url, 500) || d.cta_url,
    signature: str(b.signature, 300) || d.signature,
    approved_case_study_ids: quotable(kb).map((c) => c.id),
  }
  if (input.icp_mode === 'human_defined' && !input.icp_description) throw fail('Describe the ICP, or switch to AI recommended')
  if (!input.cta_text) throw fail('CTA button text is required')
  if (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(input.cta_url)) throw fail('CTA destination must be a full web address starting with https://')
  return input
}

const view = (id) => {
  const run = runs.get(id)
  if (!run) throw fail('Run not found', 404)
  const { corpus, ...research } = run.research || {} // page text is for the server's fact check only
  return { ...run, research: run.research && research, drafts: drafts.forRun(id), cost: runCost(id) }
}
const owned = (req) => {
  const d = drafts.get(Number(req.params.id))
  if (!d) throw fail('Draft not found', 404)
  if (drafts.latest(d.run_id, d.role).id !== d.id) throw fail('A newer version of this draft exists. Refresh and try again', 409)
  return { d, run: runs.get(d.run_id) }
}

engine.get('/usage', wrap(async (_req, res) => res.json({ ...summary(), crawler: await firecrawlStatus() })))
const config = (kb) => ({ kb, roles: rolesOf(kb) })
engine.post('/detect', wrap(async (req, res) => res.json(await detectCompany(normalizeUrl(req.body?.company_url)))))
engine.get('/config', wrap((_req, res) => res.json(config(getKb()))))
engine.put('/config', requireAdmin, wrap((req, res) => res.json(config(saveKb(req.body || {}, req.user.email)))))
engine.get('/prompts', requireAdmin, wrap((_req, res) => res.json(listPrompts())))
engine.post('/prompts', requireAdmin, wrap((req, res) => res.json(savePrompts(req.body || {}, req.user.email))))
engine.post('/prompts/use', requireAdmin, wrap((req, res) => res.json(usePromptVersion(Number(req.body?.n)))))
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })
function startRun(req, url, fields, body) {
  // never drop a typed address silently: another one found on the website would take its place
  if (str(fields.contact_email) && !normalizeEmail(fields.contact_email)) throw fail(`“${str(fields.contact_email, 120)}” is not a usable email address`)
  const input = campaignInput({ company_name: fields.company, ...body }, getKb())
  const { id: leadId } = upsertCompany(url, fields)
  const active = q.get(`SELECT id FROM engine_runs WHERE lead_id=? AND status IN ('queued','researching','analyzing','mapping','drafting','validating')`, leadId)
  if (active) return { leadId, id: active.id }
  const id = runs.create({ owner: req.user.email, url, input, lead_id: leadId })
  q.run(`UPDATE leads SET status='queued' WHERE id=?`, leadId)
  enqueueRun(id)
  return { leadId, id }
}
engine.get('/companies', wrap((_req, res) => res.json(listCompanies())))
engine.get('/companies/:id/run', wrap((req, res) => {
  const r = q.get('SELECT id FROM engine_runs WHERE lead_id=? ORDER BY id DESC LIMIT 1', req.params.id)
  res.json(r ? view(r.id) : null)
}))
engine.post('/companies', wrap((req, res) => {
  const b = req.body || {}
  res.json(startRun(req, normalizeUrl(b.company_url), b, b))
}))
engine.post('/companies/import', upload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw fail('Upload an .xlsx or .csv file')
  campaignInput({}, getKb()) // fail early if the button text or link is missing
  const seen = new Set()
  let added = 0, skipped = 0
  const badEmails = []
  for (const r of await readRows(req.file)) {
    if (!r.website) continue
    let url
    try { url = normalizeUrl(r.website) } catch { skipped++; continue }
    if (seen.has(url)) continue
    seen.add(url)
    if (added >= 100) { skipped++; continue }
    const email = r.email && !normalizeEmail(r.email) ? '' : r.email
    if (r.email && !email) badEmails.push(r.email)
    startRun(req, url, { company: r.company, contact_name: r.contact, contact_email: email, contact_phone: r.phone }, {})
    added++
  }
  if (!added) throw fail('No valid websites found in the file')
  res.json({ added, skipped, badEmails })
}))
engine.patch('/companies/:id', wrap((req, res) => {
  const l = q.get('SELECT * FROM leads WHERE id=?', req.params.id)
  if (!l) throw fail('Company not found', 404)
  const b = req.body || {}
  const next = Object.fromEntries(['company', 'contact_name', 'contact_email', 'contact_phone', 'industry', 'geography'].map((k) => [k, b[k] === undefined ? l[k] || '' : str(b[k], 160).replace(/\s+/g, ' ')]))
  if (next.contact_email && !(next.contact_email = normalizeEmail(next.contact_email))) throw fail('That is not a valid email')
  if (next.contact_phone && !(next.contact_phone = normalizePhone(next.contact_phone))) throw fail('That is not a valid phone number')
  q.run(`UPDATE leads SET ${Object.keys(next).map((k) => `${k}=?`)}, updated_at=CURRENT_TIMESTAMP WHERE id=?`, ...Object.values(next), l.id)
  if (b.design !== undefined) {
    if (b.design && !Object.hasOwn(DESIGNS, b.design)) throw fail('Unknown email design')
    q.run('UPDATE leads SET design=? WHERE id=?', b.design || null, l.id)
  }
  logActivity(l.id, 'updated', b.design !== undefined ? 'Email design changed' : 'Company details edited')
  res.json({ ok: true })
}))
engine.delete('/companies/:id', requireAdmin, wrap((req, res) => {
  const l = q.get('SELECT domain FROM leads WHERE id=?', req.params.id)
  if (!l) throw fail('Company not found', 404)
  q.run('DELETE FROM engine_runs WHERE lead_id IN (SELECT id FROM leads WHERE domain=?)', l.domain)
  q.run('DELETE FROM leads WHERE domain=?', l.domain)
  res.json({ ok: true })
}))
engine.get('/runs', wrap((req, res) => res.json(runs.list(Number(req.query.lead) || null))))
engine.get('/runs/:id', wrap((req, res) => res.json(view(Number(req.params.id)))))
engine.post('/runs', wrap((req, res) => {
  const kb = getKb(), url = normalizeUrl(req.body?.company_url)
  const id = runs.create({ owner: req.user.email, url, input: campaignInput(req.body, kb), lead_id: upsertCompany(url, { company: req.body?.company_name }).id })
  enqueueRun(id)
  res.json({ id })
}))
engine.post('/runs/:id/retry', wrap((req, res) => {
  const run = view(Number(req.params.id))
  if (busy(run)) throw fail('This run is still working')
  enqueueRun(run.id)
  res.json({ id: run.id })
}))
engine.post('/runs/:id/cancel', wrap((req, res) => {
  const run = view(Number(req.params.id))
  if (!busy(run)) throw fail('This run has already finished')
  cancelRun(run.id)
  res.json(view(run.id))
}))
engine.delete('/runs/:id', requireAdmin, wrap((req, res) => { runs.remove(Number(req.params.id)); res.json({ ok: true }) }))

// Regenerate one role, reusing the research. Also used to switch opportunity, tone, length or CTA.
engine.post('/runs/:id/draft', wrap(async (req, res) => {
  const run = view(Number(req.params.id))
  if (busy(run)) throw fail('This run is still working')
  run.research = runs.get(run.id).research // with the page text the response leaves out
  const kb = getKb(), role = str(req.body?.role, 60), prev = drafts.latest(run.id, role)
  if (req.body?.campaign) run.input = campaignInput({ ...run.input, ...req.body.campaign }, kb)
  const part = ['subject', 'body'].includes(req.body?.part) ? req.body.part : undefined
  if (part && !prev) throw fail('Write the email first')
  const instruction = [part && `Change only the ${part === 'body' ? 'email body' : 'subject lines, and make them clearly different from the current ones'}.`, str(req.body?.instruction, 800)].filter(Boolean).join(' ')
  const d = await forRun(run.id, () => write({ run, kb, role, part, opportunityId: part ? prev.opportunity_id : req.body?.opportunity_id || prev?.opportunity_id, instruction, previous: instruction ? prev?.content : null }))
  if (req.body?.campaign) runs.update(run.id, { input: run.input })
  drafts.add(run.id, role, { ...d, origin: 'regenerated' })
  withdraw(run.lead_id)
  res.json(view(run.id))
}))

// Any change creates a new version and is re-validated, so an earlier approval never carries over.
engine.patch('/drafts/:id', wrap(async (req, res) => {
  const { d, run } = owned(req), b = req.body || {}
  const content = { ...d.content }
  if (b.cta_text !== undefined || b.cta_url !== undefined) {
    // only a saved button can be put on a draft, so every destination has been approved in Settings
    const c = getKb().campaign
    const saved = [...(c.buttons || []), { text: c.cta_text, url: c.cta_url }].find((x) => x.text === b.cta_text && x.url === b.cta_url)
    if (!saved) throw fail('Choose one of the buttons saved in Settings')
    content.cta_text = saved.text; content.cta_url = saved.url
  }
  if (b.subject !== undefined) content.subject = str(b.subject, 120)
  if (b.body !== undefined) { content.body = str(b.body, 2000); content.word_count = wordCount(content.body) }
  if (b.greeting !== undefined) content.greeting = str(b.greeting, 80) || 'Hello,'
  if (!content.subject || !content.body) throw fail('Subject and body cannot be empty')
  const sameButton = content.cta_text === d.content.cta_text && content.cta_url === d.content.cta_url
  if (sameButton && content.subject === d.content.subject && content.body === d.content.body && content.greeting === d.content.greeting) return res.json(view(run.id))
  const onlyPickedOption = sameButton && content.body === d.content.body && content.greeting === d.content.greeting && d.qa.subjects_checked && content.subject_options.some((s) => s.text === content.subject)
  const kb = getKb()
  const result = onlyPickedOption
    ? { qa: d.qa, status: !d.qa.hard_gate_failures.length && d.qa.total >= kb.thresholds.approve_score ? 'ready_for_review' : 'needs_review' }
    : await forRun(run.id, () => review({ draft: content, run, kb, ctx: context({ run, kb, role: d.role, opportunityId: d.opportunity_id }) }))
  // later rewrites for this company keep the chosen button
  if (!sameButton) runs.update(run.id, { input: { ...run.input, cta_text: content.cta_text, cta_url: content.cta_url } })
  drafts.add(run.id, d.role, { opportunity_id: d.opportunity_id, content, qa: result.qa, status: result.status, origin: 'edited' })
  withdraw(run.lead_id)
  res.json(view(run.id))
}))

engine.post('/drafts/:id/decision', wrap((req, res) => {
  const decision = req.body?.decision, force = decision === 'approved' && req.body?.force === true
  if (!['approved', 'rejected'].includes(decision)) throw fail('Unknown decision')
  if (force && req.user.role !== 'admin') throw fail('Only an admin can approve a draft that failed the checks', 403)
  const { d, run } = owned(req)
  if (decision === 'approved') {
    // a failed check stops a plain approval; an admin may overrule it (force), and that is recorded
    if (!force && d.qa.hard_gate_failures?.length) throw fail('This draft failed a required check, so it cannot be approved. Fix it first', 403)
    if (!force && d.status !== 'ready_for_review') throw fail('Only a draft that passed every check (score 85+, no blocking issue) can be approved')
    if (!force && !d.qa.subjects_checked) throw fail('This draft was checked before all subject lines were included. Use Regenerate, or edit and save it, to check it again', 403)
    if (!force) context({ run, kb: getKb(), role: d.role, opportunityId: d.opportunity_id }) // capability may have been withdrawn since
  }
  if (decision === 'approved') queueApproved(run, d)
  else withdraw(run.lead_id)
  drafts.setStatus(d.id, decision, req.user.email)
  // an override is always written to the company history, with what was ignored
  if (force && run.lead_id) logActivity(run.lead_id, 'override', `${req.user.email} approved version ${d.version} by override (score ${d.qa.total}). Failed checks: ${d.qa.hard_gate_failures?.join('; ') || 'none'}`.slice(0, 600))
  res.json(view(run.id))
}))

engine.get('/drafts/:id/export.:format', wrap((req, res) => {
  const { d, run } = owned(req), ex = EXPORTERS[req.params.format]
  if (!ex) throw fail('Unknown format', 404)
  if (!['approved', 'exported'].includes(d.status)) throw fail('Approve the draft before exporting it', 403)
  const body = ex.render(d, run)
  drafts.setStatus(d.id, 'exported')
  res.type(ex.type).attachment(`outreach-run${run.id}-v${d.version}.${req.params.format}`).send(body)
}))
