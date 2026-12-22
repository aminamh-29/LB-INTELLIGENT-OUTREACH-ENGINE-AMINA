import dns from 'node:dns/promises'
import net from 'node:net'
import { extractContacts, mergeContacts } from './contacts.js'
import { record, assertWithinBudget } from './usage.js'

const TIMEOUT = 60000
async function http(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout ?? TIMEOUT) })
  return res
}

export function providerStatus() {
  return {
    crawlers: [
      { id: 'firecrawl', label: 'Firecrawl', ready: !!process.env.FIRECRAWL_API_KEY },
      { id: 'basic', label: 'Built-in fetcher', ready: true },
    ],
    ai: [
      { id: 'anthropic', label: 'Anthropic Claude', ready: !!process.env.ANTHROPIC_API_KEY },
      { id: 'openai', label: 'OpenAI', ready: !!process.env.OPENAI_API_KEY },
      { id: 'gemini', label: 'Google Gemini', ready: !!process.env.GEMINI_API_KEY },
      { id: 'nvidia', label: 'NVIDIA NIM (free tier)', ready: !!process.env.NVIDIA_API_KEY },
    ],
  }
}

/* ---------------- Crawling ---------------- */
const PRIORITY = /(about|service|product|solution|pricing|contact|shop|store|menu)/i

function pickLinks(base, links = [], max = 2) {
  const host = new URL(base).hostname.replace(/^www\./, '')
  const seen = new Set([base.replace(/\/$/, '')])
  const out = []
  for (const l of links) {
    try {
      const u = new URL(l, base)
      if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, '') !== host) continue
      u.hash = ''
      const key = u.href.replace(/\/$/, '')
      if (seen.has(key) || !PRIORITY.test(u.pathname)) continue
      seen.add(key); out.push(u.href)
      if (out.length >= max) break
    } catch {}
  }
  return out
}

export async function firecrawlScrape(url, timeout = 90000) {
  const res = await http(`${(process.env.FIRECRAWL_URL || 'https://api.firecrawl.dev').replace(/\/$/, '')}/v2/scrape`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown', 'links', 'rawHtml'], onlyMainContent: false }),
    timeout,
  }).catch((e) => {
    if (e.name === 'TimeoutError') throw e
    throw Object.assign(new Error('Cannot reach the Firecrawl server. If it is self-hosted on a private network, check that you are connected'), { unreachable: true })
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.success) throw new Error(`Firecrawl: ${json.error || res.status}`)
  const d = json.data || {}
  return { url, title: d.metadata?.title || '', description: d.metadata?.description || '', markdown: d.markdown || '', links: d.links || [], html: d.rawHtml || '' }
}

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) return ip === '::1' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || /^::ffff:/i.test(ip)
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}
export async function assertPublic(u) {
  const addrs = await dns.lookup(u.hostname, { all: true })
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('Blocked: private address')
}
const htmlToText = (html) =>
  html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()

export async function basicScrape(url, timeout = 20000) {
  let cur = new URL(url)
  for (let i = 0; i < 4; i++) {
    await assertPublic(cur)
    const res = await http(cur.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OutreachResearchBot/1.0)' }, timeout })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur); continue }
    if (!res.ok) throw new Error(`Fetch failed: HTTP ${res.status}`)
    const html = (await res.text()).slice(0, 1_500_000)
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || ''
    const description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i)?.[1] || ''
    const links = [...html.matchAll(/href=["']([^"'#]+)["']/gi)].map((m) => m[1])
    return { url: cur.href, title, description, markdown: htmlToText(html), links, html }
  }
  throw new Error('Too many redirects')
}

export async function crawlSite(url, provider) {
  let scrape = provider === 'firecrawl' ? firecrawlScrape : basicScrape
  if (provider === 'firecrawl' && !process.env.FIRECRAWL_API_KEY) throw new Error('FIRECRAWL_API_KEY is not set')
  const home = await scrape(url).catch((e) => {
    if (!e.unreachable) throw e
    console.warn(e.message + '. Using the built-in fetcher.')
    return (scrape = basicScrape)(url)
  })
  const pages = [home]
  for (const link of pickLinks(home.url, home.links)) {
    try { pages.push(await scrape(link)) } catch {}
  }
  const siteHost = new URL(home.url).hostname
  const contacts = mergeContacts(pages.map((pg) => extractContacts({ html: pg.html || '', markdown: pg.markdown || '', url: pg.url, siteHost })))
  return {
    contacts,
    pages: pages.map(({ links, html, ...p }) => ({ ...p, markdown: p.markdown.slice(0, 12000) })),
    home: { url: home.url, html: home.html || '', links: home.links || [] },
  }
}

/* Safe GET for audit checks (public hosts only, manual redirects) */
export async function safeGet(url, { read = true, timeout = 15000, maxBytes = 600000 } = {}) {
  let cur = new URL(url)
  for (let i = 0; i < 4; i++) {
    if (!/^https?:$/.test(cur.protocol)) throw new Error('bad protocol')
    await assertPublic(cur)
    const res = await fetch(cur.href, { redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OutreachResearchBot/1.0)' } })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur); await res.body?.cancel(); continue }
    let text = ''
    if (read) text = (await res.text()).slice(0, maxBytes)
    else await res.body?.cancel()
    return { status: res.status, url: cur.href, text, type: res.headers.get('content-type') || '' }
  }
  throw new Error('too many redirects')
}

/* Google PageSpeed Insights (optional key: PAGESPEED_API_KEY) */
export async function pageSpeed(url, strategy) {
  const key = process.env.PAGESPEED_API_KEY ? `&key=${encodeURIComponent(process.env.PAGESPEED_API_KEY)}` : ''
  try {
    const res = await http(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=${strategy}&category=performance${key}`, { timeout: 90000 })
    if (!res.ok) return null
    const j = await res.json()
    const a = j.lighthouseResult?.audits || {}
    return {
      score: Math.round((j.lighthouseResult?.categories?.performance?.score ?? 0) * 100),
      lcpMs: a['largest-contentful-paint']?.numericValue ?? null,
      bytes: a['total-byte-weight']?.numericValue ?? null,
      imageSavings: a['uses-optimized-images']?.score ?? null,
    }
  } catch { return null }
}

/* ---------------- AI ---------------- */
export async function aiStructured(provider, args) {
  assertWithinBudget()
  let last
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return await aiOnce(provider, args) } catch (e) {
      last = e
      if (!/timeout|aborted|fetch failed|429|5\d\d|overloaded|unavailable|returned no structured/i.test(String(e.message || e))) throw e
      if (/429|rate limit|quota/i.test(String(e.message))) await new Promise((r) => setTimeout(r, 20000)) // free tiers allow only so many calls a minute
    }
  }
  throw last
}

async function aiOnce(provider, { system, user, tool, temperature }) {
  if (provider === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set')
    const res = await http('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 4096, system,
        messages: [{ role: 'user', content: user }],
        tools: [{ name: tool.name, description: tool.description, input_schema: tool.schema }],
        tool_choice: { type: 'tool', name: tool.name },
      }),
      timeout: 120000,
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`Anthropic: ${j.error?.message || res.status}`)
    record({ provider, model: j.model, step: tool.name, input: j.usage?.input_tokens, output: j.usage?.output_tokens })
    const block = j.content?.find((c) => c.type === 'tool_use')
    if (!block) throw new Error('Anthropic returned no structured output')
    return block.input
  }
  if (provider === 'gemini') {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set')
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'
    const res = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        // JSON mode, not function calling: Flash-Lite cut function arguments off at apostrophes ("Maison Fahri's" -> "Maison Fahri")
        generationConfig: { responseMimeType: 'application/json', responseSchema: tool.schema, ...(temperature !== undefined && { temperature, seed: 1, maxOutputTokens: 4096 }) },
      }),
      timeout: 120000,
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`Gemini: ${j.error?.message || res.status}`)
    const u = j.usageMetadata || {}
    record({ provider, model, step: tool.name, input: u.promptTokenCount, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) })
    const text = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')
    try { return JSON.parse(text) } catch { throw new Error('Gemini returned no structured output') }
  }
  if (provider === 'nvidia') {
    if (!process.env.NVIDIA_API_KEY) throw new Error('NVIDIA_API_KEY is not set')
    const res = await http('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b', max_tokens: 4096, temperature: 0.3,
        messages: [{ role: 'system', content: system }, { role: 'user', content: `${user}\n\nReply with one JSON object only, matching this JSON schema:\n${JSON.stringify(tool.schema)}` }],
      }),
      timeout: 180000,
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`NVIDIA: ${res.status} ${j.error?.message || j.detail || j.title || ''}`)
    record({ provider, model: j.model, step: tool.name, input: j.usage?.prompt_tokens, output: j.usage?.completion_tokens })
    const text = String(j.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '')
    try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch { throw new Error('NVIDIA returned no structured output') }
  }
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set')
  const res = await http('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4.1',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.schema } }],
      tool_choice: { type: 'function', function: { name: tool.name } },
    }),
    timeout: 120000,
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`OpenAI: ${j.error?.message || res.status}`)
  record({ provider, model: j.model, step: tool.name, input: j.usage?.prompt_tokens, output: j.usage?.completion_tokens })
  const args = j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments
  if (!args) throw new Error('OpenAI returned no structured output')
  return JSON.parse(args)
}

/** Whether the page reader answers right now. Any reply counts; only silence means down. */
export async function firecrawlStatus() {
  const base = (process.env.FIRECRAWL_URL || 'https://api.firecrawl.dev').replace(/\/$/, '')
  const hosted = new URL(base).hostname === 'api.firecrawl.dev' ? 'cloud' : 'self-hosted'
  if (!process.env.FIRECRAWL_API_KEY) return { hosted, ready: false, reachable: false }
  try { await fetch(base, { signal: AbortSignal.timeout(2500), redirect: 'manual' }); return { hosted, ready: true, reachable: true } }
  catch { return { hosted, ready: true, reachable: false } }
}
