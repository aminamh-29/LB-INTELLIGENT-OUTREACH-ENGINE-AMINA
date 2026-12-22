// Google Lighthouse results for a company's website, through the PageSpeed Insights API.
// Stands alone: nothing here feeds research, scoring or emails.
import express from 'express'
import { db, q } from './db.js'

db.exec(`CREATE TABLE IF NOT EXISTS site_checks(
  lead_id INTEGER NOT NULL, strategy TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY(lead_id, strategy))`)

const STRATEGIES = ['mobile', 'desktop']
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo']
const METRICS = [['first-contentful-paint', 'First content'], ['largest-contentful-paint', 'Largest content'], ['total-blocking-time', 'Blocked time'], ['cumulative-layout-shift', 'Layout shift'], ['speed-index', 'Speed index']]

const plain = (s) => String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')

/** The parts of a Lighthouse report worth showing. */
export function summarise(report) {
  const audits = report?.audits || {}, cats = report?.categories || {}
  const scores = Object.fromEntries(CATEGORIES.map((c) => [c, cats[c]?.score == null ? null : Math.round(cats[c].score * 100)]))
  const metrics = METRICS.filter(([id]) => audits[id]?.displayValue).map(([id, label]) => ({ label, value: audits[id].displayValue, score: audits[id].score }))
  const issues = CATEGORIES.flatMap((c) => (cats[c]?.auditRefs || []).map((r) => ({ c, a: audits[r.id], weight: r.weight || 0 })))
    .filter(({ a }) => a && a.score != null && a.score < 0.9 && !['manual', 'notApplicable', 'informative'].includes(a.scoreDisplayMode) && !METRICS.some(([id]) => id === a.id))
    .sort((x, y) => (x.a.score - y.a.score) || y.weight - x.weight)
    .filter((x, i, all) => all.findIndex((y) => y.a.id === x.a.id) === i)
    .slice(0, 12).map(({ c, a }) => ({ category: c, title: plain(a.title), detail: plain(a.description).split('. ')[0], value: a.displayValue || '' }))
  return { scores, metrics, issues }
}

async function run(url, strategy) {
  const params = new URLSearchParams({ url, strategy })
  for (const c of CATEGORIES) params.append('category', c)
  if (process.env.PAGESPEED_API_KEY) params.set('key', process.env.PAGESPEED_API_KEY)
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`, { signal: AbortSignal.timeout(120000) }).catch(() => { throw new Error('Google did not answer in time. Try again') })
  if (res.status === 429) throw new Error(process.env.PAGESPEED_API_KEY ? 'Google’s daily limit is used up. Try again tomorrow' : 'Google’s limit for checks without a key is used up. Add a free PAGESPEED_API_KEY to .env and restart')
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.lighthouseResult) throw new Error(`Google could not check this website${data.error?.message ? `: ${data.error.message.slice(0, 200)}` : ''}`)
  return summarise(data.lighthouseResult)
}

const saved = (leadId) => Object.fromEntries(q.all('SELECT * FROM site_checks WHERE lead_id=?', leadId).map((r) => [r.strategy, { ...JSON.parse(r.result_json), at: r.created_at }]))

export const lighthouse = express.Router()
lighthouse.get('/leads/:id/lighthouse', (req, res) => res.json({ keyed: !!process.env.PAGESPEED_API_KEY, results: saved(Number(req.params.id)) }))
lighthouse.post('/leads/:id/lighthouse', async (req, res) => {
  const lead = q.get('SELECT id, website FROM leads WHERE id=?', Number(req.params.id))
  if (!lead) return res.status(404).json({ error: 'Not found' })
  const strategy = STRATEGIES.includes(req.body?.strategy) ? req.body.strategy : 'mobile'
  try {
    const result = await run(lead.website, strategy)
    q.run('INSERT INTO site_checks(lead_id,strategy,result_json,created_at) VALUES(?,?,?,?) ON CONFLICT(lead_id,strategy) DO UPDATE SET result_json=excluded.result_json, created_at=excluded.created_at', lead.id, strategy, JSON.stringify(result), new Date().toISOString())
    res.json({ keyed: !!process.env.PAGESPEED_API_KEY, results: saved(lead.id) })
  } catch (e) { res.status(400).json({ error: e.message }) }
})
