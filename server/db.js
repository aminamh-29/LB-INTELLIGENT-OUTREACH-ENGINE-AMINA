import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

fs.mkdirSync(path.resolve('data'), { recursive: true })
export const db = new DatabaseSync(path.resolve('data/app.db'))
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, pass_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customers(
  id INTEGER PRIMARY KEY, domain TEXT, email TEXT, name TEXT, UNIQUE(domain, email));
CREATE TABLE IF NOT EXISTS batches(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS leads(
  id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  website TEXT NOT NULL, domain TEXT NOT NULL, company TEXT, contact_name TEXT, contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'queued', error TEXT, step_note TEXT,
  pages_json TEXT, report_json TEXT, fit_score INTEGER, warm INTEGER DEFAULT 0, service TEXT,
  email_subject TEXT, email_body TEXT, review TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS leads_batch ON leads(batch_id);
CREATE TABLE IF NOT EXISTS touches(
  id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  step INTEGER NOT NULL, channel TEXT NOT NULL, case_type TEXT NOT NULL DEFAULT 'initial',
  subject TEXT, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_approval',
  token TEXT UNIQUE NOT NULL, clicks INTEGER NOT NULL DEFAULT 0, outcome TEXT NOT NULL DEFAULT 'none',
  sent_at TEXT, sent_via TEXT, note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(lead_id, step));
CREATE TABLE IF NOT EXISTS contact_points(
  id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL, value TEXT NOT NULL, source TEXT, label TEXT, confidence INTEGER DEFAULT 50,
  found_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(lead_id, type, value));
CREATE TABLE IF NOT EXISTS activities(
  id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS act_lead ON activities(lead_id);
CREATE TABLE IF NOT EXISTS templates(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'email', subject TEXT, body TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS suppressed(email TEXT PRIMARY KEY, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`)

for (const col of ["stage TEXT NOT NULL DEFAULT 'new'", "source TEXT NOT NULL DEFAULT 'import'", 'audit_json TEXT', 'proposal_json TEXT', 'contact_phone TEXT', "outreach_state TEXT NOT NULL DEFAULT 'none'"]) {
  try { db.exec(`ALTER TABLE leads ADD COLUMN ${col}`) } catch {}
}

for (const col of ['phone TEXT', 'contact_name TEXT', 'plan TEXT', 'value TEXT', 'notes TEXT', 'since TEXT', 'source_lead_id INTEGER']) {
  try { db.exec(`ALTER TABLE customers ADD COLUMN ${col}`) } catch {}
}

export const q = {
  all: (sql, ...a) => db.prepare(sql).all(...a),
  get: (sql, ...a) => db.prepare(sql).get(...a),
  run: (sql, ...a) => db.prepare(sql).run(...a),
}

export const DEFAULT_SETTINGS = {
  crawler: 'firecrawl',
  ai: 'anthropic',
  company: { name: 'Your Company', description: 'We help small businesses win more customers online.', whatsapp: '', senderName: '', address: '', phone: '', email: '' },
  proposal: {
    packageName: 'Standard SEO – 12 target keywords',
    price: 'Rs. 6,999 per month',
    basis: 'Ongoing Monthly',
    preparedBy: 'Digital Marketing | SEO | Website Optimization',
    scope: [
      { title: 'Technical SEO', text: 'Search Console and GA4 setup/monitoring, indexing and sitemap checks, robots.txt and canonical validation, 404/broken-link review, SSL issue investigation, mobile usability and performance monitoring.' },
      { title: 'On-Page SEO', text: 'Optimize meta titles, descriptions, H1-H3 headings, current product/category copy, keyword placement, internal links, URLs and image alt text on priority pages.' },
      { title: 'Off-Page SEO', text: 'Build relevant business citations, directories and quality-checked backlink placements, with ongoing link-profile review. Avoid automated or spammy link building.' },
      { title: 'Website Performance', text: 'Identify oversized images and slow pages; implement feasible basic optimizations and provide technical recommendations for hosting/developer-level fixes.' },
      { title: 'Reporting', text: 'Monitor 12 keyword positions, impressions, clicks, organic visits, indexing, completed tasks and backlinks; provide a monthly performance report.' },
    ],
    deliverables: [
      ['Keyword targeting and tracking', '12 keywords'], ['Priority page optimization', 'Up to 5 pages'], ['Meta titles and descriptions', 'Up to 5 pages'],
      ['Heading and existing page optimization', 'Included for selected pages'], ['Image alt text optimization', 'Up to 10 images'],
      ['Quality-checked backlink placements', '15 placements'], ['Internal linking', 'Included'], ['Technical SEO monitoring', 'Included'],
      ['Search Console and GA4 monitoring', 'Included'], ['SEO performance report', '1 report per month'],
    ],
    process: 'Assess and prioritize: Review indexing, technical issues and search data. Optimize: Improve selected product and category pages. Build authority: Pursue relevant backlinks. Measure and refine: Adjust monthly actions based on ranking, traffic and visibility trends.',
    terms: [
      'Services are provided on an ongoing monthly basis. GST, if applicable, is additional. Client must provide website and analytics access. Major redevelopment, paid ads, paid placements, premium third-party tools and extensive server-level repairs are outside this package and require separate approval.',
      'SEO outcomes depend on competition, search algorithms, website conditions and implementation. Specific rankings, traffic or sales volumes cannot be guaranteed. Blog writing and blog publishing are not included in this package.',
    ],
  },
  services: [
    { name: 'SEO', fixes: 'Messy or poorly optimised Google listing/snippet, weak titles and meta descriptions, thin pages' },
    { name: 'AI Sales Agent', fixes: 'Enquiries only possible through a contact form; slow or no instant reply to visitors' },
    { name: 'Video & Web Fixes', fixes: 'Broken or missing videos, broken pages, slow or outdated website elements' },
  ],
  emailBrand: { accent: '#E11D2E', buttonLabel: 'Chat with us on WhatsApp', signature: true, showHeader: true, logoText: '' },
  sequence: [
    { days: 3, channel: 'email' },
    { days: 3, channel: 'whatsapp' },
    { days: 5, channel: 'linkedin' },
    { days: 7, channel: 'email' },
  ],
  playbook: {
    ignored: 'They did not respond. Keep the same core idea but use a NEW subject line and a fresh opening sentence. Shorter than the first message. Do not guilt-trip and avoid the phrase "just following up".',
    opened: 'They engaged a little but did not act. Take a NEW angle or add proof: use a different concrete fact from their website, or an approved proof point. Never invent clients, numbers or results.',
    clicked: 'They showed interest (never say or hint that we can see this) but have not replied. Make replying effortless and offer a short conversation about the one opportunity raised.',
  },
  emailPrompt:
    'Write a short, friendly cold email (max 120 words). Open with one specific observation about their site that proves you looked. ' +
    'Mention the single problem and how our matched service fixes it. No hype, no fake claims, no attachments. ' +
    'End with a soft call to action inviting them to chat on WhatsApp. Plain text only.',
}

export function getSettings() {
  const row = q.get(`SELECT value FROM settings WHERE key='app'`)
  const saved = row ? JSON.parse(row.value) : {}
  return { ...DEFAULT_SETTINGS, ...saved, playbook: { ...DEFAULT_SETTINGS.playbook, ...saved.playbook }, emailBrand: { ...DEFAULT_SETTINGS.emailBrand, ...saved.emailBrand }, company: { ...DEFAULT_SETTINGS.company, ...saved.company }, proposal: { ...DEFAULT_SETTINGS.proposal, ...saved.proposal } }
}
export function saveSettings(s) {
  q.run(`INSERT INTO settings(key,value) VALUES('app',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, JSON.stringify(s))
}
