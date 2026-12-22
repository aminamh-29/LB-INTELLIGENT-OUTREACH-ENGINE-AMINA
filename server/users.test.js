// Permission rules, checked against a throwaway database in a temporary folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import express from 'express'

test('each role can do its own work and no more', async (t) => {
  const home = process.cwd(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perm-'))
  process.chdir(tmp)
  t.after(() => { process.chdir(home); fs.rmSync(tmp, { recursive: true, force: true }) })
  const { q, db } = await import('./db.js')
  const { api } = await import('./routes.js')
  const { hashPassword } = await import('./auth.js')
  assert.ok(db.location().startsWith(fs.realpathSync(tmp)), 'must not use the real database')
  for (const role of ['admin', 'operator', 'reviewer']) q.run('INSERT INTO users(email,name,pass_hash,role) VALUES(?,?,?,?)', `${role}@t.test`, role, hashPassword('test-only-password'), role)

  const app = express().use(express.json()).use('/api', api)
  const server = app.listen(0)
  t.after(() => server.close())
  const base = `http://127.0.0.1:${server.address().port}/api`
  const call = async (method, url, cookie, body) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) })
  const signIn = async (who) => (await call('POST', '/login', '', { email: `${who}@t.test`, password: 'test-only-password' })).headers.get('set-cookie').split(';')[0]
  const member = await signIn('operator'), reviewer = await signIn('reviewer'), admin = await signIn('admin')

  const adminOnly = [['GET', '/users'], ['POST', '/users'], ['PATCH', '/users/1'], ['DELETE', '/users/1'], ['POST', '/users/1/password'], ['PUT', '/settings'], ['PUT', '/Settings/'],
    ['PUT', '/engine/config'], ['POST', '/brand/logo'], ['POST', '/brand/logo/website'], ['DELETE', '/brand/logo'], ['GET', '/engine/prompts'], ['POST', '/engine/prompts'], ['POST', '/engine/prompts/use'], ['DELETE', '/engine/companies/1'], ['DELETE', '/engine/runs/1'], ['DELETE', '/customers/1'], ['DELETE', '/templates/1']]
  for (const [m, u] of adminOnly) assert.equal((await call(m, u, member)).status, 403, `${m} ${u}`)
  assert.equal((await call('POST', '/engine/drafts/1/decision', member, { decision: 'approved', force: true })).status, 403, 'operators cannot force an approval')
  for (const u of ['/engine/drafts/1/decision', '/touches/1/review', '/leads/1/review', '/Touches/1/Review/']) {
    assert.equal((await call('POST', u, member, { decision: 'approved' })).status, 403, `operator ${u}`)
    assert.notEqual((await call('POST', u, reviewer, { decision: 'approved' })).status, 403, `reviewer ${u}`)
  }
  for (const [m, u] of [['POST', '/engine/companies'], ['POST', '/touches/1/send'], ['POST', '/leads/1/contacts'], ['PATCH', '/leads/1'], ['DELETE', '/contacts/1'], ...adminOnly.filter(([m]) => m !== 'GET')]) {
    assert.equal((await call(m, u, reviewer)).status, 403, `reviewer ${m} ${u}`)
  }
  assert.notEqual((await call('PATCH', '/touches/1', reviewer, { body: 'x' })).status, 403, 'reviewers can correct wording')
  assert.equal((await call('GET', '/engine/companies', member)).status, 200)
  assert.equal((await call('GET', '/users', admin)).status, 200)
  assert.equal((await call('DELETE', '/users/1', admin)).status, 400, 'cannot remove yourself')
  // score limits have floors, and prompt versions are kept
  const cfg = await (await call('PUT', '/engine/config', admin, { thresholds: { approve_score: 1, eligible_score: 500, min_evidence: 0 } })).json()
  assert.deepEqual(cfg.kb.thresholds, { eligible_score: 100, min_evidence: 1, min_fit: 3, approve_score: 70 })
  assert.equal((await call('PUT', '/engine/config', admin, { personas: [] })).status, 400)
  const { built_in } = await (await call('GET', '/engine/prompts', admin)).json()
  assert.equal((await call('POST', '/engine/prompts', admin, { ...built_in, master: 'x' })).status, 400)
  const one = await (await call('POST', '/engine/prompts', admin, { ...built_in, note: 'first' })).json()
  assert.equal(one.current, 1)
  const back = await (await call('POST', '/engine/prompts/use', admin, { n: 0 })).json()
  assert.deepEqual([back.current, back.versions.length], [0, 1])
  q.run('DELETE FROM audit_log')
  // run history shows owner, status, cost and every draft version
  const { runs, drafts } = await import('./engine/store.js')
  const rid = runs.create({ owner: 'operator@t.test', url: 'https://example.com', input: {}, status: 'ready_for_review' })
  for (const status of ['needs_review', 'ready_for_review']) drafts.add(rid, 'COO', { opportunity_id: 'O01', content: { subject: status }, qa: { total: 1 }, status })
  q.run('INSERT INTO ai_usage(run_id,cost_usd,input_tokens,output_tokens) VALUES(?,?,0,0),(?,?,0,0)', rid, 0.002, rid, 0.003)
  const [h] = await (await call('GET', '/engine/runs', reviewer)).json()
  assert.deepEqual([h.owner_name, h.status, h.versions, Number(h.cost.toFixed(3))], ['operator', 'ready_for_review', 2, 0.005])
  const detail = await (await call('GET', `/engine/runs/${rid}`, reviewer)).json()
  assert.deepEqual(detail.drafts.map((d) => [d.version, d.status]), [[2, 'ready_for_review'], [1, 'superseded']])
  // a failed check stops a plain approval
  const bad = drafts.add(rid, 'CFO', { opportunity_id: 'O01', content: {}, qa: { total: 99, hard_gate_failures: ['Not supported by their website'] }, status: 'needs_review' })
  assert.equal((await call('POST', `/engine/drafts/${bad}/decision`, admin, { decision: 'approved' })).status, 403)
  assert.equal((await call('POST', `/engine/drafts/${bad}/decision`, reviewer, { decision: 'approved', force: true })).status, 403, 'only an admin overrides')
  assert.equal(drafts.get(bad).status, 'needs_review')
  // the research email cannot be changed or slipped past the checks on the Sending side
  const { queueApproved } = await import('./engine/companies.js')
  const batch = Number(q.run("INSERT INTO batches(name) VALUES('first')").lastInsertRowid)
  const lead = Number(q.run("INSERT INTO leads(batch_id,website,domain,status) VALUES(?,'https://b.test','b.test','ready')", batch).lastInsertRowid)
  const run = { id: runs.create({ owner: 'admin@t.test', url: 'https://b.test', input: {}, lead_id: lead }), lead_id: lead, analysis: { opportunities: [] }, research: { company: { summary: '' }, evidence: [] } }
  const content = { subject: 'An idea', greeting: 'Hello,', body: 'Checked words.', cta_text: 'Talk', cta_url: 'https://cta.example/go', signature: 'LB' }
  const good = drafts.add(run.id, 'COO', { opportunity_id: 'O01', content, qa: { total: 90, hard_gate_failures: ['Overridden by a person'] }, status: 'approved' })
  queueApproved(run, drafts.get(good))
  const touch = () => q.get('SELECT * FROM touches WHERE lead_id=? AND step=1', lead)
  const hit = async (method, path, body) => (await call(method, `/touches/${touch().id}${path}`, admin, body)).status
  assert.equal(await hit('PATCH', '', { body: 'We guarantee 50% savings.' }), 403)
  assert.equal(await hit('POST', '/regenerate', {}), 403)
  assert.equal(await hit('POST', '/review', { decision: 'approved' }), 200, 'the checked text can be approved')
  q.run("UPDATE touches SET body=body || ' We guarantee 50% savings.' WHERE lead_id=?", lead)
  assert.equal(await hit('POST', '/review', { decision: 'approved' }), 403)
  assert.equal(await hit('POST', '/send', { method: 'manual' }), 403)
  assert.notEqual(touch().status, 'sent')
  // records carry version and approver set by the server; a case study needs permission to be quoted
  const { quotable } = await import('./engine/kb.js')
  const put = async (body) => (await (await call('PUT', '/engine/config', admin, body)).json()).kb
  const study = { id: 'P1', claim: 'Cut entry time', status: 'active', version: 99, approved_by: 'someone' }
  let kb = await put({ caseStudies: [study] })
  assert.deepEqual([kb.caseStudies[0].version, kb.caseStudies[0].approved_by, quotable(kb).length], [1, 'admin@t.test', 0])
  kb = await put({ caseStudies: [{ ...kb.caseStudies[0], permission: true }] })
  assert.deepEqual([kb.caseStudies[0].version, quotable(kb).length, quotable(kb, { proof_ids: ['P9'] }).length], [2, 1, 0])
  kb = await put({ caseStudies: kb.caseStudies })
  assert.equal(kb.caseStudies[0].version, 2, 'saving unchanged keeps the version')
  // cancelling: reviewers may not, and a finished run cannot be cancelled
  const live = runs.create({ owner: 'operator@t.test', url: 'https://example.org', input: {}, status: 'researching' })
  assert.equal((await call('POST', `/engine/runs/${live}/cancel`, reviewer)).status, 403)
  assert.equal((await call('POST', `/engine/runs/${live}/cancel`, member)).status, 200)
  assert.equal(runs.get(live).status, 'cancelled')
  assert.equal((await call('POST', `/engine/runs/${live}/cancel`, member)).status, 400)
  q.run('DELETE FROM audit_log')
  const { recordPage } = await import('./usage.js')
  recordPage('firecrawl', true, 100); recordPage('firecrawl', false, 50); recordPage('basic', true, 300)
  const { pages } = await (await call('GET', '/engine/usage', reviewer)).json()
  assert.deepEqual([pages.all.firecrawl, pages.all.basic, pages.all.failed, pages.all.avg_ms], [1, 1, 1, 200])
  // only successful changes are logged, against the person who made them
  assert.equal((await call('POST', '/users', admin, { email: 'new@t.test' })).status, 200)
  await new Promise((r) => setTimeout(r, 50))
  const log = await (await call('GET', '/audit', admin)).json()
  assert.deepEqual(log.map((c) => [c.user_email, c.action]), [['admin@t.test', 'Added user new@t.test']])
  assert.deepEqual(await (await call('GET', '/audit', member)).json(), [])
})

test('a click counts only after sending, and our links follow the current address', async (t) => {
  const { q } = await import('./db.js')
  const { publicRoutes, applyTracking, currentLinks } = await import('./outreach.js')
  const server = express().use(publicRoutes).listen(0)
  t.after(() => server.close())
  const lead = Number(q.run("INSERT INTO batches(name) VALUES('t')").lastInsertRowid)
  const id = Number(q.run("INSERT INTO leads(batch_id,website,domain,status) VALUES(?,'https://a.test','a.test','ready')", lead).lastInsertRowid)
  const body = applyTracking('Hi\n\n[Book](https://cta.example/go)', 'tok1', 'https://cta.example/go')
  assert.match(body, /\/r\/tok1\)/)
  q.run("INSERT INTO touches(lead_id,step,channel,case_type,body,status,token,cta_url) VALUES(?,1,'email','initial',?,'approved','tok1','https://cta.example/go')", id, body)
  const hit = (agent = 'Mozilla/5.0') => fetch(`http://127.0.0.1:${server.address().port}/r/tok1`, { redirect: 'manual', headers: { 'user-agent': agent } })
  const clicks = () => q.get("SELECT clicks, outcome FROM touches WHERE token='tok1'")
  assert.equal((await hit()).headers.get('location'), 'https://cta.example/go')
  assert.equal(clicks().clicks, 0, 'a draft being checked is not interest')
  q.run("UPDATE touches SET status='sent' WHERE token='tok1'")
  await hit('Barracuda scanner'); assert.equal(clicks().clicks, 0)
  await hit(); assert.deepEqual({ ...clicks() }, { clicks: 1, outcome: 'clicked' })
  process.env.PUBLIC_URL = 'https://portal.example'
  assert.equal(currentLinks('[Book](http://localhost:4000/r/tok1) http://localhost:4000/u/tok1 https://x.test/r/other', 'tok1'), '[Book](https://portal.example/r/tok1) https://portal.example/u/tok1 https://x.test/r/other')
  delete process.env.PUBLIC_URL
})

test('only real images are accepted as a logo', async () => {
  const { sniff } = await import('./brandfiles.js')
  assert.equal(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))?.[0], 'png')
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null)
})

test('a lighthouse report is reduced to scores, timings and problems', async () => {
  const { summarise } = await import('./lighthouse.js')
  const out = summarise({ categories: { performance: { score: 0.42, auditRefs: [{ id: 'img', weight: 1 }, { id: 'ok', weight: 1 }] } },
    audits: { img: { id: 'img', score: 0, title: 'Resize [images](https://x)', description: 'They are large. More.' }, ok: { id: 'ok', score: 1, title: 'fine' }, 'speed-index': { displayValue: '4.1 s', score: 0.5 } } })
  assert.equal(out.scores.performance, 42)
  assert.equal(out.scores.seo, null)
  assert.deepEqual(out.metrics.map((m) => m.value), ['4.1 s'])
  assert.deepEqual(out.issues.map((i) => i.title), ['Resize images'])
})
