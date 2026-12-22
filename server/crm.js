import express from 'express'
import { q, db } from './db.js'
import { normalizeEmail, normalizePhone, mergeContacts } from './contacts.js'

export const STAGES = ['new', 'researched', 'contacted', 'engaged', 'qualified', 'proposal', 'customer', 'lost', 'unsubscribed']
const AUTO_RANK = { new: 0, researched: 1, contacted: 2, engaged: 3 }

export const logActivity = (leadId, type, text) => q.run('INSERT INTO activities(lead_id,type,text) VALUES(?,?,?)', leadId, type, String(text).slice(0, 1000))

/** Moves a lead forward automatically (never backwards, never out of manual stages). */
export function autoStage(leadId, target) {
  const l = q.get('SELECT stage FROM leads WHERE id=?', leadId)
  if (!l || !(l.stage in AUTO_RANK) || AUTO_RANK[target] <= AUTO_RANK[l.stage]) return
  q.run('UPDATE leads SET stage=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', target, leadId)
  logActivity(leadId, 'stage', `Stage moved to ${target} (automatic)`)
}
export function setStage(leadId, stage, auto = false) {
  const l = q.get('SELECT stage FROM leads WHERE id=?', leadId)
  if (!l || l.stage === stage) return
  q.run('UPDATE leads SET stage=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', stage, leadId)
  logActivity(leadId, 'stage', `Stage changed from ${l.stage} to ${stage}${auto ? ' (automatic)' : ''}`)
}

/** Stores discovered contacts, and fills the lead's primary email/phone when it has none. */
export function saveContacts(leadId, found) {
  const lead = q.get('SELECT * FROM leads WHERE id=?', leadId)
  const ins = (c) => q.run('INSERT OR IGNORE INTO contact_points(lead_id,type,value,source,label,confidence) VALUES(?,?,?,?,?,?)', leadId, c.type, c.value, c.source || '', c.label || '', c.confidence)
  const existing = []
  if (lead.contact_email) { const e = normalizeEmail(lead.contact_email); if (e) existing.push({ type: 'email', value: e, source: 'imported sheet', label: 'imported', confidence: 100 }) }
  if (lead.contact_phone) { const p = normalizePhone(lead.contact_phone); if (p) existing.push({ type: 'phone', value: p, source: 'imported sheet', label: 'imported', confidence: 100 }) }
  const merged = mergeContacts([existing, found])
  for (const c of merged) ins(c)
  // if the lead's saved phone was just merged into its international form, switch to that form
  const lp = lead.contact_phone && normalizePhone(lead.contact_phone)
  if (lp && !merged.some((c) => c.type === 'phone' && c.value === lp)) {
    const twin = merged.find((c) => c.type === 'phone' && c.value.endsWith(lp))
    if (twin) { q.run('UPDATE leads SET contact_phone=? WHERE id=?', twin.value, leadId); lead.contact_phone = twin.value }
  }
  const best = (type) => q.get(`SELECT * FROM contact_points WHERE lead_id=? AND type=? ORDER BY (label='company domain') DESC, confidence DESC, id LIMIT 1`, leadId, type)
  const filled = []
  if (!lead.contact_email) { const e = best('email'); if (e) { q.run('UPDATE leads SET contact_email=? WHERE id=?', e.value, leadId); filled.push(`email ${e.value}`) } }
  if (!lead.contact_phone) { const p = best('phone'); if (p) { q.run('UPDATE leads SET contact_phone=? WHERE id=?', p.value, leadId); filled.push(`phone ${p.value}`) } }
  const n = (t) => found.filter((c) => c.type === t).length
  logActivity(leadId, 'contacts', `Contact discovery found ${n('email')} email(s) and ${n('phone')} phone number(s)${filled.length ? `. Set primary: ${filled.join(', ')}` : ''}`)
}

const csvCell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }
export const crm = express.Router()
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

const LEAD_COLS = `l.id, l.batch_id, l.industry, l.geography, l.summary, l.company, l.domain, l.website, l.contact_name, l.contact_email, l.contact_phone, l.stage, l.source,
  l.fit_score, l.service, l.warm, l.outreach_state, l.status, l.updated_at,
  (SELECT COUNT(*) FROM contact_points c WHERE c.lead_id=l.id AND c.type='email') emails_found,
  (SELECT COUNT(*) FROM contact_points c WHERE c.lead_id=l.id AND c.type='phone') phones_found,
  (SELECT MAX(created_at) FROM activities a WHERE a.lead_id=l.id) last_activity`

crm.get('/crm/leads', (req, res) => {
  const where = [], args = []
  if (STAGES.includes(req.query.stage)) { where.push('l.stage=?'); args.push(req.query.stage) }
  if (req.query.q) { const like = `%${String(req.query.q).slice(0, 80)}%`; where.push('(l.company LIKE ? OR l.domain LIKE ? OR l.contact_email LIKE ? OR l.contact_phone LIKE ? OR l.contact_name LIKE ?)'); args.push(like, like, like, like, like) }
  res.json(q.all(`SELECT ${LEAD_COLS} FROM leads l ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.updated_at DESC LIMIT 1000`, ...args))
})
crm.get('/crm/summary', (_req, res) => {
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0]))
  for (const r of q.all('SELECT stage, COUNT(*) n FROM leads GROUP BY stage')) counts[r.stage] = r.n
  res.json({ stages: counts, customers: q.get('SELECT COUNT(*) n FROM customers').n, leads: Object.values(counts).reduce((a, b) => a + b, 0) })
})
crm.get('/crm/export.csv', (req, res) => {
  const customers = req.query.type === 'customers'
  const rows = customers ? q.all('SELECT * FROM customers ORDER BY id DESC') : q.all(`SELECT ${LEAD_COLS} FROM leads l ORDER BY l.updated_at DESC`)
  const cols = customers ? ['name', 'domain', 'contact_name', 'email', 'phone', 'plan', 'value', 'since', 'notes'] : ['company', 'website', 'industry', 'geography', 'contact_name', 'contact_email', 'contact_phone', 'stage', 'service', 'fit_score', 'warm', 'outreach_state', 'source', 'summary']
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${customers ? 'customers' : 'leads'}.csv"`)
  res.send([cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n'))
})

/* ---- one lead's CRM record ---- */
crm.get('/leads/:id/crm', (req, res) => {
  const l = q.get('SELECT id, stage, contact_email, contact_phone, domain FROM leads WHERE id=?', req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  const contacts = q.all('SELECT * FROM contact_points WHERE lead_id=? ORDER BY type, confidence DESC, id', l.id)
    .map((c) => ({ ...c, primary: (c.type === 'email' ? l.contact_email : l.contact_phone)?.toLowerCase() === c.value }))
  res.json({
    stage: l.stage, contacts,
    activities: q.all('SELECT * FROM activities WHERE lead_id=? ORDER BY id DESC LIMIT 200', l.id),
    customer: q.get('SELECT * FROM customers WHERE source_lead_id=? OR (domain=? AND domain<>\'\') LIMIT 1', l.id, l.domain) || null,
  })
})
crm.post('/leads/:id/stage', (req, res) => {
  const st = req.body?.stage
  if (!STAGES.includes(st)) return res.status(400).json({ error: 'Invalid stage' })
  if (!q.get('SELECT 1 x FROM leads WHERE id=?', req.params.id)) return res.status(404).json({ error: 'Not found' })
  if (st === 'customer') return res.status(400).json({ error: 'Use "Convert to customer" so the customer record is created' })
  setStage(Number(req.params.id), st)
  res.json({ ok: true })
})
crm.post('/leads/:id/notes', (req, res) => {
  const text = String(req.body?.text || '').trim()
  if (!text) return res.status(400).json({ error: 'Write a note first' })
  if (!q.get('SELECT 1 x FROM leads WHERE id=?', req.params.id)) return res.status(404).json({ error: 'Not found' })
  logActivity(Number(req.params.id), 'note', text)
  res.json({ ok: true })
})
crm.post('/leads/:id/contacts', (req, res) => {
  const type = req.body?.type === 'phone' ? 'phone' : 'email'
  const value = type === 'email' ? normalizeEmail(req.body?.value) : normalizePhone(req.body?.value)
  if (!value) return res.status(400).json({ error: `That is not a valid ${type}` })
  if (!q.get('SELECT 1 x FROM leads WHERE id=?', req.params.id)) return res.status(404).json({ error: 'Not found' })
  q.run('INSERT OR IGNORE INTO contact_points(lead_id,type,value,source,label,confidence) VALUES(?,?,?,?,?,?)', req.params.id, type, value, 'added manually', 'manual', 100)
  const column = type === 'email' ? 'contact_email' : 'contact_phone'
  q.run(`UPDATE leads SET ${column}=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND COALESCE(${column},'')=''`, value, req.params.id)
  logActivity(Number(req.params.id), 'contacts', `Added ${type} ${value}`)
  res.json({ ok: true })
})
crm.post('/contacts/:id/primary', (req, res) => {
  const c = q.get('SELECT * FROM contact_points WHERE id=?', req.params.id)
  if (!c) return res.status(404).json({ error: 'Not found' })
  q.run(`UPDATE leads SET ${c.type === 'email' ? 'contact_email' : 'contact_phone'}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, c.value, c.lead_id)
  logActivity(c.lead_id, 'contacts', `Primary ${c.type} set to ${c.value}`)
  res.json({ ok: true })
})
crm.delete('/contacts/:id', (req, res) => {
  const c = q.get('SELECT * FROM contact_points WHERE id=?', req.params.id)
  if (c) { q.run('DELETE FROM contact_points WHERE id=?', c.id); q.run(`UPDATE leads SET ${c.type === 'email' ? 'contact_email' : 'contact_phone'}='' WHERE id=? AND lower(${c.type === 'email' ? 'contact_email' : 'contact_phone'})=?`, c.lead_id, c.value) }
  res.json({ ok: true })
})

/* ---- lead → customer ---- */
crm.post('/leads/:id/convert', (req, res) => {
  const l = q.get('SELECT * FROM leads WHERE id=?', req.params.id)
  if (!l) return res.status(404).json({ error: 'Not found' })
  const b = req.body || {}
  const f = (k, n = 200) => String(b[k] ?? '').slice(0, n)
  const email = (l.contact_email || '').toLowerCase()
  const existing = q.get('SELECT id FROM customers WHERE source_lead_id=? OR (domain=? AND email=?)', l.id, l.domain, email)
  if (existing) q.run('UPDATE customers SET name=?, phone=?, contact_name=?, plan=?, value=?, notes=? WHERE id=?', l.company || l.domain, l.contact_phone || '', l.contact_name || '', f('plan'), f('value', 50), f('notes', 1000), existing.id)
  else q.run('INSERT INTO customers(domain,email,name,phone,contact_name,plan,value,notes,since,source_lead_id) VALUES(?,?,?,?,?,?,?,?,?,?)', l.domain, email, l.company || l.domain, l.contact_phone || '', l.contact_name || '', f('plan'), f('value', 50), f('notes', 1000), new Date().toISOString().slice(0, 10), l.id)
  q.run(`UPDATE touches SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE lead_id=? AND status IN ('pending_approval','approved')`, l.id)
  q.run(`UPDATE leads SET stage='customer', outreach_state='completed', updated_at=CURRENT_TIMESTAMP WHERE id=?`, l.id)
  q.run('UPDATE leads SET warm=1 WHERE domain=?', l.domain)
  logActivity(l.id, 'customer', `Converted to customer${f('plan') ? ` (${f('plan')}${f('value', 50) ? ', ' + f('value', 50) : ''})` : ''}`)
  res.json({ ok: true })
})

/* ---- customers ---- */
crm.get('/customers', (_req, res) => res.json(q.all('SELECT * FROM customers ORDER BY id DESC LIMIT 2000')))
crm.post('/customers/new', (req, res) => {
  const b = req.body || {}
  const f = (k, n = 200) => String(b[k] ?? '').trim().slice(0, n)
  const email = f('email') ? normalizeEmail(f('email')) : ''
  if (f('email') && !email) return res.status(400).json({ error: 'Invalid email' })
  let domain = ''
  if (f('website')) { try { domain = new URL(/^https?:/i.test(f('website')) ? f('website') : `https://${f('website')}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return res.status(400).json({ error: 'Invalid website' }) } }
  if (!f('name') && !domain && !email) return res.status(400).json({ error: 'Add at least a name, website or email' })
  const phone = f('phone') ? normalizePhone(f('phone')) : ''
  if (f('phone') && !phone) return res.status(400).json({ error: 'Invalid phone' })
  q.run('INSERT OR IGNORE INTO customers(domain,email,name,phone,contact_name,plan,value,notes,since) VALUES(?,?,?,?,?,?,?,?,?)', domain, email || '', f('name'), phone || '', f('contact_name'), f('plan'), f('value', 50), f('notes', 1000), new Date().toISOString().slice(0, 10))
  if (domain) q.run('UPDATE leads SET warm=1 WHERE domain=?', domain)
  res.json({ ok: true })
})
crm.patch('/customers/:id', (req, res) => {
  const c = q.get('SELECT * FROM customers WHERE id=?', req.params.id)
  if (!c) return res.status(404).json({ error: 'Not found' })
  const b = req.body || {}
  const f = (k, n = 200) => (typeof b[k] === 'string' ? b[k].trim().slice(0, n) : c[k] ?? '')
  q.run('UPDATE customers SET name=?, contact_name=?, plan=?, value=?, notes=?, phone=? WHERE id=?', f('name'), f('contact_name'), f('plan'), f('value', 50), f('notes', 1000), f('phone', 30), c.id)
  res.json({ ok: true })
})
