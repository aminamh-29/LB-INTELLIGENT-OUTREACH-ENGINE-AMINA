import { q, getSettings } from './db.js'
import { crawlSite, aiStructured } from './providers.js'
import { runAudit } from './audit.js'
import { saveContacts, autoStage, logActivity } from './crm.js'
import { fillTemplate, SEED_TEMPLATES, unquote } from './emailTemplate.js'

const touch = (id, fields) => {
  const keys = Object.keys(fields)
  q.run(`UPDATE leads SET ${keys.map((k) => `${k}=?`).join(',')}, updated_at=CURRENT_TIMESTAMP WHERE id=?`, ...keys.map((k) => fields[k]), id)
}

const ANALYSIS_TOOL = {
  name: 'submit_report',
  description: 'Submit the research report for this company.',
  schema: {
    type: 'object',
    required: ['summary', 'what_they_sell', 'who_buys', 'problems', 'matched_service', 'rationale', 'fit_score', 'hook'],
    properties: {
      summary: { type: 'string', description: '2-3 sentence overview of the business' },
      what_they_sell: { type: 'string' },
      who_buys: { type: 'string', description: 'Their target customers' },
      problems: {
        type: 'array',
        description: 'Only real, visible issues evidenced in the scraped content. Empty if none.',
        items: {
          type: 'object', required: ['issue', 'evidence'],
          properties: { issue: { type: 'string' }, evidence: { type: 'string', description: 'What on the site shows this' }, severity: { type: 'string', enum: ['low', 'medium', 'high'] } },
        },
      },
      matched_service: { type: 'string', description: 'Exactly one service name from the list, or "None" if no real problem maps to a service' },
      matched_problem: { type: 'string', description: 'The single problem that service fixes' },
      rationale: { type: 'string' },
      fit_score: { type: 'integer', description: '0-100: how strong the problem-service match is' },
      hook: { type: 'string', description: 'One specific, true observation to open the email with' },
    },
  },
}
const PROPOSAL_TOOL = {
  name: 'submit_proposal', description: 'Submit the SEO proposal content for this company.',
  schema: {
    type: 'object', required: ['objective', 'keywords', 'conclusion'],
    properties: {
      objective: { type: 'string', description: '2 sentences: what we will improve for this specific business' },
      keywords: { type: 'array', items: { type: 'string' }, description: 'Exactly 12 realistic target search keywords for their products/services and market' },
      conclusion: { type: 'string', description: '2 sentences wrapping up, specific to this client' },
    },
  },
}
const EMAIL_TOOL = {
  name: 'submit_email', description: 'Submit the drafted email.',
  schema: { type: 'object', required: ['subject', 'body'], properties: { subject: { type: 'string' }, body: { type: 'string' } } },
}

function cleanDomain(host) { return host.replace(/^www\./, '').toLowerCase() }

export function isWarm(lead) {
  const dom = cleanDomain(lead.domain)
  const em = (lead.contact_email || '').toLowerCase()
  return !!q.get('SELECT 1 x FROM customers WHERE domain=? OR (email<>\'\' AND email=?)', dom, em)
}

function footer(settings) {
  const wa = settings.company.whatsapp.replace(/\D/g, '')
  const lines = []
  if (wa) lines.push(`Chat with us on WhatsApp: https://wa.me/${wa}?text=${encodeURIComponent('Hi, I got your email')}`)
  lines.push('Not interested? Reply STOP and I will not email you again.')
  return '\n\n' + lines.join('\n')
}

export async function writeEmail(lead, settings, instruction = '') {
  const report = JSON.parse(lead.report_json)
  const system =
    `You write outreach emails for ${settings.company.name}. About us: ${settings.company.description}\n\n` +
    `STYLE INSTRUCTIONS FROM THE TEAM:\n${settings.emailPrompt}\n\n` +
    `Rules: never invent facts or results; use only the research given; do not include links, signature placeholders, or a WhatsApp link (added automatically). ` +
    `Sign off with the name "${settings.company.senderName || settings.company.name}".` +
    (lead.warm ? '\nThis company is already our customer: write a warm, appreciative note that references the relationship.' : '')
  const user =
    `Recipient company: ${lead.company || lead.domain}\n` +
    (lead.contact_name ? `Greet them as "Hi ${lead.contact_name.split(' ')[0]},"\n` : `No contact name is known: open with "Hi there," and never write "the team".\n`) +
    `Research report:\n${JSON.stringify(report, null, 2)}\n` +
    (lead.email_body && instruction ? `\nPrevious draft:\nSubject: ${lead.email_subject}\n${lead.email_body}\n\nRevise it. Reviewer feedback: ${instruction}\n` : '')
  const sender = settings.company.senderName || settings.company.name
  const check = (body) => {
    const t = String(body || '').trim()
    if (t.split(/\s+/).length < 40) return 'The email is too short or cut off'
    if (!/^(hi|hello|hey|dear)\b/i.test(t)) return 'It must start with a greeting such as "Hi there,"'
    if (!t.includes(sender)) return `It must end with the sign-off name "${sender}"`
    const beforeSign = t.slice(0, t.lastIndexOf(sender)).replace(/\s*(best|regards|thanks|cheers|sincerely)[,.]?\s*$/i, '').trim()
    if (!/[.!?]$/.test(beforeSign)) return 'The last sentence is cut off. Finish every sentence'
    return ''
  }
  let out, problem = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    out = await aiStructured(settings.ai, { system, user: user + (problem ? `\nYOUR PREVIOUS ANSWER WAS REJECTED: ${problem}. Fix it.` : ''), tool: EMAIL_TOOL })
    problem = check(unquote(out.body).replace(/\s*Not interested\?[\s\S]*$/i, '').replace(/\s*Chat with us on WhatsApp:.*$/im, ''))
    if (!problem) break
  }
  if (problem) {
    // the model kept producing a broken draft: fall back to the saved template so the email is always clean
    const tpl = q.get('SELECT * FROM templates ORDER BY id LIMIT 1') || SEED_TEMPLATES[0]
    return fillTemplate(tpl, lead, settings)
  }
  const body = unquote(unquote(out.body).replace(/\s*Not interested\?[\s\S]*$/i, '').replace(/\s*Chat with us on WhatsApp:.*$/im, '').trimEnd())
  return { subject: unquote(out.subject).slice(0, 200), body: body + footer(settings) }
}

export async function processLead(id) {
  const settings = getSettings()
  let lead = q.get('SELECT * FROM leads WHERE id=?', id)
  if (!lead) return
  try {
    touch(id, { status: 'crawling', error: null, step_note: `Reading ${lead.domain} with ${settings.crawler}` })
    const { pages, home, contacts } = await crawlSite(lead.website, settings.crawler)
    saveContacts(id, contacts)
    touch(id, { pages_json: JSON.stringify(pages), status: 'auditing', step_note: 'Running website audit (33 checks)' })
    let audit = null
    try { audit = await runAudit({ url: home.url, html: home.html, links: home.links, pages }) } catch (e) { console.error('audit failed', e.message) }
    if (audit) touch(id, { audit_json: JSON.stringify(audit) })
    touch(id, { status: 'analyzing', step_note: 'AI agent is researching the company' })

    const content = pages.map((p) => `# PAGE: ${p.url}\nTitle: ${p.title}\nMeta description: ${p.description}\n\n${p.markdown}`).join('\n\n---\n\n')
    const services = settings.services.map((s) => `- ${s.name}: fixes → ${s.fixes}`).join('\n')
    const report = await aiStructured(settings.ai, {
      system:
        `You are a sales researcher for ${settings.company.name} (${settings.company.description}). Analyse a prospect's website content.\n` +
        `Only report REAL, VISIBLE problems backed by evidence in the content (e.g. messy Google snippet/title, broken or missing video, form-only enquiries, no instant contact). Never speculate.\n` +
        `Match ONE problem to ONE of our services:\n${services}\nIf nothing real matches, use matched_service "None" and a low fit_score.`,
      user: `Website: ${lead.website}\n\n` +
        (audit ? `AUTOMATED AUDIT FINDINGS (verified by code, treat as evidence):\n${audit.items.filter((i) => i.status === 'issue').map((i) => `- ${i.task}: ${i.value}${i.comment ? ' (' + i.comment + ')' : ''}`).join('\n') || '- none'}\n\n` : '') +
        content.slice(0, 40000),
      tool: ANALYSIS_TOOL,
    })
    report.fit_score = Math.max(0, Math.min(100, Number(report.fit_score) || 0))
    const warm = isWarm(lead) ? 1 : 0
    touch(id, {
      report_json: JSON.stringify(report), fit_score: report.fit_score, service: report.matched_service, warm,
      status: 'writing', step_note: 'Drafting email',
    })
    lead = q.get('SELECT * FROM leads WHERE id=?', id)
    if (report.matched_service && report.matched_service !== 'None') {
      if (/seo/i.test(report.matched_service)) {
        touch(id, { step_note: 'Writing SEO proposal' })
        try {
          const ok = (t, minWords) => typeof t === 'string' && t.trim().split(/\s+/).length >= minWords && /[.!?]$/.test(t.trim())
          let prop, problem = ''
          for (let attempt = 0; attempt < 3; attempt++) {
            prop = await aiStructured(settings.ai, {
              system: `You write SEO proposal content for ${settings.company.name}. Be specific to the client's real products and market. Do not invent statistics or guarantees. "objective" must be two complete sentences of at least 30 words total, mentioning their products, search visibility, crawlability/performance and organic visitors. "conclusion" must also be two complete sentences of at least 25 words. Both must end with a full stop.`,
              user: `Client: ${lead.company || lead.domain} (${lead.website})\nReport: ${JSON.stringify(report)}\nAudit issues: ${(audit?.items || []).filter((i) => i.status === 'issue').map((i) => i.task).join(', ')}` + (problem ? `\nYOUR PREVIOUS ANSWER WAS REJECTED: ${problem}` : ''),
              tool: PROPOSAL_TOOL,
            })
            problem = [!ok(prop.objective, 25) && 'objective is too short or cut off', !ok(prop.conclusion, 20) && 'conclusion is too short or cut off', (prop.keywords || []).length < 12 && 'need exactly 12 keywords'].filter(Boolean).join('; ')
            if (!problem) break
          }
          const nm = lead.company || lead.domain
          if (!ok(prop.objective, 25)) prop.objective = `Improve ${nm}'s search visibility, fix the technical and on-page issues found in the audit, strengthen crawlability and website performance, and attract qualified organic visitors through consistent monthly SEO work.`
          if (!ok(prop.conclusion, 20)) prop.conclusion = `${settings.company.name} proposes a focused, affordable SEO programme to build ${nm}'s technical foundation and improve the relevance of its priority pages. Our team will review progress and provide transparent monthly reporting.`
          touch(id, { proposal_json: JSON.stringify(prop) })
        } catch (e) { console.error('proposal failed', e.message); touch(id, { proposal_json: null }) }
      }
      touch(id, { step_note: 'Drafting email' })
      const email = await writeEmail(lead, settings)
      touch(id, { email_subject: email.subject, email_body: email.body, review: 'pending' })
    }
    touch(id, { status: 'ready', step_note: null })
    autoStage(id, 'researched')
    logActivity(id, 'research', `Research complete (fit ${report.fit_score}/100, ${report.matched_service})`)
  } catch (e) {
    touch(id, { status: 'failed', error: String(e.message || e).slice(0, 500), step_note: null })
  }
}

/* One-by-one queue */
const queue = []
let running = false
export function enqueue(ids) {
  for (const id of ids) {
    if (queue.includes(id)) continue
    touch(id, { status: 'queued', error: null })
    queue.push(id)
  }
  pump()
}
async function pump() {
  if (running) return
  running = true
  while (queue.length) await processLead(queue.shift())
  running = false
}
export function resumeStuck() {
  const ids = q.all(`SELECT id FROM leads WHERE status IN ('queued','crawling','auditing','analyzing','writing')`).map((r) => r.id)
  if (ids.length) enqueue(ids)
}
