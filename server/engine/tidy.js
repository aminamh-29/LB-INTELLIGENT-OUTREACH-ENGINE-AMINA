// Keeps one clean record per company. Runs at startup and is safe to run again.
import fs from 'node:fs'
import path from 'node:path'
import { db, q } from '../db.js'
import { STAGES, logActivity } from '../crm.js'

const FILL = ['company', 'contact_name', 'contact_email', 'contact_phone', 'industry', 'geography', 'summary']
const rank = (stage) => (['lost', 'unsubscribed'].includes(stage) ? 99 : STAGES.indexOf(stage))

export function mergeDuplicates() {
  const dupes = q.all('SELECT domain FROM leads GROUP BY domain HAVING COUNT(*) > 1')
  if (dupes.length) {
    fs.mkdirSync(path.resolve('data/backups'), { recursive: true })
    db.exec(`VACUUM INTO '${path.resolve(`data/backups/app-${Date.now()}.db`).replace(/'/g, "''")}'`)
  }
  for (const { domain } of dupes) {
    const rows = q.all(`SELECT l.*, (SELECT MAX(id) FROM engine_runs r WHERE r.lead_id=l.id) run, (SELECT COUNT(*) FROM touches t WHERE t.lead_id=l.id AND t.status='sent') sent
      FROM leads l WHERE domain=? ORDER BY sent DESC, run DESC, id DESC`, domain)
    const [keep, ...others] = rows
    db.exec('BEGIN')
    try {
      for (const o of others) {
        for (const f of FILL) if (!keep[f] && o[f]) { keep[f] = o[f]; q.run(`UPDATE leads SET ${f}=? WHERE id=?`, o[f], keep.id) }
        if (rank(o.stage) > rank(keep.stage)) { keep.stage = o.stage; q.run('UPDATE leads SET stage=? WHERE id=?', o.stage, keep.id) }
        if (o.warm) q.run('UPDATE leads SET warm=1 WHERE id=?', keep.id)
        q.run('UPDATE OR IGNORE contact_points SET lead_id=? WHERE lead_id=?', keep.id, o.id)
        q.run('UPDATE activities SET lead_id=? WHERE lead_id=?', keep.id, o.id)
        q.run('UPDATE OR IGNORE touches SET lead_id=? WHERE lead_id=?', keep.id, o.id)
        q.run('UPDATE engine_runs SET lead_id=? WHERE lead_id=?', keep.id, o.id)
        q.run('UPDATE customers SET source_lead_id=? WHERE source_lead_id=?', keep.id, o.id)
        q.run('DELETE FROM leads WHERE id=?', o.id)
      }
      logActivity(keep.id, 'updated', `Merged ${others.length} duplicate record(s) for ${domain}`)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS leads_domain ON leads(domain)')
  // company profile, filled from research wherever it is still empty
  for (const r of q.all('SELECT lead_id, research_json FROM engine_runs WHERE research_json IS NOT NULL AND lead_id IS NOT NULL ORDER BY id DESC')) fillProfile(r.lead_id, JSON.parse(r.research_json).company)
}

export function fillProfile(leadId, c) {
  if (!leadId || !c) return
  const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max)
  q.run(`UPDATE leads SET company=COALESCE(NULLIF(company,''),?), industry=COALESCE(NULLIF(industry,''),?), geography=COALESCE(NULLIF(geography,''),?), summary=COALESCE(NULLIF(summary,''),?) WHERE id=?`,
    clean(c.name, 120), clean(c.industry, 120), clean(c.geography, 120), clean(c.summary, 800), leadId)
}
