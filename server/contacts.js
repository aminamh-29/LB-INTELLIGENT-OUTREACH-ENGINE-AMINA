/** Finds email addresses and phone numbers in a page's HTML/markdown. */
const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}/gi
const FILE_EXT = /\.(png|jpe?g|gif|webp|svg|css|js|ico|woff2?|ttf|pdf|avif|mp4)$/i
const JUNK = /(^|\.)(example\.(com|org|net)|domain\.com|yourdomain\.com|sentry\.io|wixpress\.com|email\.com|test\.com|mysite\.com|sentry-next\.wixpress\.com)$/i
const JUNK_LOCAL = /^(your|name|email|user|username|test|example|john\.?doe|noreply|no-reply|donotreply)$/i

const decodeCf = (hex) => {
  const key = parseInt(hex.slice(0, 2), 16)
  let out = ''
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key)
  return out
}
const safeDecode = (s) => { try { return decodeURIComponent(s) } catch { return s } }

export function normalizeEmail(raw) {
  const e = String(raw || '').trim().replace(/^mailto:/i, '').replace(/[.,;:)\]>]+$/, '').toLowerCase()
  if (!/^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}$/.test(e)) return null
  const [local, domain] = e.split('@')
  if (FILE_EXT.test(e) || JUNK.test(domain) || JUNK_LOCAL.test(local) || /^\d+x$/.test(local) || /\.\./.test(e)) return null
  return e
}
export function normalizePhone(raw) {
  const s = String(raw || '').trim()
  const plus = s.startsWith('+')
  const digits = s.replace(/\D/g, '')
  if (digits.length < (plus ? 8 : 9) || digits.length > 15) return null
  if (/^(\d)\1+$/.test(digits) || /^0{3,}/.test(digits)) return null
  return (plus ? '+' : '') + digits
}
const stripTags = (h) => h.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')

export function extractContacts({ html = '', markdown = '', url = '', siteHost = '' }) {
  const found = new Map()
  const host = siteHost.replace(/^www\./, '').toLowerCase()
  const add = (type, value, confidence, label = '') => {
    if (!value) return
    const key = `${type}:${value}`
    const cur = found.get(key)
    if (!cur || cur.confidence < confidence) found.set(key, { type, value, confidence, label, source: url })
  }
  const addEmail = (raw, conf) => {
    const e = normalizeEmail(raw)
    if (!e) return
    const same = host && e.split('@')[1].replace(/^www\./, '').endsWith(host)
    add('email', e, Math.min(99, conf + (same ? 8 : 0)), same ? 'company domain' : '')
  }
  const addPhone = (raw, conf, label = '') => { const p = normalizePhone(safeDecode(raw)); if (p) add('phone', p, conf, label) }

  const all = `${html}\n${markdown}`
  for (const m of html.matchAll(/data-cfemail=["']([0-9a-f]{6,})["']/gi)) addEmail(decodeCf(m[1]), 85)         // Cloudflare-protected
  for (const m of all.matchAll(/mailto:([^"'?\s<>)\]]+)/gi)) addEmail(safeDecode(m[1]), 90)
  for (const m of html.matchAll(/"email"\s*:\s*"([^"]+)"/gi)) addEmail(m[1], 85)                              // JSON-LD
  const text = (markdown || '') + '\n' + stripTags(html)
  const deobf = text.replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, '@').replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, '.')
  for (const m of deobf.matchAll(EMAIL_RE)) addEmail(m[0], 60)

  for (const m of all.matchAll(/tel:([+\d][\d\s().%-]{6,24})/gi)) addPhone(m[1], 90)
  for (const m of all.matchAll(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=)(\+?\d{8,15})/gi)) addPhone(m[1].startsWith('+') ? m[1] : '+' + m[1], 90, 'whatsapp')
  for (const m of html.matchAll(/"telephone"\s*:\s*"([^"]+)"/gi)) addPhone(m[1], 85)
  for (const m of text.matchAll(/(?:phone|tel|telephone|call|mobile|whatsapp|contact|mob|ph)\b[^\d+\n]{0,14}(\+?\d[\d\s().-]{7,18}\d)/gi)) addPhone(m[1], 70)
  for (const m of text.matchAll(/(?<![\d+])(\+\d{1,3}[\s.-]?\(?\d{2,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5})(?!\d)/g)) addPhone(m[1], 65)
  return [...found.values()]
}

/** Merge lists from several pages, keeping the best confidence and the first source. */
export function mergeContacts(lists) {
  const out = new Map()
  for (const c of lists.flat()) {
    const k = `${c.type}:${c.value}`
    const cur = out.get(k)
    if (!cur || cur.confidence < c.confidence) out.set(k, { ...c, source: cur?.source || c.source })
  }
  // a local number (9074039098) and its international form (+919074039098) are the same contact
  const plus = [...out.values()].filter((c) => c.type === 'phone' && c.value.startsWith('+'))
  for (const c of [...out.values()]) {
    if (c.type !== 'phone' || c.value.startsWith('+')) continue
    const twin = plus.find((p) => p.value.endsWith(c.value) || p.value.endsWith(c.value.replace(/^0+/, '')))
    if (twin) { twin.confidence = Math.max(twin.confidence, c.confidence); twin.label = twin.label || c.label; out.delete(`phone:${c.value}`) }
  }
  return [...out.values()].sort((a, b) => b.confidence - a.confidence)
}
