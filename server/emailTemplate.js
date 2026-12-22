import { marked } from 'marked'

/** Renders a Markdown draft into a clean, branded, table-based HTML email (inline CSS for mail clients). */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const safeColor = (c, fb) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : fb)

// Markdown: raw HTML is escaped, only safe link schemes are kept, images are dropped
marked.use({
  gfm: true, breaks: true,
  renderer: {
    html({ text }) { return esc(text) },
    image() { return '' },
    link({ href, tokens }) {
      const text = this.parser.parseInline(tokens)
      if (!/^(https?:|mailto:|tel:)/i.test(href || '')) return text
      return `<a href="${String(href).replace(/"/g, '%22')}">${text}</a>`
    },
  },
})

function styleHtml(html, accent) {
  const ink = '#1f2430'
  return html
    .replace(/<p>/g, `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${ink}">`)
    .replace(/<a href=/g, `<a style="color:${accent};text-decoration:underline" href=`)
    .replace(/<(ul|ol)>/g, `<$1 style="margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.6;color:${ink}">`)
    .replace(/<li>/g, '<li style="margin:0 0 6px">')
    .replace(/<h([1-3])>/g, (_, n) => `<h${n} style="margin:0 0 12px;font-size:${{ 1: 22, 2: 19, 3: 17 }[n]}px;line-height:1.3;color:#14161b">`)
    .replace(/<blockquote>/g, `<blockquote style="margin:0 0 16px;padding:2px 0 2px 14px;border-left:3px solid ${accent};color:#4b5263">`)
    .replace(/<hr>/g, '<hr style="border:0;border-top:1px solid #e6e8ee;margin:20px 0">')
    .replace(/<code>/g, '<code style="background:#f1f2f5;padding:1px 5px;border-radius:4px;font-size:14px">')
    .replace(/<strong>/g, '<strong style="font-weight:700">')
}

/** Markdown to a readable plain-text alternative */
export function mdToText(md) {
  return String(md)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, (_, t, u) => (t.trim() === u ? u : `${t} (${u})`))
    .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?]|$)/g, '$1$2')
    .replace(/^#{1,6}\s+/gm, '').replace(/^>\s?/gm, '').replace(/`([^`]+)`/g, '$1')
}

/** Models sometimes wrap a whole message in quotation marks */
export const unquote = (v) => { let t = String(v ?? '').trim(); if (/^["\u201C]/.test(t) && /["\u201D]$/.test(t)) t = t.slice(1, -1).trim(); return t }

export function emailFooter(settings) {
  const wa = (settings.company.whatsapp || '').replace(/\D/g, '')
  const lines = []
  if (wa) lines.push(`Chat with us on WhatsApp: https://wa.me/${wa}`)
  lines.push('Not interested? Reply STOP and I will not email you again.')
  return '\n\n' + lines.join('\n')
}

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
const solid = ({ url, label, accent }, radius = 8, wide = false) => `
    <table role="presentation"${wide ? ' width="100%"' : ''} cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td align="center" style="background:${accent};border-radius:${radius}px">
      <a href="${url}" style="display:${wide ? 'block' : 'inline-block'};padding:13px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${label}</a>
    </td></tr></table>`

/** Selectable layouts. All use inline styles and tables so they hold up in mail apps. */
export const DESIGNS = {
  classic: {
    name: 'Classic', note: 'A card with a colour line and your name', page: '#f4f5f7', card: 'border-radius:12px;overflow:hidden;', body: '24px 36px 32px',
    header: ({ name, accent }) => `<tr><td style="padding:0"><div style="height:4px;background:${accent}"></div></td></tr><tr><td style="padding:22px 36px 0;font-size:18px;font-weight:700;letter-spacing:-0.2px;color:#14161b">${name}</td></tr>`,
    button: (x) => solid(x),
  },
  letter: {
    name: 'Personal letter', note: 'Plain, like a note typed by hand', page: '#ffffff', card: '', body: '4px 8px 24px', align: 'left',
    header: () => '',
    button: ({ url, label, accent }) => `<p style="margin:0 0 20px;font-size:16px;line-height:1.6"><a href="${url}" style="color:${accent};font-weight:600;text-decoration:underline">${label}</a></p>`,
  },
  banner: {
    name: 'Bold banner', note: 'Solid colour header, full-width button', page: '#eef0f4', card: 'border-radius:14px;overflow:hidden;', body: '30px 36px 32px',
    header: ({ name, accent }) => `<tr><td style="background:${accent};padding:30px 36px;font-size:26px;font-weight:700;letter-spacing:-0.4px;color:#ffffff">${name}</td></tr>`,
    button: (x) => solid(x, 8, true),
  },
  editorial: {
    name: 'Editorial', note: 'Serif type with a centred name', page: '#f6f6f4', card: 'border:1px solid #e4e4df;', body: '28px 44px 36px', font: "Georgia,'Times New Roman',serif",
    header: ({ name, accent }) => `<tr><td align="center" style="padding:30px 44px 0"><div style="font-size:22px;color:#14161b">${name}</div><div style="width:44px;height:2px;margin:14px auto 0;background:${accent}"></div></td></tr>`,
    button: (x) => solid(x, 0),
  },
  outline: {
    name: 'Light outline', note: 'White, a side bar and an outlined button', page: '#ffffff', card: 'border:1px solid #e6e8ee;border-radius:10px;', body: '20px 32px 30px',
    header: ({ name, accent }) => `<tr><td style="padding:26px 32px 0"><span style="display:inline-block;border-left:4px solid ${accent};padding-left:10px;font-size:15px;font-weight:700;color:#14161b">${name}</span></td></tr>`,
    button: ({ url, label, accent }) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border:2px solid ${accent};border-radius:999px"><a href="${url}" style="display:inline-block;padding:10px 24px;font-size:15px;font-weight:600;color:${accent};text-decoration:none">${label}</a></td></tr></table>`,
  },
}

export function renderEmail({ subject = '', body = '', settings }) {
  const brand = settings.emailBrand || {}
  const accent = safeColor(brand.accent, '#E11D2E')
  const c = settings.company
  const lines = String(body).replace(/\r/g, '').split('\n')

  let ctaUrl = '', ctaLabel = '', unsubUrl = ''
  const rest = []
  for (const l of lines) {
    const wa = l.match(/^Chat with us on WhatsApp:\s*(https?:\/\/\S+)/i)
    const un = l.match(/^Not interested\?.*?(https?:\/\/\S+)\s*$/i)
    const btn = l.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*$/)
    if (btn && !ctaUrl) { ctaLabel = btn[1]; ctaUrl = btn[2] }
    else if (wa) ctaUrl = wa[1]
    else if (un) unsubUrl = un[1]
    else if (/^Not interested\?/i.test(l)) unsubUrl = unsubUrl || ''
    else rest.push(l)
  }
  const optOutText = /^Not interested\?/im.test(body)
  const cut = ctaLabel ? lines.findIndex((l) => l.startsWith(`[${ctaLabel}](`)) : -1
  const after = cut < 0 ? 0 : lines.slice(cut + 1).filter((l) => !/^Not interested\?/i.test(l)).join('\n').trim()
  const afterHtml = after ? styleHtml(marked.parse(after, { async: false }), accent) : ''
  const mdBody = (after ? rest.join('\n').replace(after, '') : rest.join('\n')).trim()
  const paras = styleHtml(marked.parse(mdBody, { async: false }), accent)
  const preheader = esc(mdToText(mdBody).replace(/\s+/g, ' ').slice(0, 110))

  const d = DESIGNS[brand.design] || DESIGNS.classic
  const label = esc(ctaLabel || brand.buttonLabel || 'Chat with us on WhatsApp')
  const button = ctaUrl ? d.button({ url: esc(ctaUrl), label, accent }) : ''

  const sig = brand.signature !== false && (c.name || c.phone || c.email || c.address) ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e8ee;margin-top:8px"><tr><td style="padding-top:16px;font-size:13px;line-height:1.55;color:#5b6270">
      <strong style="color:#1f2430;font-size:14px">${esc(c.name)}</strong><br>
      ${[c.phone, c.email].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ')}${c.address ? `<br>${esc(c.address)}` : ''}
    </td></tr></table>` : ''

  const footer = optOutText ? `<p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#8a90a0">Not interested? Reply STOP${unsubUrl ? ` or <a href="${esc(unsubUrl)}" style="color:#8a90a0;text-decoration:underline">unsubscribe</a>` : ''} and we won't email you again.</p>` : ''

  const name = esc(brand.logoText || c.name)
  const mark = brand.logoUrl ? `<img src="${esc(brand.logoUrl)}" alt="" height="28" style="height:28px;width:auto;max-width:140px;vertical-align:middle;margin-right:10px;border:0">${name}` : name
  const header = brand.showHeader === false ? '' : d.header({ name: mark, accent })

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${d.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${d.page}"><tr><td align="${d.align || 'center'}" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;${d.card}font-family:${d.font || SANS}">
    ${header}
    <tr><td style="padding:${d.body}">${d.font ? (paras + button + afterHtml).replace(/font-size:16px/g, 'font-size:17px') : paras + button + afterHtml}${sig}${footer}</td></tr>
  </table>
</td></tr></table></body></html>`
  return { html, text: mdToText(body) }
}

/** Fills {{placeholders}} from a lead's research. */
export function fillTemplate(tpl, lead, settings) {
  const report = lead.report_json ? JSON.parse(lead.report_json) : {}
  const vars = {
    first_name: (lead.contact_name || '').trim().split(/\s+/)[0] || 'there',
    company: lead.company || lead.domain,
    domain: lead.domain,
    service: report.matched_service && report.matched_service !== 'None' ? report.matched_service : 'workflow automation',
    finding: String(report.hook || report.problems?.[0]?.issue || '').replace(/\s+$/, ''),
    sender: settings.company.senderName || settings.company.name,
  }
  const fill = (t) => String(t || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '')
  let body = fill(tpl.body).trim()
  if (!/Not interested\?/i.test(body)) body += emailFooter(settings)
  return { subject: fill(tpl.subject).slice(0, 200), body }
}

export const SEED_TEMPLATES = [
  {"name":"Short introduction","channel":"email","subject":"An idea for {{company}}","body":"Hi {{first_name}},\n\nI have been looking at {{company}} and think there may be room to take some routine work off your team with {{service}}.\n\nWould you be open to a short chat to see whether it is worth exploring?\n\nBest,\n{{sender}}"},
  {"name":"No reply: keep it short","channel":"email","subject":"Worth a quick look, {{company}}?","body":"Hi {{first_name}},\n\nI will keep this short. If repetitive work is taking up time at {{company}}, we could look at where {{service}} may help.\n\nIs a 15-minute call useful, or should I leave it for now?\n\nBest,\n{{sender}}"},
  {"name":"Interested: suggest a next step","channel":"email","subject":"A next step for {{company}}","body":"Hi {{first_name}},\n\nIf it helps, we can walk through one workflow with you and show where {{service}} could fit, and where it would not.\n\nWould a short conversation next week suit you?\n\nBest,\n{{sender}}"},
  {"name":"Client check-in","channel":"email","subject":"Checking in, {{company}}","body":"Hi {{first_name}},\n\nThank you for working with us. Is there any routine task that has become harder to keep up with lately?\n\nHappy to talk it through if that is useful.\n\nBest,\n{{sender}}"},
]
