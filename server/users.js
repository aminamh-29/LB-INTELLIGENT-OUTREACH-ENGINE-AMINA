// Portal accounts. Passwords are generated here, shown once, and only their hash is stored.
import express from 'express'
import { q } from './db.js'
import { hashPassword, verifyPassword, newPassword, startSession, requireAdmin } from './auth.js'
import { ROLES } from './roles.js'

export const users = express.Router()
const bad = (res, error, code = 400) => res.status(code).json({ error })
const role = (v) => (ROLES.includes(v) ? v : 'operator')
const find = (id) => q.get('SELECT id,email,name,role FROM users WHERE id=?', Number(id))
const signOut = (id) => q.run('DELETE FROM sessions WHERE user_id=?', id)

users.post('/me/password', (req, res) => {
  const next = String(req.body?.next || '')
  const u = q.get('SELECT pass_hash FROM users WHERE id=?', req.user.id)
  if (!verifyPassword(String(req.body?.current || ''), u.pass_hash)) return bad(res, 'Your current password is not right')
  if (next.length < 10 || next.length > 200) return bad(res, 'Use at least 10 characters')
  q.run('UPDATE users SET pass_hash=? WHERE id=?', hashPassword(next), req.user.id)
  signOut(req.user.id); startSession(res, req.user.id)
  res.json({ ok: true })
})

users.get('/users', requireAdmin, (_req, res) => res.json(q.all(
  'SELECT u.id,u.email,u.name,u.role,u.created_at,u.last_login_at, EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?) signed_in FROM users u ORDER BY u.id', Date.now())))

users.post('/users', requireAdmin, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  if (!/^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 200) return bad(res, 'Enter a valid email')
  if (q.get('SELECT 1 x FROM users WHERE email=?', email)) return bad(res, 'That person already has a login', 409)
  const password = newPassword()
  q.run('INSERT INTO users(email,name,pass_hash,role) VALUES(?,?,?,?)', email, String(req.body?.name || '').trim().slice(0, 80) || email.split('@')[0], hashPassword(password), role(req.body?.role))
  res.json({ email, password })
})

// Nobody can change or remove their own role, so there is always at least one admin.
users.patch('/users/:id', requireAdmin, (req, res) => {
  const u = find(req.params.id)
  if (!u) return bad(res, 'User not found', 404)
  if (u.id === req.user.id) return bad(res, 'Ask another admin to change your role')
  q.run('UPDATE users SET role=? WHERE id=?', role(req.body?.role), u.id)
  res.json({ ok: true })
})
users.post('/users/:id/password', requireAdmin, (req, res) => {
  const u = find(req.params.id)
  if (!u) return bad(res, 'User not found', 404)
  if (u.id === req.user.id) return bad(res, 'Use “Change your password” for your own')
  const password = newPassword()
  q.run('UPDATE users SET pass_hash=? WHERE id=?', hashPassword(password), u.id); signOut(u.id)
  res.json({ email: u.email, password })
})
users.delete('/users/:id', requireAdmin, (req, res) => {
  const u = find(req.params.id)
  if (!u) return bad(res, 'User not found', 404)
  if (u.id === req.user.id) return bad(res, 'You cannot remove yourself')
  signOut(u.id); q.run('DELETE FROM users WHERE id=?', u.id)
  res.json({ ok: true })
})
