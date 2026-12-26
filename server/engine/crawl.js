// Bounded research crawl: same host, 2 levels, priority pages first, robots.txt respected.
import { firecrawlScrape, basicScrape, safeGet, assertPublic } from '../providers.js'
import { recordPage } from '../usage.js'

export const BUDGET = { pages: Number(process.env.ENGINE_MAX_PAGES) || 12, depth: 2, pageMs: 20000, jobMs: 120000, parallel: 2 }
const PRIORITY = [/about|company|who-we-are/i, /service|solution|what-we-do/i, /product|shop|platform/i, /industr|sector|market/i, /case|project|client|customer/i, /career|job/i, /news|press|blog/i, /team|leadership/i, /contact/i]
const rank = (path) => { const i = PRIORITY.findIndex((r) => r.test(path)); return i < 0 ? PRIORITY.length : i }
const bare = (h) => h.replace(/^www\./, '')

/** Waits out a provider's per-minute limit instead of failing the run. */
export async function withBackoff(fn, waits = [5000, 20000, 40000]) {
  for (let i = 0; ; i++) {
    try { return await fn() } catch (e) {
      if (i >= waits.length || !/rate limit|429/i.test(e.message)) throw e
      await new Promise((r) => setTimeout(r, waits[i]))
    }
  }
}

async function robotsFilter(origin) {
  try {
    const r = await safeGet(origin + '/robots.txt', { timeout: 8000 })
    if (r.status !== 200) return () => true
    let mine = false; const deny = []
    for (const line of r.text.split('\n')) {
      const [k, ...v] = line.split('#')[0].split(':'), val = v.join(':').trim()
      if (/^user-agent$/i.test(k.trim())) mine = val === '*'
      else if (mine && /^disallow$/i.test(k.trim()) && val) deny.push(val.replace(/[*$].*$/, ''))
    }
    return (path) => !deny.some((d) => d && path.startsWith(d))
  } catch { return () => true }
}

export async function crawlForResearch(url, provider, onProgress = () => {}, notes = []) {
  let useFirecrawl = provider === 'firecrawl' && process.env.FIRECRAWL_API_KEY
  const scrape = async (u) => {
    const provider = useFirecrawl ? 'firecrawl' : 'basic', from = Date.now()
    try {
      const page = await withBackoff(() => (provider === 'firecrawl' ? firecrawlScrape(u, BUDGET.pageMs * 2) : basicScrape(u, BUDGET.pageMs)))
      recordPage(provider, true, Date.now() - from)
      return page
    } catch (e) { recordPage(provider, false, Date.now() - from); throw e }
  }
  const started = Date.now()
  await assertPublic(new URL(url)) // refuses private addresses before anything is fetched
  let home = await scrape(url).catch((e) => { // one retry: without the homepage there is no run
    if (e.unreachable) { useFirecrawl = false; notes.push('Firecrawl was unreachable, so the built-in fetcher read this site. Pages that need JavaScript may be missing.') }
    return scrape(url)
  })
  // Firecrawl sometimes answers with an empty page (seen as a cached result): read the site with the built-in fetcher instead
  if (useFirecrawl && String(home.markdown || '').trim().length <= 80 && !(home.links || []).length) {
    useFirecrawl = false
    home = await scrape(url)
    notes.push('Firecrawl returned an empty page, so the built-in fetcher read this site. Pages that need JavaScript may be missing.')
  }
  const host = bare(new URL(home.url).hostname)
  const allowed = await robotsFilter(new URL(home.url).origin)
  const seen = new Set([home.url.replace(/\/$/, '')]), pages = [home]
  const linksOf = (page, depth) => (page.links || []).flatMap((l) => {
    try {
      const u = new URL(l, page.url); u.hash = ''; u.search = ''
      const key = u.href.replace(/\/$/, '')
      if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== host || seen.has(key) || !allowed(u.pathname) || /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|css|js|xml)$/i.test(u.pathname) || /cart|checkout|account|login|signin/i.test(u.pathname)) return []
      seen.add(key); return [{ url: u.href, depth, rank: rank(u.pathname) }]
    } catch { return [] }
  })
  const todo = linksOf(home, 1)
  while (todo.length && pages.length < BUDGET.pages && Date.now() - started < BUDGET.jobMs) {
    todo.sort((a, b) => a.rank - b.rank || a.depth - b.depth)
    const batch = todo.splice(0, Math.min(BUDGET.parallel, BUDGET.pages - pages.length))
    const got = await Promise.allSettled(batch.map((t) => scrape(t.url)))
    got.forEach((g, i) => {
      if (g.status !== 'fulfilled') return
      pages.push(g.value)
      if (batch[i].depth < BUDGET.depth) todo.push(...linksOf(g.value, batch[i].depth + 1))
    })
    onProgress(pages.length)
  }
  return pages.map((p, i) => ({ id: `P${i + 1}`, url: p.url, title: p.title || p.url, text: String(p.markdown || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\n{3,}/g, '\n\n') })).filter((p) => p.text.trim().length > 80)
}
