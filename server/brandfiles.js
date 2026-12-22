// Our logo (uploaded, or taken from our website) and each company's website icon.
// Only real raster images are kept: the type is read from the bytes, and SVG is refused because it can carry script.
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import multer from 'multer'
import { q } from './db.js'
import { requireAdmin } from './auth.js'
import { assertPublic } from './providers.js'

const DIR = path.resolve('data/uploads')
const MAX = 512 * 1024
const TYPES = [['png', 'image/png', [0x89, 0x50, 0x4e, 0x47]], ['jpg', 'image/jpeg', [0xff, 0xd8, 0xff]], ['gif', 'image/gif', [0x47, 0x49, 0x46, 0x38]], ['ico', 'image/x-icon', [0, 0, 1, 0]]]

export const sniff = (buf) => TYPES.find(([, , magic]) => magic.every((b, i) => buf[i] === b)) || null

export function logoFile() {
  for (const [ext, mime] of TYPES) {
    const file = path.join(DIR, `logo.${ext}`)
    if (fs.existsSync(file)) return { file, mime, ext, version: Math.round(fs.statSync(file).mtimeMs) }
  }
  return null
}
const removeLogo = () => TYPES.forEach(([ext]) => fs.rmSync(path.join(DIR, `logo.${ext}`), { force: true }))
function saveLogo(buf) {
  const type = buf.length <= MAX && sniff(buf)
  if (!type) throw new Error('Use a PNG, JPG, GIF or ICO image under 512 KB')
  fs.mkdirSync(DIR, { recursive: true })
  removeLogo()
  fs.writeFileSync(path.join(DIR, `logo.${type[0]}`), buf)
}

/** Fetches from the public web only, following a few redirects and reading no more than `max` bytes. */
async function download(url, max) {
  let cur = new URL(url)
  for (let i = 0; i < 4; i++) {
    if (!/^https?:$/.test(cur.protocol)) break
    await assertPublic(cur)
    const res = await fetch(cur, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OutreachResearchBot/1.0)' } })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur); await res.body?.cancel(); continue }
    if (!res.ok) break
    const parts = []; let size = 0
    for await (const chunk of res.body) { size += chunk.length; if (size > max) throw new Error('too large'); parts.push(chunk) }
    return { buf: Buffer.concat(parts), url: cur }
  }
  throw new Error('not available')
}

export async function siteIcon(website) {
  const page = await download(website, 1_500_000).catch(() => null)
  const links = page ? [...page.buf.toString('utf8').matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
    .filter((tag) => /rel=["'][^"']*icon[^"']*["']/i.test(tag))
    .sort((a, b) => Number(/apple-touch/i.test(b)) - Number(/apple-touch/i.test(a)))
    .map((tag) => tag.match(/href=["']([^"']+)["']/i)?.[1]).filter(Boolean) : []
  const base = page?.url || new URL(website)
  for (const href of [...links.slice(0, 3), '/favicon.ico']) {
    try {
      const { buf } = await download(new URL(href.replace(/&amp;/g, '&'), base), MAX)
      if (sniff(buf)) return buf
    } catch { /* try the next one */ }
  }
  return null
}

/** Public: mail previews, the browser tab and the sign-in page all show it. */
export const brandPublic = express.Router()
brandPublic.get('/brand/logo', (_req, res) => {
  const logo = logoFile()
  if (!logo) return res.status(404).end()
  res.set('Cache-Control', 'no-cache').type(logo.mime).send(fs.readFileSync(logo.file))
})

export const brandFiles = express.Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } })
brandFiles.post('/brand/logo', requireAdmin, (req, res) => upload.single('file')(req, res, (err) => {
  try {
    if (err || !req.file) throw new Error('Use a PNG, JPG, GIF or ICO image under 512 KB')
    saveLogo(req.file.buffer)
    res.json({ ok: true })
  } catch (e) { res.status(400).json({ error: e.message }) }
}))
brandFiles.post('/brand/logo/website', requireAdmin, async (req, res) => {
  try {
    let url = String(req.body?.url || '').trim()
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`
    const icon = await siteIcon(new URL(url).href)
    if (!icon) throw new Error('none')
    saveLogo(icon)
    res.json({ ok: true })
  } catch { res.status(400).json({ error: 'No usable icon was found on that website. Upload the image instead' }) }
})
brandFiles.delete('/brand/logo', requireAdmin, (_req, res) => { removeLogo(); res.json({ ok: true }) })

// A company's icon is fetched once, then kept. An empty file remembers that there is none.
brandFiles.get('/companies/:id/icon', async (req, res) => {
  const lead = q.get('SELECT id, website FROM leads WHERE id=?', Number(req.params.id))
  if (!lead) return res.status(404).end()
  const file = path.join(DIR, 'icons', String(lead.id))
  if (!fs.existsSync(file)) {
    const icon = await siteIcon(lead.website).catch(() => null)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, icon || '')
  }
  const buf = fs.readFileSync(file), type = sniff(buf)
  if (!type) return res.status(404).end()
  res.set('Cache-Control', 'private, max-age=86400').type(type[1]).send(buf)
})
