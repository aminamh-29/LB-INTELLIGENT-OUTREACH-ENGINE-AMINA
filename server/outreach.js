import crypto from 'node:crypto'
import express from 'express'
import nodemailer from 'nodemailer'
import { q, getSettings } from './db.js'
import { aiStructured } from './providers.js'
import { autoStage, setStage, logActivity } from './crm.js'
import { renderEmail, unquote } from './emailTemplate.js'
import { brandedSettings } from './engine/brand.js'
import { logoFile } from './brandfiles.js'
import { checkFacts } from './engine/factcheck.js'

/* ------------------------------------------------------------------ config */
export const publicUrl = () => (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '')
export const smtpReady = () => !!(process.env.SMTP_HOST && process.env.SMTP_FROM)
export const smtpIsLocalTest = () => /^(localhost|127\.0\.0\.1)$/.test(process.env.SMTP_HOST || '')
const newToken = () => crypto.randomBytes(16).toString('base64url')
const RANK = { none: 0, opened: 1, clicked: 2 }
const ACTIVE_STATES = ['active']

export const isSuppressed = (email) => !!email && !!q.get('SELECT 1 x FROM suppressed WHERE email=?', email.toLowerCase())
const suppress = (email, reason) => email && q.run('INSERT OR IGNORE INTO suppressed(email,reason) VALUES(?,?)', email.toLowerCase(), reason)
const setState = (leadId, state) => q.run('UPDATE leads SET outreach_state=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', state, leadId)
const touchRow = (id, f) => {
  const k = Object.keys(f)
  q.run(`UPDATE touches SET ${k.map((x) => `${x}=?`).join(',')}, updated_at=CURRENT_TIMESTAMP WHERE id=?`, ...k.map((x) => f[x]), id)
}

/** Adds the tracked WhatsApp link and unsubscribe link to an email body. */
/** Points our own links at the address in use now, in case PUBLIC_URL changed after the message was drafted. */
export const currentLinks = (body, tok) => String(body).replace(/https?:\/\/[^\s()\[\]]+?\/(r|u)\/([\w-]+)/g, (all, kind, found) => (found === tok ? `${publicUrl()}/${kind}/${tok}` : all))

export function applyTracking(body, tok, ctaUrl) {
  const tracked = `${publicUrl()}/r/${tok}`
  let out = body.replace(/https:\/\/wa\.me\/[^\s)\]]+/g, tracked)
  if (ctaUrl) out = out.split(`](${ctaUrl})`).join(`](${tracked})`)
  out = out.replace(/Not interested\?[^\n]*/i, `Not interested? Reply STOP or unsubscribe here: ${publicUrl()}/u/${tok}`)
  return out
}
/* ------------------------------------------------ initial email → touch #1 */
export function syncInitialTouch(lead, decision) {
  const t = q.get('SELECT * FROM touches WHERE lead_id=? AND step=1', lead.id)
  if (decision === 'approved') {
    if (t && t.status === 'sent') return t
    const tok = t?.token || newToken()
    const body = applyTracking(lead.email_body, tok)
    if (t) touchRow(t.id, { subject: lead.email_subject, body, status: 'approved' })
    else q.run(`INSERT INTO touches(lead_id,step,channel,case_type,subject,body,status,token) VALUES(?,?,?,?,?,?,?,?)`, lead.id, 1, 'email', 'initial', lead.email_subject, body, 'approved', tok)
    if (lead.outreach_state === 'none') setState(lead.id, 'active')
    logActivity(lead.id, 'outreach', 'First email approved')
  } else if (t && t.status !== 'sent') {
    touchRow(t.id, { status: 'cancelled' })
  }
}

/* -------------------------------------------------------- follow-up drafts */
const TOUCH_TOOL = {
  name: 'submit_message', description: 'Submit the drafted outreach message.',
  schema: { type: 'object', required: ['body'], properties: { subject: { type: 'string', description: 'Email subject only; empty for other channels' }, body: { type: 'string' } } },
}
const CHANNEL_RULES = {
  email: 'Channel: EMAIL. Plain text, max 100 words. Provide a subject. Do not include links or a signature block other than the sign-off name (a button and an opt-out line are added automatically).',
  whatsapp: 'Channel: WHATSAPP message sent from us to someone who already engaged with us. Casual and warm, max 60 words, no subject, no links, no emojis spam.',
  linkedin: 'Channel: LINKEDIN message. Max 280 characters, no subject, no links, one specific observation and one soft question.',
  call: 'Channel: PHONE CALL. Write a short call script as 5 bullet points: opener, the one finding, the offer, a question, a polite close. No subject.',
}

const bestOutcome = (touches) => touches.filter((t) => t.status === 'sent').reduce((b, t) => (RANK[t.outcome] > RANK[b] ? t.outcome : b), 'none')
export const allowWhatsApp = (lead, touches) => !!lead.warm || bestOutcome(touches) === 'clicked'

async function generate({ lead, touches, caseType, channel, instruction, previous }) {
  const run = q.get('SELECT research_json FROM engine_runs WHERE lead_id=? AND research_json IS NOT NULL ORDER BY id DESC LIMIT 1', lead.id)
  const evidence = run ? JSON.parse(run.research_json).evidence : []
  const settings = brandedSettings()
  const report = lead.report_json ? JSON.parse(lead.report_json) : {}
  const audit = !run && lead.audit_json ? JSON.parse(lead.audit_json) : null // old audit flow only
  const issues = (audit?.items || []).filter((i) => i.status === 'issue').map((i) => `${i.task}: ${i.value}${i.comment ? ` (${i.comment})` : ''}`)
  const history = touches.filter((t) => t.status === 'sent').map((t) => `Attempt ${t.step} via ${t.channel} (outcome: ${t.outcome}):\n${t.subject ? 'Subject: ' + t.subject + '\n' : ''}${t.body.slice(0, 700)}`).join('\n\n')
  const system =
    `You write outreach follow-ups for ${settings.company.name}. About us: ${settings.company.description}\n` +
    `Sign off with the name "${settings.company.senderName || settings.company.name}" (not for LinkedIn, WhatsApp or call scripts).\n` +
    `${CHANNEL_RULES[channel]}\n\nCASE INSTRUCTIONS:\n${settings.playbook[caseType] || settings.playbook.ignored}\n\n` +
    `Start with the greeting. Rules: use only facts from the research and audit. Never invent clients, results or numbers. Never repeat the previous messages' wording. Do not pressure. Never mention or hint that you know whether they opened, viewed or clicked anything.` +
    (lead.warm ? '\nThis company is already our customer: keep the tone warm and appreciative.' : '')
  const user =
    `Company: ${lead.company || lead.domain} (${lead.website})\nContact: ${lead.contact_name || 'unknown (use "Hi there,")'}\n` +
    `Offering: ${report.matched_service}\nResearch (facts quoted from their website): ${JSON.stringify(report)}\n${issues.length ? 'Audit issues:\n' + issues.map((i) => '- ' + i).join('\n') + '\n' : ''}\n` +
    (evidence.length ? `Exact quotes from their website (the ONLY facts you may state about them): ${JSON.stringify(evidence.map((e) => e.excerpt))}\n` : '') +
    `Previous attempts:\n${history || 'none'}\n` +
    (previous ? `\nCurrent draft to revise:\n${previous}\nReviewer feedback: ${instruction}\n` : '')
  const prevSubjects = touches.map((t) => (t.subject || '').trim().toLowerCase()).filter(Boolean)
  const greeting = lead.contact_name ? `Hi ${lead.contact_name.split(' ')[0]},` : 'Hi there,'
  const needsGreeting = channel === 'email' || channel === 'whatsapp'
  let out, problem = '', unsupported = []
  for (let attempt = 0; attempt < 3; attempt++) {
    out = await aiStructured(settings.ai, { system, user: user + (problem ? `\nYOUR PREVIOUS ANSWER WAS REJECTED: ${problem}\nFix this.` : ''), tool: TOUCH_TOOL })
    const subj = unquote(out.subject).toLowerCase()
    const body = unquote(out.body)
    problem = ''
    if (channel === 'email' && (!subj || prevSubjects.includes(subj))) problem = `The subject must be new and different from: ${prevSubjects.join(' | ') || 'none'}.`
    else if ((channel === 'email' || channel === 'whatsapp') && body.split(/\s+/).length < (channel === 'email' ? 35 : 12)) problem = 'The message is too short or cut off. Write complete sentences.'
    else if (channel === 'email' && !/[.!?]$/.test(body.slice(0, Math.max(body.lastIndexOf(settings.company.senderName || settings.company.name), 0)).replace(/\s*(best|regards|thanks|cheers|sincerely)[,.]?\s*$/i, '').trim()) && body.includes(settings.company.senderName || settings.company.name)) problem = 'The last sentence is cut off. Finish every sentence.'
    else if (needsGreeting && !/^(hi|hello|hey|dear)\b/i.test(body)) problem = `The message must start with the greeting "${greeting}".`
    else if (channel === 'email' && !body.includes(settings.company.senderName || settings.company.name)) problem = `The email must end with the sign-off name "${settings.company.senderName || settings.company.name}".`
    if (!problem && run) {
      unsupported = (await checkFacts({ subject: subj, body, company: lead.company || lead.domain, evidence })).problems
      if (unsupported.length) problem = `${unsupported.join('; ')}. Remove or replace these; state only what the quotes support.`
    }
    if (!problem) break
  }
  let body = unquote(out.body)
  if (channel === 'email' && !body.includes(settings.company.senderName || settings.company.name)) body += `\n\nBest,\n${settings.company.senderName || settings.company.name}`
  if (channel === 'email') body = unquote(body.replace(/\s*Not interested\?[\s\S]*$/i, '').replace(/\s*Chat with us on WhatsApp:.*$/im, '').trimEnd()) + `\n\n[${settings.cta.text}](${settings.cta.url})\n\nNot interested? Reply STOP and we will not email you again.`
  const check = !run ? 'Not fact-checked: there is no research on record for this company.' : unsupported.length ? `Check before approving. ${unsupported.join('; ')}` : 'Fact check passed: statements about them trace to their website.'
  return { check, subject: channel === 'email' ? (unquote(out.subject) || `Quick note for ${lead.company || lead.domain}`).slice(0, 200) : '', body }
}

const mutex = { busy: Promise.resolve() }
const serial = (fn) => (mutex.busy = mutex.busy.then(fn, fn))

/** Creates the next attempt as a draft that waits for human approval. */
export function draftNext(leadId, { channel: forced } = {}) {
  return serial(async () => {
    const lead = q.get('SELECT * FROM leads WHERE id=?', leadId)
    if (!lead) throw new Error('Lead not found')
    if (!lead.report_json) throw new Error('Run research first')
    if (['replied', 'unsubscribed', 'bounced'].includes(lead.outreach_state)) throw new Error(`Outreach stopped (${lead.outreach_state})`)
    const touches = q.all('SELECT * FROM touches WHERE lead_id=? ORDER BY step', leadId)
    const last = touches[touches.length - 1]
    if (!last) throw new Error('Approve the first email before planning follow-ups')
    if (last.status !== 'sent') throw new Error('Finish the current attempt (approve and send it) first')
    const settings = getSettings()
    const step = last.step + 1
    const seq = settings.sequence[step - 2]
    if (!seq) { setState(leadId, 'completed'); throw new Error('Sequence finished: no more attempts planned') }
    let channel = forced || seq.channel, note = ''
    if (channel === 'whatsapp' && !allowWhatsApp(lead, touches)) { channel = 'email'; note = 'Planned as WhatsApp, switched to email: WhatsApp is only used after they click our link or if they are an existing customer.' }
    if (channel === 'email' && isSuppressed(lead.contact_email)) throw new Error('This email address has unsubscribed')
    const best = bestOutcome(touches)
    const caseType = best === 'clicked' ? 'clicked' : best === 'opened' ? 'opened' : 'ignored'
    const msg = await generate({ lead, touches, caseType, channel })
    const tok = newToken()
    const cta = channel === 'email' ? brandedSettings().cta.url : null
    const body = cta ? applyTracking(msg.body, tok, cta) : msg.body
    q.run(`INSERT INTO touches(lead_id,step,channel,case_type,subject,body,status,token,note,cta_url) VALUES(?,?,?,?,?,?,?,?,?,?)`, leadId, step, channel, caseType, msg.subject, body, 'pending_approval', tok, [note, msg.check].filter(Boolean).join(' '), cta)
    setState(leadId, 'active')
    logActivity(leadId, 'outreach', `Attempt ${step} drafted (${channel}, case: ${caseType}), waiting for approval`)
    return q.get('SELECT * FROM touches WHERE lead_id=? AND step=?', leadId, step)
  })
}

export function regenerateTouch(id, instruction) {
  return serial(async () => {
    const t = q.get('SELECT * FROM touches WHERE id=?', id)
    if (!t || t.status === 'sent') throw new Error('Cannot redraft this message')
    const lead = q.get('SELECT * FROM leads WHERE id=?', t.lead_id)
    const touches = q.all('SELECT * FROM touches WHERE lead_id=? AND step<? ORDER BY step', t.lead_id, t.step)
    const msg = await generate({ lead, touches, caseType: t.case_type === 'initial' ? 'ignored' : t.case_type, channel: t.channel, instruction, previous: `${t.subject ? 'Subject: ' + t.subject + '\n' : ''}${t.body}` })
    touchRow(id, { subject: msg.subject, body: t.channel === 'email' ? applyTracking(msg.body, t.token, brandedSettings().cta.url) : msg.body, note: msg.check, status: 'pending_approval' })
    return q.get('SELECT * FROM touches WHERE id=?', id)
  })
}

/* ----------------------------------------------------------------- sending */
let transport
export async function sendEmail(t, lead, attachments = []) {
  t = { ...t, body: currentLinks(t.body, t.token) }
  if (!smtpReady()) throw new Error('SMTP is not configured')
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(lead.contact_email || '')) throw new Error('This lead has no valid email address')
  if (isSuppressed(lead.contact_email)) throw new Error('This email address has unsubscribed')
  transport ??= nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, secure: Number(process.env.SMTP_PORT) === 465, ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } } : {}) })
  await transport.sendMail({
    from: process.env.SMTP_FROM, to: lead.contact_email, subject: t.subject, ...(() => {
      // the logo travels inside the message, so it shows without a public address
      const settings = brandedSettings(lead.id), logo = settings.emailBrand.logoUrl && logoFile()
      if (logo) { settings.emailBrand = { ...settings.emailBrand, logoUrl: 'cid:brand-logo' }; attachments = [...attachments, { filename: `logo.${logo.ext}`, path: logo.file, cid: 'brand-logo' }] }
      const r = renderEmail({ subject: t.subject, body: t.body, settings })
      return { text: r.text, html: r.html, attachments }
    })(),
    headers: { 'List-Unsubscribe': `<${publicUrl()}/u/${t.token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  })
}

export function markSent(t, via) {
  touchRow(t.id, { status: 'sent', sent_at: new Date().toISOString(), sent_via: via })
  const lead = q.get('SELECT outreach_state FROM leads WHERE id=?', t.lead_id)
  if (!['replied', 'unsubscribed', 'bounced'].includes(lead.outreach_state)) setState(t.lead_id, 'active')
  autoStage(t.lead_id, 'contacted')
  logActivity(t.lead_id, 'outreach', `Attempt ${t.step} sent via ${t.channel} (${via === 'smtp' ? 'from company address' : 'sent manually'})`)
}

/* ---------------------------------------------------------------- outcomes */
export function logOutcome(t, outcome) {
  const lead = q.get('SELECT * FROM leads WHERE id=?', t.lead_id)
  if (outcome === 'opened' || outcome === 'clicked') {
    if (RANK[outcome] > RANK[t.outcome]) { touchRow(t.id, { outcome }); logActivity(t.lead_id, 'outcome', `Attempt ${t.step} ${outcome === 'clicked' ? 'link clicked' : 'opened'}`); autoStage(t.lead_id, 'engaged') }
    return
  }
  touchRow(t.id, { outcome })
  logActivity(t.lead_id, 'outcome', `Attempt ${t.step} outcome: ${outcome}${outcome === 'replied' ? ' (a human takes over)' : ''}`)
  const cancelOpen = () => q.run(`UPDATE touches SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE lead_id=? AND status IN ('pending_approval','approved')`, t.lead_id)
  if (outcome === 'replied') { setState(t.lead_id, 'replied'); cancelOpen(); autoStage(t.lead_id, 'engaged') }              // a human takes over
  else if (outcome === 'unsubscribed') { suppress(lead.contact_email, 'unsubscribed'); setState(t.lead_id, 'unsubscribed'); cancelOpen(); setStage(t.lead_id, 'unsubscribed', true) }
  else if (outcome === 'bounced') { suppress(lead.contact_email, 'bounced'); setState(t.lead_id, 'bounced'); cancelOpen() }
}

/* --------------------------------------------------------------- scheduler */
export async function schedulerTick() {
  const settings = getSettings()
  const leads = q.all(`SELECT id FROM leads WHERE outreach_state IN (${ACTIVE_STATES.map(() => '?').join(',')})`, ...ACTIVE_STATES)
  for (const { id } of leads) {
    const touches = q.all('SELECT * FROM touches WHERE lead_id=? ORDER BY step', id)
    const last = touches[touches.length - 1]
    if (!last || last.status !== 'sent' || !last.sent_at) continue
    const seq = settings.sequence[last.step - 1]
    if (!seq) continue
    if (Date.now() < new Date(last.sent_at).getTime() + seq.days * 86400000) continue
    try { await draftNext(id) } catch (e) { console.error(`scheduler lead ${id}:`, e.message) }
  }
}
export const startScheduler = () => setInterval(() => schedulerTick().catch((e) => console.error(e)), 10 * 60 * 1000)

/* ------------------------------------------- public tracking (no auth) */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const BOT = /bot|crawl|spider|preview|scanner|prefetch|headless|proofpoint|mimecast|barracuda|safelinks|python|curl|go-http/i
const page = (title, inner) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><body style="font-family:system-ui;max-width:420px;margin:15vh auto;padding:0 20px;text-align:center;color:#222">${inner}</body>`

export const publicRoutes = express.Router()
publicRoutes.get('/r/:token', (req, res) => {
  const t = q.get('SELECT * FROM touches WHERE token=?', req.params.token)
  const settings = getSettings()
  const wa = (settings.company.whatsapp || '').replace(/\D/g, '')
  if (t?.status === 'sent' && !BOT.test(req.headers['user-agent'] || '')) {
    q.run('UPDATE touches SET clicks=clicks+1 WHERE id=?', t.id)
    logOutcome(t, 'clicked')
  }
  if (t?.cta_url) return res.redirect(302, t.cta_url)
  if (!wa) return res.send(page('Thanks', `<h2>Thanks!</h2><p>${esc(settings.company.name)} will be in touch.</p>`))
  const text = encodeURIComponent(`Hi ${settings.company.name}, I got your email and would like to chat.`)
  res.redirect(302, `https://wa.me/${wa}?text=${text}`)
})
publicRoutes.get('/u/:token', (req, res) => {
  const t = q.get('SELECT id FROM touches WHERE token=?', req.params.token)
  if (!t) return res.status(404).send(page('Not found', '<p>This link is not valid.</p>'))
  res.send(page('Unsubscribe', `<h2>Unsubscribe</h2><p>Stop all emails from ${esc(brandedSettings().company.name)}?</p><form method="post"><button style="padding:10px 18px;font-size:16px">Yes, unsubscribe me</button></form>`))
})
publicRoutes.post('/u/:token', (req, res) => {
  const t = q.get('SELECT * FROM touches WHERE token=?', req.params.token)
  if (t) logOutcome(t, 'unsubscribed')
  res.send(page('Unsubscribed', '<h2>Done</h2><p>You will not receive any more emails from us.</p>'))
})
