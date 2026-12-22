// Who changed what. Recorded centrally after a change succeeds, so no screen can forget to log.
import express from 'express'
import { q } from './db.js'

const byDraft = (id) => q.get('SELECT r.lead_id id FROM engine_drafts d JOIN engine_runs r ON r.id=d.run_id WHERE d.id=?', id)?.id
const byRun = (id) => q.get('SELECT lead_id id FROM engine_runs WHERE id=?', id)?.id
const byTouch = (id) => q.get('SELECT lead_id id FROM touches WHERE id=?', id)?.id
const person = (id) => q.get('SELECT email FROM users WHERE id=?', id)?.email || 'a user'
const lead = (id) => Number(id)

// [method, path, what happened, which company]. Request bodies are never stored, so no password can leak in.
const RULES = [
  ['POST', /^\/engine\/companies$/, () => 'Started research', (_m, body) => body?.leadId],
  ['POST', /^\/engine\/companies\/import$/, (_m, _b, r) => `Imported ${r?.added ?? ''} companies from a sheet`],
  ['PATCH', /^\/engine\/companies\/(\d+)$/, (_m, b) => (b.design !== undefined ? 'Changed the email design' : 'Edited company details'), (_m, _r, m) => lead(m[1])],
  ['DELETE', /^\/engine\/companies\/(\d+)$/, (m, _b, _r, name) => `Deleted company ${name || ''}`],
  ['POST', /^\/engine\/runs\/(\d+)\/draft$/, (_m, b) => (b.part === 'subject' ? 'Rewrote the subject lines' : b.part === 'body' ? 'Rewrote the email body' : 'Rewrote the email'), (_m, _r, m) => byRun(m[1])],
  ['POST', /^\/engine\/runs\/(\d+)\/cancel$/, () => 'Cancelled research', (_m, _r, m) => byRun(m[1])],
  ['POST', /^\/engine\/runs\/(\d+)\/retry$/, () => 'Ran research again', (_m, _r, m) => byRun(m[1])],
  ['PATCH', /^\/engine\/drafts\/(\d+)$/, (_m, b) => (b.cta_url ? 'Changed the email button' : b.body !== undefined ? 'Edited the email' : 'Changed the subject line'), (_m, _r, m) => byDraft(m[1])],
  ['POST', /^\/engine\/drafts\/(\d+)\/decision$/, (_m, b) => (b.decision === 'rejected' ? 'Rejected the email' : b.force ? 'Approved the email despite failed checks' : 'Approved the email'), (_m, _r, m) => byDraft(m[1])],
  ['PUT', /^\/engine\/config$/, () => 'Changed the offer, services or email settings'],
  ['POST', /^\/engine\/prompts$/, (_m, _b, r) => `Saved prompt version ${r?.current ?? ''}`],
  ['POST', /^\/engine\/prompts\/use$/, (_m, b) => (Number(b.n) ? `Switched to prompt version ${Number(b.n)}` : 'Switched to the built-in prompts')],
  ['POST', /^\/brand\/logo(\/website)?$/, () => 'Changed the logo'],
  ['DELETE', /^\/brand\/logo$/, () => 'Removed the logo'],
  ['POST', /^\/leads\/(\d+)\/lighthouse$/, () => 'Ran a Lighthouse check', (_m, _r, m) => lead(m[1])],
  ['PUT', /^\/settings$/, () => 'Changed follow-up or provider settings'],
  ['POST', /^\/leads\/(\d+)\/plan-next$/, () => 'Drafted a follow-up', (_m, _r, m) => lead(m[1])],
  ['POST', /^\/leads\/(\d+)\/outreach-state$/, (_m, b) => `Set sending to ${String(b.state).slice(0, 20)}`, (_m, _r, m) => lead(m[1])],
  ['POST', /^\/leads\/(\d+)\/stage$/, (_m, b) => `Moved to stage ${String(b.stage).slice(0, 20)}`, (_m, _r, m) => lead(m[1])],
  ['POST', /^\/leads\/(\d+)\/notes$/, () => 'Added a note', (_m, _r, m) => lead(m[1])],
  ['POST', /^\/leads\/(\d+)\/contacts$/, () => 'Added a contact', (_m, _r, m) => lead(m[1])],
  ['POST', /^\/leads\/(\d+)\/convert$/, () => 'Converted to a client', (_m, _r, m) => lead(m[1])],
  ['PATCH', /^\/leads\/(\d+)$/, () => 'Edited company details', (_m, _r, m) => lead(m[1])],
  ['PATCH', /^\/touches\/(\d+)$/, () => 'Edited a message', (_m, _r, m) => byTouch(m[1])],
  ['POST', /^\/touches\/(\d+)\/review$/, (_m, b) => (b.decision === 'approved' ? 'Approved a message' : 'Rejected a message'), (_m, _r, m) => byTouch(m[1])],
  ['POST', /^\/touches\/(\d+)\/send$/, (_m, b) => (b.method === 'smtp' ? 'Sent an email' : 'Marked a message as sent'), (_m, _r, m) => byTouch(m[1])],
  ['POST', /^\/touches\/(\d+)\/outcome$/, (_m, b) => `Recorded: ${String(b.outcome).slice(0, 20)}`, (_m, _r, m) => byTouch(m[1])],
  ['POST', /^\/touches\/(\d+)\/regenerate$/, () => 'Rewrote a message', (_m, _r, m) => byTouch(m[1])],
  ['POST', /^\/contacts\/(\d+)\/primary$/, () => 'Changed the main contact'],
  ['DELETE', /^\/contacts\/(\d+)$/, () => 'Removed a contact'],
  ['POST', /^\/customers$/, () => 'Added a client'],
  ['DELETE', /^\/customers\/(\d+)$/, () => 'Removed a client'],
  ['POST', /^\/users$/, (_m, _b, r) => `Added user ${r?.email || ''}`],
  ['PATCH', /^\/users\/(\d+)$/, (m, b) => `Changed the role of ${person(m[1])} to ${['admin', 'reviewer'].includes(b.role) ? b.role : 'operator'}`],
  ['POST', /^\/users\/(\d+)\/password$/, (m) => `Reset the password for ${person(m[1])}`],
  ['DELETE', /^\/users\/(\d+)$/, (_m, _b, _r, name) => `Removed user ${name || ''}`],
  ['POST', /^\/me\/password$/, () => 'Changed their password'],
]

export function recordChanges(req, res, next) {
  if (req.method === 'GET') return next()
  const url = req.path.replace(/\/+$/, '').toLowerCase()
  const rule = RULES.find(([method, re]) => method === req.method && re.test(url))
  if (!rule) return next()
  const [method, re, what, which] = rule, m = url.match(re)
  const body = req.body || {}
  // names and links that will be gone once the change has happened
  const id = m[1]
  const name = method === 'DELETE' && url.startsWith('/engine/companies/') ? q.get('SELECT domain FROM leads WHERE id=?', id)?.domain : method === 'DELETE' && url.startsWith('/users/') ? person(id) : ''
  let reply
  const send = res.json.bind(res)
  res.json = (data) => { reply = data; return send(data) }
  res.on('finish', () => {
    if (res.statusCode >= 400) return
    try {
      const leadId = which?.(body, reply, m)
      q.run('INSERT INTO audit_log(user_email,action,lead_id) VALUES(?,?,?)', req.user.email, what(m, body, reply, name).trim(), leadId || null)
    } catch (e) { console.error('audit:', e.message) }
  })
  next()
}

export const audit = express.Router()
// Non-admins see their own changes; admins see everyone's. History of one company is visible to all who can open it.
audit.get('/audit', (req, res) => {
  const where = [], args = []
  const leadId = Number(req.query.lead)
  if (leadId) { where.push('a.lead_id=?'); args.push(leadId) }
  else if (req.user.role !== 'admin') { where.push('a.user_email=?'); args.push(req.user.email) }
  else if (req.query.user) { where.push('a.user_email=?'); args.push(String(req.query.user)) }
  res.json(q.all(`SELECT a.id, a.user_email, a.action, a.lead_id, a.created_at, l.company, l.domain, u.name FROM audit_log a
    LEFT JOIN leads l ON l.id=a.lead_id LEFT JOIN users u ON u.email=a.user_email ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.id DESC LIMIT 300`, ...args))
})
