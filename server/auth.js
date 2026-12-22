import crypto from 'node:crypto'
import { q } from './db.js'

const DAY = 86400000
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16)
  return `${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`
}
export function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(':')
  const a = Buffer.from(hash, 'hex')
  const b = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
export function seedAdmin() {
  if (q.get('SELECT 1 x FROM users')) return
  const email = (process.env.ADMIN_EMAIL || 'admin@aamina.local').toLowerCase()
  const pw = process.env.ADMIN_PASSWORD
  if (!pw) throw new Error('Set ADMIN_PASSWORD in .env to create the first user')
  q.run(`INSERT INTO users(email,name,pass_hash,role) VALUES(?,?,?,'admin')`, email, process.env.ADMIN_NAME || 'Admin', hashPassword(pw))
  console.log(`Created admin user ${email}`)
}
const COOKIE = 'sid'
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((c) => c.trim().split('=')).filter((p) => p[0]))

export function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url')
  q.run('INSERT INTO sessions VALUES(?,?,?)', token, userId, Date.now() + 7 * DAY)
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}${process.env.NODE_ENV === 'production' || res.req.secure ? '; Secure' : ''}`)
}
export function endSession(req, res) {
  const t = parseCookies(req.headers.cookie)[COOKIE]
  if (t) q.run('DELETE FROM sessions WHERE token=?', t)
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`)
}
export function requireAuth(req, res, next) {
  const t = parseCookies(req.headers.cookie)[COOKIE]
  const row = t && q.get('SELECT u.id,u.email,u.name,u.role,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?', t)
  if (!row || row.expires_at < Date.now() || row.role === 'pending') return res.status(401).json({ error: 'Not signed in' })
  req.user = { id: row.id, email: row.email, name: row.name, role: row.role }
  next()
}
export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Only an admin can do this' })
  next()
}
const signups = new Map()
export function signupLimiter(req, res, next) {
  const k = req.ip, now = Date.now()
  const list = (signups.get(k) || []).filter((t) => now - t < 60 * 60000)
  if (list.length >= 5) return res.status(429).json({ error: 'Too many sign-ups. Try again later.' })
  list.push(now); signups.set(k, list)
  next()
}
export const newPassword =() => crypto.randomBytes(12).toString('base64url')
const attempts = new Map()
export function loginLimiter(req, res, next) {
  const k = req.ip, now = Date.now()
  const list = (attempts.get(k) || []).filter((t) => now - t < 15 * 60000)
  if (list.length >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' })
  list.push(now); attempts.set(k, list)
  next()
}
