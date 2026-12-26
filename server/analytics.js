// Read-only figures, all computed from stored records. One company per website.
import express from 'express'
import { q } from './db.js'

export const analytics = express.Router()
const APPROVED = ['approved', 'exported']
const count = (map, key) => key && map.set(key, (map.get(key) || 0) + 1)
const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, value]) => ({ label, value }))

export function report(days) {
  const since = days ? `-${days - 1} days` : null
  const within = (col) => (since ? `date(${col},'localtime') >= date('now','localtime','${since}')` : '1=1')
  const leads = q.all(`SELECT id, industry, outreach_state FROM leads WHERE ${within('created_at')}`)
  const touches = q.all('SELECT lead_id, status, clicks, outcome FROM touches')
  const stages = ['Added', 'Researched', 'Email written', 'Approved', 'Sent', 'Clicked', 'Replied'].map((label) => ({ label, value: 0 }))
  const services = new Map(), industries = new Map(), blocks = new Map()
  const quality = { drafts: 0, total: 0, ready: 0, blocked: 0 }

  for (const l of leads) {
    const run = q.get('SELECT id, research_json, analysis_json FROM engine_runs WHERE lead_id=? ORDER BY id DESC LIMIT 1', l.id)
    const all = run ? q.all('SELECT role, version, status, opportunity_id, content_json, qa_json FROM engine_drafts WHERE run_id=? ORDER BY version', run.id) : []
    const latest = [...new Map(all.map((d) => [d.role, d])).values()]
    const mine = touches.filter((t) => t.lead_id === l.id), sent = mine.filter((t) => t.status === 'sent')
    // each step counts only if the one before it happened, so the funnel never widens
    const reached = [true, !!run?.research_json, latest.length > 0,
      latest.some((d) => APPROVED.includes(d.status)) || sent.length > 0, sent.length > 0,
      sent.some((t) => t.clicks > 0 || ['clicked', 'replied'].includes(t.outcome)),
      l.outreach_state === 'replied' || sent.some((t) => t.outcome === 'replied')]
    for (let i = 0; i < stages.length; i++) { if (!reached[i] && i < 6) break; if (reached[i]) stages[i].value++ }
    count(industries, l.industry)
    const opps = run?.analysis_json ? JSON.parse(run.analysis_json).opportunities : []
    for (const d of latest) {
      const qa = JSON.parse(d.qa_json)
      quality.drafts++; quality.total += qa.total
      if (!qa.hard_gate_failures.length && qa.total >= (qa.approve_score ?? 85)) quality.ready++
      else quality.blocked++
      // drop quoted text and figures so the same kind of problem groups together
      for (const f of qa.hard_gate_failures) count(blocks, String(f).replace(/["“].*?["”]/g, '…').replace(/\d+/g, 'N').slice(0, 90))
      count(services, opps.find((o) => o.id === d.opportunity_id)?.capability_name)
    }
  }

  const sent = q.all(`SELECT clicks, outcome FROM touches WHERE status='sent' AND ${within('sent_at')}`)
  const has = (...o) => sent.filter((t) => o.includes(t.outcome)).length
  const engagement = { sent: sent.length, clicked: sent.filter((t) => t.clicks > 0 || ['clicked', 'replied'].includes(t.outcome)).length, replied: has('replied'), unsubscribed: has('unsubscribed'), bounced: has('bounced') }

  const perDay = new Map(q.all(`SELECT date(created_at,'localtime') d, COUNT(DISTINCT COALESCE(lead_id, url)) n FROM engine_runs WHERE research_json IS NOT NULL GROUP BY d`).map((r) => [r.d, r.n]))
  const activity = q.all(`WITH RECURSIVE t(d) AS (SELECT date('now','localtime','-${(days && days <= 30 ? days : 30) - 1} days') UNION ALL SELECT date(d,'+1 day') FROM t WHERE d < date('now','localtime')) SELECT d FROM t`)
    .map(({ d }) => ({ label: d, value: perDay.get(d) || 0 }))
  const spend = q.get(`SELECT COALESCE(SUM(cost_usd),0) cost, COUNT(*) calls FROM ai_usage WHERE ${within('created_at')}`)
  const researched = q.get(`SELECT COUNT(*) n FROM engine_runs WHERE research_json IS NOT NULL AND ${within('created_at')}`).n

  return {
    stages, engagement, activity,
    quality: { ...quality, average: quality.drafts ? Math.round(quality.total / quality.drafts) : null },
    services: top(services, 8), industries: top(industries, 8), blocks: top(blocks, 5),
    spend: { cost: spend.cost, calls: spend.calls, runs: researched },
  }
}

analytics.get('/analytics', (req, res) => res.json(report([7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 0)))
