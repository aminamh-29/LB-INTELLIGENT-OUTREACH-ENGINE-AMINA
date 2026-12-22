import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('funnel counts companies in order, on a throwaway database', async (t) => {
  const home = process.cwd(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'))
  process.chdir(tmp)
  t.after(() => { process.chdir(home); fs.rmSync(tmp, { recursive: true, force: true }) })
  const { q, db } = await import('./db.js')
  await import('./engine/store.js')
  await import('./outreach.js')
  await import('./usage.js')
  const { report } = await import('./analytics.js')
  assert.ok(db.location().startsWith(fs.realpathSync(tmp)))
  const batch = Number(q.run(`INSERT INTO batches(name) VALUES('t')`).lastInsertRowid)
  const lead = (d) => Number(q.run('INSERT INTO leads(batch_id,website,domain) VALUES(?,?,?)', batch, `https://${d}`, d).lastInsertRowid)
  lead('a.test')
  const b = lead('b.test')
  q.run(`INSERT INTO engine_runs(owner,url,input_json,research_json,lead_id) VALUES('t','u','{}','{}',?)`, b)

  const r = report(0)
  assert.deepEqual(r.stages.map((s) => s.value), [2, 1, 0, 0, 0, 0, 0])
  assert.equal(r.quality.average, null)
  assert.equal(r.activity.length, 30)
  assert.equal(report(7).activity.length, 7)
})
