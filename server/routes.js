import express from 'express'
import ExcelJS from 'exceljs'
import { ZipArchive } from 'archiver'
import { auditPdf, proposalPdf } from './pdf.js'
import { crm } from './crm.js'
import { brandedSettings } from './engine/brand.js'
import { engine } from './engine/routes.js'
import { isEngineFirstEmail, matchesCheckedDraft } from './engine/companies.js'
import { renderEmail, fillTemplate, SEED_TEMPLATES, DESIGNS } from './emailTemplate.js'
import { q, db, getSettings, saveSettings } from './db.js'
import { verifyPassword, startSession, endSession, requireAuth, requireAdmin, loginLimiter, signupLimiter, hashPassword } from './auth.js'
import { users } from './users.js'
import { lighthouse } from './lighthouse.js'
import { brandFiles, logoFile } from './brandfiles.js'
import { enforceRole } from './roles.js'
import { recordChanges, audit } from './changelog.js'
import { analytics } from './analytics.js'
import { providerStatus } from './providers.js'
import { writeEmail, isWarm } from './pipeline.js'
import { applyTracking, syncInitialTouch, draftNext, regenerateTouch, sendEmail, markSent, logOutcome, smtpReady, smtpIsLocalTest, publicUrl, isSuppressed, allowWhatsApp } from './outreach.js'

export const api = express.Router()
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

/* ---- auth ---- */
api.post('/login', loginLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const u = q.get('SELECT * FROM users WHERE email=?', email)
  if (!u || !verifyPassword(String(req.body?.password || ''), u.pass_hash)) return res.status(401).json({ error: 'Invalid email or password' })
  if (u.role === 'pending') return res.status(403).json({ error: 'Your account is waiting for an admin to approve it' })
  startSession(res, u.id)
  q.run('UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?', u.id)
  res.json({ id: u.id, email: u.email, name: u.name, role: u.role })
})
// Self sign-up: the account has no access until an admin gives it a role on the Users page.
api.post('/signup', signupLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(), password = String(req.body?.password || '')
  const name = String(req.body?.name || '').trim().slice(0, 80)
  if (!/^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 200) return res.status(400).json({ error: 'Enter a valid email' })
  if (password.length < 10 || password.length > 200) return res.status(400).json({ error: 'Use at least 10 characters' })
  if (q.get('SELECT 1 x FROM users WHERE email=?', email)) return res.status(409).json({ error: 'An account with that email already exists' })
  q.run(`INSERT INTO users(email,name,pass_hash,role) VALUES(?,?,?,'pending')`, email, name || email.split('@')[0], hashPassword(password))
  res.json({ ok: true })
})
api.post('/logout', (req, res) => { endSession(req, res); res.json({ ok: true }) })
api.use(requireAuth)
api.get('/me', (req, res) => res.json(req.user))
api.use(enforceRole)
api.use(recordChanges)
api.use(audit)
api.use(users)
api.use(brandFiles)
api.use(lighthouse)
api.use(analytics)
api.use(crm)
api.use('/engine', engine)

/* ---- settings ---- */
api.get('/settings', (_req, res) => res.json({ settings: getSettings(), providers: { ...providerStatus(), smtp: smtpReady(), smtpTest: smtpReady() && smtpIsLocalTest(), publicUrl: publicUrl() } }))
api.put('/settings', requireAdmin, (req, res) => {
  const b = req.body || {}
  const cur = getSettings()
  const s = {
    crawler: ['firecrawl', 'basic'].includes(b.crawler) ? b.crawler : cur.crawler,
    ai: ['anthropic', 'openai', 'gemini', 'nvidia'].includes(b.ai) ? b.ai : cur.ai,
    company: { ...cur.company, ...Object.fromEntries(['name', 'description', 'whatsapp', 'senderName', 'address', 'phone', 'email'].filter((k) => typeof b.company?.[k] === 'string').map((k) => [k, b.company[k].slice(0, 1000)])) },
    services: Array.isArray(b.services) ? b.services.slice(0, 20).map((x) => ({ name: String(x.name || '').slice(0, 100), fixes: String(x.fixes || '').slice(0, 500) })).filter((x) => x.name) : cur.services,
    proposal: { ...cur.proposal, ...Object.fromEntries(['packageName', 'price', 'basis', 'preparedBy'].filter((k) => typeof b.proposal?.[k] === 'string').map((k) => [k, b.proposal[k].slice(0, 300)])) },
    emailBrand: { ...cur.emailBrand, ...(Object.hasOwn(DESIGNS, b.emailBrand?.design ?? '') ? { design: b.emailBrand.design } : {}), ...(/^#[0-9a-f]{6}$/i.test(b.emailBrand?.color) ? { color: b.emailBrand.color } : {}), ...(typeof b.emailBrand?.accent === 'string' && /^#[0-9a-f]{6}$/i.test(b.emailBrand.accent) ? { accent: b.emailBrand.accent } : {}), ...(typeof b.emailBrand?.buttonLabel === 'string' ? { buttonLabel: b.emailBrand.buttonLabel.slice(0, 60) } : {}), ...(typeof b.emailBrand?.logoText === 'string' ? { logoText: b.emailBrand.logoText.slice(0, 60) } : {}), ...(typeof b.emailBrand?.signature === 'boolean' ? { signature: b.emailBrand.signature } : {}), ...(typeof b.emailBrand?.showHeader === 'boolean' ? { showHeader: b.emailBrand.showHeader } : {}) },
    sequence: Array.isArray(b.sequence) ? b.sequence.slice(0, 8).map((x) => ({ days: Math.max(1, Math.min(60, Number(x.days) || 3)), channel: ['email', 'whatsapp', 'linkedin', 'call'].includes(x.channel) ? x.channel : 'email' })) : cur.sequence,
    playbook: { ...cur.playbook, ...Object.fromEntries(['ignored', 'opened', 'clicked'].filter((k) => typeof b.playbook?.[k] === 'string').map((k) => [k, b.playbook[k].slice(0, 2000)])) },
    emailPrompt: typeof b.emailPrompt === 'string' ? b.emailPrompt.slice(0, 5000) : cur.emailPrompt,
  }
  saveSettings(s)
  res.json({ settings: s })
})

/* ---- customers (history / warm check) ---- */
const normDomain = (v) => { try { return new URL(/^https?:/i.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return '' } }
api.post('/customers', (req, res) => {
  const tokens = String(req.body?.text || '').split(/[\s,;]+/).filter(Boolean).slice(0, 2000)
  let added = 0
  for (const t of tokens) {
    const isEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)
    const domain = isEmail ? t.split('@')[1].toLowerCase() === 'gmail.com' ? '' : t.split('@')[1].toLowerCase() : normDomain(t)
    const email = isEmail ? t.toLowerCase() : ''
    if (!domain && !email) continue
    added += q.run('INSERT OR IGNORE INTO customers(domain,email) VALUES(?,?)', domain, email).changes
  }
  res.json({ added })
})
api.delete('/customers/:id', requireAdmin, (req, res) => { q.run('DELETE FROM customers WHERE id=?', req.params.id); res.json({ ok: true }) })

/* ---- batches ---- */
const LIST_COLS = 'id,website,domain,company,contact_name,contact_email,contact_phone,stage,status,error,step_note,fit_score,warm,service,email_subject,review,updated_at'
api.get('/batches/:id', (req, res) => {
  const batch = q.get('SELECT * FROM batches WHERE id=?', req.params.id)
  if (!batch) return res.status(404).json({ error: 'Not found' })
  res.json({ batch, leads: q.all(`SELECT ${LIST_COLS} FROM leads WHERE batch_id=? ORDER BY warm DESC, fit_score DESC, id`, batch.id) })
})
const csvCell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }
api.get('/batches/:id/export.csv', (req, res) => {
  const where = req.query.approved ? `AND review='approved'` : ''
  const rows = q.all(`SELECT * FROM leads WHERE batch_id=? ${where} ORDER BY warm DESC, fit_score DESC`, req.params.id)
  const cols = ['company', 'website', 'contact_name', 'contact_email', 'warm', 'fit_score', 'service', 'status', 'review', 'email_subject', 'email_body']
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="batch-${req.params.id}.csv"`)
  res.send(csv)
})

/* ---- leads ---- */
const getLead = (id) => {
  const l = q.get('SELECT * FROM leads WHERE id=?', id)
  if (!l) return null
  return { ...l, report: l.report_json ? JSON.parse(l.report_json) : null, audit: l.audit_json ? JSON.parse(l.audit_json) : null, proposal: l.proposal_json ? JSON.parse(l.proposal_json) : null, pages: l.pages_json ? JSON.parse(l.pages_json).map((p) => ({ url: p.url, title: p.title })) : [], report_json: undefined, pages_json: undefined, audit_json: undefined, proposal_json: undefined }
}
api.get('/leads/:id', (req, res) => {
  const l = getLead(req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  const st = getSettings()
  res.json({ ...l, template: { company: st.company, proposal: st.proposal } })
})
const slug = (d) => String(d).replace(/[^a-z0-9.-]/gi, '_')
const sendPdf = (res, name, buf) => { res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="${name}"`); res.send(buf) }
api.get('/leads/:id/audit.pdf', wrap(async (req, res) => {
  const l = getLead(req.params.id)
  if (!l?.audit) return res.status(404).json({ error: 'No audit yet' })
  sendPdf(res, `Site-Audit-${slug(l.domain)}.pdf`, await auditPdf(l))
}))
api.get('/leads/:id/proposal.pdf', wrap(async (req, res) => {
  const l = getLead(req.params.id)
  if (!l?.proposal) return res.status(404).json({ error: 'No proposal for this lead (generated for SEO matches)' })
  sendPdf(res, `SEO-Proposal-${slug(l.domain)}.pdf`, await proposalPdf(l, getSettings()))
}))
api.get('/batches/:id/pdfs.zip', wrap(async (req, res) => {
  const ids = q.all(`SELECT id FROM leads WHERE batch_id=? AND status='ready' ORDER BY fit_score DESC`, req.params.id).map((r) => r.id)
  if (!ids.length) return res.status(404).json({ error: 'Nothing ready yet' })
  const st = getSettings()
  res.setHeader('Content-Type', 'application/zip')
  res.setHeader('Content-Disposition', `attachment; filename="batch-${Number(req.params.id)}-reports.zip"`)
  const zip = new ZipArchive({ zlib: { level: 6 } })
  zip.on('error', () => res.end())
  zip.pipe(res)
  for (const id of ids) {
    const l = getLead(id)
    if (l.audit) zip.append(await auditPdf(l), { name: `${slug(l.domain)}/Site-Audit-${slug(l.domain)}.pdf` })
    if (l.proposal) zip.append(await proposalPdf(l, st), { name: `${slug(l.domain)}/SEO-Proposal-${slug(l.domain)}.pdf` })
  }
  await zip.finalize()
}))
api.get('/leads/:id/audit.xlsx', wrap(async (req, res) => {
  const l = getLead(req.params.id)
  if (!l?.audit) return res.status(404).json({ error: 'No audit yet' })
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Basic Website Audit')
  ws.columns = [{ width: 6 }, { width: 46 }, { width: 28 }, { width: 70 }]
  const GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF38761D' } }
  const bar = (text, size) => { const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, 4); r.getCell(1).fill = GREEN; r.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size }; r.getCell(1).alignment = { horizontal: 'center' } }
  bar('Basic Website Audit', 16)
  const u = ws.addRow([l.website]); ws.mergeCells(u.number, 1, u.number, 4); u.getCell(1).alignment = { horizontal: 'center' }
  const h = ws.addRow(['No', 'Task', 'Status', 'Comments']); h.eachCell((c) => { c.fill = GREEN; c.font = { bold: true, color: { argb: 'FFFFFFFF' } } })
  let sec = ''
  const safe = (v) => (/^[=+\-@]/.test(String(v)) ? `'${v}` : String(v ?? ''))
  for (const it of l.audit.items) {
    if (it.section !== sec && it.section !== 'Measurement') { sec = it.section; bar(sec, 11) }
    const r = ws.addRow([it.no, it.task, safe(it.value), safe(it.comment)])
    if (it.status === 'issue') r.getCell(3).font = { color: { argb: 'FFFF0000' } }
    if (it.status === 'manual') r.getCell(3).font = { color: { argb: 'FF7F7F7F' }, italic: true }
    r.eachCell((c) => { c.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }; c.alignment = { wrapText: true, vertical: 'top' } })
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="audit-${l.domain}.xlsx"`)
  await wb.xlsx.write(res); res.end()
}))
api.patch('/leads/:id', (req, res) => {
  const { email_subject, email_body, contact_name, contact_email, contact_phone } = req.body || {}
  const l = q.get('SELECT * FROM leads WHERE id=?', req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  if (email_body !== undefined && !String(email_body).trim() && l.email_body) return res.status(400).json({ error: 'The email body cannot be empty' })
  q.run(`UPDATE leads SET email_subject=?, email_body=?, contact_name=?, contact_email=?, contact_phone=?, review=?, warm=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
    String(email_subject ?? l.email_subject ?? '').slice(0, 200), String(email_body ?? l.email_body ?? '').slice(0, 8000),
    String(contact_name ?? l.contact_name ?? '').slice(0, 200), String(contact_email ?? l.contact_email ?? '').slice(0, 200),
    String(contact_phone ?? l.contact_phone ?? '').replace(/[^\d+]/g, '').slice(0, 20),
    (email_subject !== undefined || email_body !== undefined) ? 'pending' : l.review,
    isWarm({ domain: l.domain, contact_email: contact_email ?? l.contact_email }) ? 1 : 0, l.id)
  if (email_subject !== undefined || email_body !== undefined) syncInitialTouch(q.get('SELECT * FROM leads WHERE id=?', l.id), 'pending')
  res.json(getLead(l.id))
})
api.post('/leads/:id/review', (req, res) => {
  const d = req.body?.decision
  if (!['approved', 'rejected', 'pending'].includes(d)) return res.status(400).json({ error: 'Invalid decision' })
  const l = q.get('SELECT email_body, contact_email FROM leads WHERE id=?', req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  if (d === 'approved' && !l.email_body) return res.status(400).json({ error: 'No email to approve' })
  q.run('UPDATE leads SET review=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', d, req.params.id)
  syncInitialTouch(q.get('SELECT * FROM leads WHERE id=?', req.params.id), d)
  res.json(getLead(req.params.id))
})
api.post('/leads/:id/regenerate', wrap(async (req, res) => {
  const lead = q.get('SELECT * FROM leads WHERE id=?', req.params.id)
  if (!lead?.report_json) return res.status(400).json({ error: 'Run research first' })
  const email = await writeEmail(lead, getSettings(), String(req.body?.instruction || '').slice(0, 1000))
  q.run(`UPDATE leads SET email_subject=?, email_body=?, review='pending', updated_at=CURRENT_TIMESTAMP WHERE id=?`, email.subject, email.body, lead.id)
  res.json(getLead(lead.id))
}))

/* ---- outreach: touches, approval, sending, outcomes ---- */
const TOUCH_SELECT = `SELECT t.*, l.company, l.domain, l.website, l.contact_name, l.contact_email, l.contact_phone, l.warm, l.outreach_state, l.batch_id
  FROM touches t JOIN leads l ON l.id=t.lead_id`
api.get('/outreach/summary', (_req, res) => res.json({ approval: q.get("SELECT COUNT(*) n FROM touches WHERE status='pending_approval'").n, ready: q.get("SELECT COUNT(*) n FROM touches WHERE status='approved'").n }))
api.get('/outreach', (_req, res) => res.json(q.all(`${TOUCH_SELECT} ORDER BY t.updated_at DESC LIMIT 500`)))
api.get('/leads/:id/touches', (req, res) => {
  const l = q.get('SELECT warm, outreach_state, contact_phone FROM leads WHERE id=?', req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  const touches = q.all('SELECT * FROM touches WHERE lead_id=? ORDER BY step', req.params.id)
  res.json({ touches, state: l.outreach_state, contact_phone: l.contact_phone, whatsappAllowed: allowWhatsApp(l, touches) })
})
api.post('/leads/:id/plan-next', wrap(async (req, res) => {
  try { res.json(await draftNext(Number(req.params.id), { channel: ['email', 'whatsapp', 'linkedin', 'call'].includes(req.body?.channel) ? req.body.channel : undefined })) }
  catch (e) { res.status(400).json({ error: e.message }) }
}))
api.post('/leads/:id/outreach-state', (req, res) => {
  const st = req.body?.state
  if (!['active', 'paused'].includes(st)) return res.status(400).json({ error: 'Invalid state' })
  const l = q.get('SELECT outreach_state FROM leads WHERE id=?', req.params.id)
  if (!l || ['replied', 'unsubscribed', 'bounced'].includes(l.outreach_state)) return res.status(400).json({ error: 'Outreach is stopped for this lead' })
  q.run('UPDATE leads SET outreach_state=? WHERE id=?', st, req.params.id)
  res.json({ ok: true })
})
const EDIT_ON_EMAIL_TAB = 'This first email is checked before approval. Change it on the Email tab, where the checks run'
const unchecked = (t) => isEngineFirstEmail(t) && !matchesCheckedDraft(t)
const getTouch = (id) => q.get(`${TOUCH_SELECT} WHERE t.id=?`, id)
api.patch('/touches/:id', (req, res) => {
  const t = q.get('SELECT * FROM touches WHERE id=?', req.params.id)
  if (!t) return res.status(404).json({ error: 'Not found' })
  if (t.status === 'sent') return res.status(400).json({ error: 'Already sent' })
  if (req.body?.body !== undefined && !String(req.body.body).trim()) return res.status(400).json({ error: 'The message cannot be empty' })
  if (isEngineFirstEmail(t) && ((req.body?.subject ?? t.subject) !== t.subject || (req.body?.body ?? t.body) !== t.body)) return res.status(403).json({ error: EDIT_ON_EMAIL_TAB })
  q.run(`UPDATE touches SET subject=?, body=?, status='pending_approval', updated_at=CURRENT_TIMESTAMP WHERE id=?`, String(req.body?.subject ?? t.subject ?? '').slice(0, 200), (() => { const b = String(req.body?.body ?? t.body).slice(0, 8000); return t.channel === 'email' ? applyTracking(b, t.token, t.cta_url) : b })(), t.id)
  res.json(getTouch(t.id))
})
api.post('/touches/:id/review', (req, res) => {
  const d = req.body?.decision
  const t = q.get('SELECT * FROM touches WHERE id=?', req.params.id)
  if (!t) return res.status(404).json({ error: 'Not found' })
  if (t.status === 'sent') return res.status(400).json({ error: 'Already sent' })
  if (!['approved', 'rejected'].includes(d)) return res.status(400).json({ error: 'Invalid decision' })
  if (d === 'approved' && t.status === 'cancelled') return res.status(400).json({ error: 'This attempt was cancelled' })
  if (d === 'approved' && unchecked(t)) return res.status(403).json({ error: EDIT_ON_EMAIL_TAB })
  q.run('UPDATE touches SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', d === 'approved' ? 'approved' : 'rejected', t.id)
  if (t.step === 1) q.run('UPDATE leads SET review=? WHERE id=?', d, t.lead_id)
  res.json(getTouch(t.id))
})
api.post('/touches/:id/regenerate', wrap(async (req, res) => {
  const first = q.get('SELECT * FROM touches WHERE id=?', req.params.id)
  if (first && isEngineFirstEmail(first)) return res.status(403).json({ error: EDIT_ON_EMAIL_TAB })
  try { await regenerateTouch(Number(req.params.id), String(req.body?.instruction || '').slice(0, 1000)); res.json(getTouch(req.params.id)) }
  catch (e) { res.status(400).json({ error: e.message }) }
}))
api.post('/touches/:id/send', wrap(async (req, res) => {
  const t = q.get('SELECT * FROM touches WHERE id=?', req.params.id)
  if (!t) return res.status(404).json({ error: 'Not found' })
  if (t.status !== 'approved') return res.status(400).json({ error: 'Only approved messages can be sent' })
  if (unchecked(t)) return res.status(403).json({ error: EDIT_ON_EMAIL_TAB })
  const lead = q.get('SELECT * FROM leads WHERE id=?', t.lead_id)
  if (['replied', 'unsubscribed', 'bounced'].includes(lead.outreach_state)) return res.status(400).json({ error: `Outreach stopped (${lead.outreach_state})` })
  if (t.channel === 'email' && isSuppressed(lead.contact_email)) return res.status(400).json({ error: 'This address has unsubscribed' })
  const method = req.body?.method === 'smtp' ? 'smtp' : 'manual'
  if (method === 'smtp') {
    if (t.channel !== 'email') return res.status(400).json({ error: 'Only email can be sent automatically' })
    const attachments = []
    if (req.body?.attach) {
      const full = getLead(lead.id), st = getSettings()
      if (full.audit) attachments.push({ filename: `Site-Audit-${slug(lead.domain)}.pdf`, content: await auditPdf(full) })
      if (full.proposal) attachments.push({ filename: `SEO-Proposal-${slug(lead.domain)}.pdf`, content: await proposalPdf(full, st) })
    }
    try { await sendEmail(t, lead, attachments) } catch (e) { return res.status(400).json({ error: `Send failed: ${e.message}` }) }
  }
  markSent(t, method === 'smtp' ? 'smtp' : 'manual')
  res.json(getTouch(t.id))
}))
api.post('/touches/:id/outcome', (req, res) => {
  const o = req.body?.outcome
  const t = q.get('SELECT * FROM touches WHERE id=?', req.params.id)
  if (!t) return res.status(404).json({ error: 'Not found' })
  if (t.status !== 'sent') return res.status(400).json({ error: 'Log outcomes after sending' })
  if (!['none', 'opened', 'clicked', 'replied', 'unsubscribed', 'bounced'].includes(o)) return res.status(400).json({ error: 'Invalid outcome' })
  logOutcome(t, o)
  res.json(getTouch(t.id))
})
/* ---- email preview + template library ---- */
if (!q.get('SELECT 1 x FROM templates')) for (const t of SEED_TEMPLATES) q.run('INSERT INTO templates(name,channel,subject,body) VALUES(?,?,?,?)', t.name, t.channel, t.subject, t.body)
api.get('/email/designs', (_req, res) => res.json(Object.entries(DESIGNS).map(([id, d]) => ({ id, name: d.name, note: d.note }))))
api.post('/email/preview', (req, res) => {
  const st = brandedSettings(Number(req.body?.lead_id) || undefined)
  if (req.body?.brand && typeof req.body.brand === 'object') st.emailBrand = { ...st.emailBrand, ...req.body.brand }
  res.json({ html: renderEmail({ subject: String(req.body?.subject || '').slice(0, 300), body: String(req.body?.body || '').slice(0, 10000), settings: st }).html })
})
api.get('/templates', (_req, res) => res.json(q.all('SELECT * FROM templates ORDER BY id')))
api.post('/templates', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80), body = String(req.body?.body || '').trim().slice(0, 8000)
  if (!name || !body) return res.status(400).json({ error: 'A template needs a name and a body' })
  res.json({ id: Number(q.run('INSERT INTO templates(name,channel,subject,body) VALUES(?,?,?,?)', name, 'email', String(req.body?.subject || '').slice(0, 200), body).lastInsertRowid) })
})
api.patch('/templates/:id', (req, res) => {
  const t = q.get('SELECT * FROM templates WHERE id=?', req.params.id)
  if (!t) return res.status(404).json({ error: 'Not found' })
  q.run('UPDATE templates SET name=?, subject=?, body=? WHERE id=?', String(req.body?.name ?? t.name).slice(0, 80), String(req.body?.subject ?? t.subject ?? '').slice(0, 200), String(req.body?.body ?? t.body).slice(0, 8000), t.id)
  res.json({ ok: true })
})
api.delete('/templates/:id', requireAdmin, (req, res) => { q.run('DELETE FROM templates WHERE id=?', req.params.id); res.json({ ok: true }) })
api.post('/leads/:id/apply-template', (req, res) => {
  const lead = q.get('SELECT * FROM leads WHERE id=?', req.params.id), tpl = q.get('SELECT * FROM templates WHERE id=?', req.body?.template_id)
  if (!lead || !tpl) return res.status(404).json({ error: 'Not found' })
  res.json(fillTemplate(tpl, lead, brandedSettings()))
})
api.get('/suppressed', (_req, res) => res.json(q.all('SELECT * FROM suppressed ORDER BY created_at DESC LIMIT 1000')))
