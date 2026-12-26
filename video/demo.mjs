// A separate copy of the portal to record from, with no real companies or contacts in it. It has its own
// data folder, its own test inbox and fictional websites. State carries from one section to the next.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { startSite, SITE_PORT } from './site.mjs'

export const ROOT = path.resolve(import.meta.dirname, '..')
export const OUT = path.join(ROOT, 'video/out')
export const PORT = 4310
export const INBOX = 'http://127.0.0.1:8125'
const state = (name) => path.join(OUT, 'state', name)
export const hasState = (name) => fs.existsSync(state(name))

/** The starting point: your services and templates, and nothing about any real company or person. */
function freshData(dir) {
  const file = path.join(dir, 'data/app.db')
  const real = new DatabaseSync(path.join(ROOT, 'data/app.db'))
  real.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
  real.close()
  const db = new DatabaseSync(file)
  db.exec('PRAGMA foreign_keys=OFF')
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
    if (!['users', 'settings', 'templates'].includes(name) && !/migration|meta|version/i.test(name)) db.exec(`DELETE FROM "${name}"`)
  }
  db.exec("DELETE FROM users WHERE id<>(SELECT MIN(id) FROM users WHERE role='admin'); UPDATE users SET name='Admin', email='admin@demo.example'")
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    db.prepare('UPDATE settings SET value=? WHERE key=?').run(value.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, 'hello@lb.example').replace(/(?<![\w-])\+?\d{10,14}(?![\w-])/g, '910000000000').replace(/https?:\/\/[^\s"\\]+/g, `http://127.0.0.1:${SITE_PORT}/book`), key)
  }
  db.close()
}

export async function startDemo(from) {
  const dir = path.join(OUT, 'demo')
  fs.rmSync(dir, { recursive: true, force: true })
  if (from) fs.cpSync(state(from), path.join(dir, 'data'), { recursive: true })
  else { fs.mkdirSync(path.join(dir, 'data'), { recursive: true }); freshData(dir) }
  fs.mkdirSync(path.join(dir, 'web'), { recursive: true })
  fs.symlinkSync(path.join(ROOT, 'web/dist'), path.join(dir, 'web/dist'))

  const db = new DatabaseSync(path.join(dir, 'data/app.db'))
  const token = crypto.randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token, db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get().id, Date.now() + 3600_000)
  db.close()

  // only the AI key is taken from .env; the crawler and mail are local stand-ins
  process.loadEnvFile(path.join(ROOT, '.env'))
  const env = {
    PATH: process.env.PATH, PORT: String(PORT), PUBLIC_URL: `http://localhost:${PORT}`,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY, ...(process.env.GEMINI_MODEL ? { GEMINI_MODEL: process.env.GEMINI_MODEL } : {}),
    FIRECRAWL_URL: `http://127.0.0.1:${SITE_PORT}`, FIRECRAWL_API_KEY: 'demo',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1125', SMTP_FROM: 'LB <hello@lb.example>',
  }
  const inboxData = path.join(OUT, 'inbox.db')
  if (await fetch(`http://localhost:${PORT}/`).then(() => true, () => false)) throw new Error(`Port ${PORT} is in use: an earlier recording is still running`)
  const site = await startSite()
  const inbox = spawn('mailpit', ['--smtp', '127.0.0.1:1125', '--listen', '127.0.0.1:8125', '--database', inboxData], { stdio: 'ignore' })
  const server = spawn('node', [path.join(ROOT, 'server/index.js')], { cwd: dir, stdio: ['ignore', 'ignore', fs.openSync(path.join(OUT, 'demo.log'), 'w')], env })
  // wait for both to exit, or the next section starts while the ports are still taken
  const stop = async () => {
    await Promise.all([server, inbox].map((p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode) return r(); p.once('exit', r); p.kill() })))
    site.closeAllConnections(); await new Promise((r) => site.close(r))
  }
  for (let i = 0; i < 50; i++) {
    if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false) && await fetch(`${INBOX}/api/v1/info`).then((r) => r.ok, () => false)) {
      const call = async (url, body, method = body ? 'POST' : 'GET') => {
        const r = await fetch(`http://localhost:${PORT}/api${url}`, { method, headers: { cookie: `${(await import('./cookie.mjs')).COOKIE}=${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
        const json = await r.json()
        if (!r.ok) throw new Error(`${url}: ${json.error}`)
        return json
      }
      const save = (name) => { fs.rmSync(state(name), { recursive: true, force: true }); fs.cpSync(path.join(dir, 'data'), state(name), { recursive: true }) }
      return { token, stop, call, save }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  await stop()
  throw new Error('The demo portal did not start')
}
