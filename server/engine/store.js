// Persistence for the engine. Add schema changes as new entries in MIGRATIONS; never edit an old one.
import { db, q } from '../db.js'

const MIGRATIONS = [
  `CREATE TABLE engine_runs(
    id INTEGER PRIMARY KEY, owner TEXT NOT NULL, url TEXT NOT NULL, company TEXT,
    status TEXT NOT NULL DEFAULT 'queued', note TEXT, error TEXT,
    input_json TEXT NOT NULL, research_json TEXT, analysis_json TEXT, recipients_json TEXT,
    kb_version INTEGER, prompt_version TEXT, latency_ms INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE engine_drafts(
    id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES engine_runs(id) ON DELETE CASCADE,
    role TEXT NOT NULL, version INTEGER NOT NULL, opportunity_id TEXT NOT NULL,
    content_json TEXT NOT NULL, qa_json TEXT NOT NULL, status TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'generated', reviewer TEXT, reviewed_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(run_id, role, version));`,
  `ALTER TABLE engine_runs ADD COLUMN lead_id INTEGER;
  ALTER TABLE touches ADD COLUMN cta_url TEXT;`,
  `ALTER TABLE leads ADD COLUMN industry TEXT;
  ALTER TABLE leads ADD COLUMN geography TEXT;
  ALTER TABLE leads ADD COLUMN summary TEXT;`,
  `ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
  ALTER TABLE users ADD COLUMN last_login_at TEXT;
  UPDATE users SET role='admin';`,
  `ALTER TABLE leads ADD COLUMN design TEXT;`,
  `CREATE TABLE audit_log(
    id INTEGER PRIMARY KEY, user_email TEXT NOT NULL, action TEXT NOT NULL, lead_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
   CREATE INDEX audit_lead ON audit_log(lead_id);`,
  `UPDATE users SET role='operator' WHERE role='member';`,
]

db.exec('CREATE TABLE IF NOT EXISTS engine_migrations(id INTEGER PRIMARY KEY)')
MIGRATIONS.forEach((sql, i) => {
  if (q.get('SELECT 1 x FROM engine_migrations WHERE id=?', i + 1)) return
  db.exec('BEGIN')
  try { db.exec(sql); q.run('INSERT INTO engine_migrations(id) VALUES(?)', i + 1); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
})

const JSON_COLS = ['input', 'research', 'analysis', 'recipients', 'content', 'qa']
const parse = (row) => {
  if (!row) return row
  for (const k of JSON_COLS) if (`${k}_json` in row) { row[k] = row[`${k}_json`] ? JSON.parse(row[`${k}_json`]) : null; delete row[`${k}_json`] }
  return row
}
const encode = (fields) => Object.entries(fields).map(([k, v]) => (JSON_COLS.includes(k) ? [`${k}_json`, v == null ? null : JSON.stringify(v)] : [k, v ?? null]))

export const runs = {
  create(fields) {
    const cols = encode(fields)
    return Number(q.run(`INSERT INTO engine_runs(${cols.map((c) => c[0])}) VALUES(${cols.map(() => '?')})`, ...cols.map((c) => c[1])).lastInsertRowid)
  },
  update(id, fields) {
    const cols = encode(fields)
    q.run(`UPDATE engine_runs SET ${cols.map((c) => `${c[0]}=?`)}, updated_at=CURRENT_TIMESTAMP WHERE id=?`, ...cols.map((c) => c[1]), id)
  },
  get: (id) => parse(q.get('SELECT * FROM engine_runs WHERE id=?', id)),
  list: (leadId = null) => q.all(`SELECT r.id, r.lead_id, r.owner, u.name owner_name, r.url, COALESCE(NULLIF(l.company,''), r.company, l.domain) company, CASE WHEN r.status IN ('ready_for_review','needs_review') THEN COALESCE((SELECT d.status FROM engine_drafts d WHERE d.run_id=r.id ORDER BY d.id DESC LIMIT 1), r.status) ELSE r.status END status, r.error, r.latency_ms, r.created_at, r.kb_version, r.prompt_version,
    (SELECT COUNT(*) FROM engine_drafts d WHERE d.run_id=r.id) versions,
    (SELECT COALESCE(SUM(a.cost_usd),0) FROM ai_usage a WHERE a.run_id=r.id) cost
    FROM engine_runs r LEFT JOIN users u ON u.email=r.owner LEFT JOIN leads l ON l.id=r.lead_id WHERE ?1 IS NULL OR r.lead_id=?1 ORDER BY r.id DESC LIMIT 300`, leadId),
  remove: (id) => q.run('DELETE FROM engine_runs WHERE id=?', id),
  unfinished: () => q.all(`SELECT id FROM engine_runs WHERE status IN ('queued','researching','analyzing','mapping','drafting','validating')`).map((r) => r.id),
}

// Draft versions are immutable: every edit or regeneration adds a row.
export const drafts = {
  add(runId, role, fields) {
    const version = (q.get('SELECT MAX(version) v FROM engine_drafts WHERE run_id=? AND role=?', runId, role).v || 0) + 1
    q.run(`UPDATE engine_drafts SET status='superseded' WHERE run_id=? AND role=? AND status IN ('approved','exported','ready_for_review','needs_review')`, runId, role)
    const cols = encode({ run_id: runId, role, version, ...fields })
    return Number(q.run(`INSERT INTO engine_drafts(${cols.map((c) => c[0])}) VALUES(${cols.map(() => '?')})`, ...cols.map((c) => c[1])).lastInsertRowid)
  },
  get: (id) => parse(q.get('SELECT * FROM engine_drafts WHERE id=?', id)),
  forRun: (runId) => q.all('SELECT * FROM engine_drafts WHERE run_id=? ORDER BY role, version DESC', runId).map(parse),
  latest: (runId, role) => parse(q.get('SELECT * FROM engine_drafts WHERE run_id=? AND role=? ORDER BY version DESC LIMIT 1', runId, role)),
  setStatus: (id, status, reviewer) => q.run('UPDATE engine_drafts SET status=?, reviewer=COALESCE(?,reviewer), reviewed_at=CURRENT_TIMESTAMP WHERE id=?', status, reviewer ?? null, id),
}
