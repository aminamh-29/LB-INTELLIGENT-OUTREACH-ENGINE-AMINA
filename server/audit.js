import { safeGet, pageSpeed } from './providers.js'

const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1]
function meta(html, key) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const k = attr(m[0], 'name') || attr(m[0], 'property')
    if (k && k.toLowerCase() === key) return attr(m[0], 'content') ?? ''
  }
  return null
}
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`)

/** Runs the Basic Website Audit (same 33 tasks as the team's template). */
export async function runAudit({ url, html, links, pages }) {
  const origin = new URL(url).origin
  const host = new URL(url).hostname.replace(/^www\./, '')
  const items = []
  const add = (no, section, task, status, value, comment = '') => items.push({ no, section, task, status, value, comment })
  const S1 = 'Measurement', S2 = 'On-Page Optimization', S3 = 'Image Optimization', S4 = 'Page Performance, Technical & Backlink Analysis'

  // internal links to spot-check
  const internal = []
  for (const l of links || []) {
    try {
      const u = new URL(l, url); u.hash = ''
      if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, '') !== host) continue
      if (/\.(jpg|jpeg|png|gif|webp|svg|pdf|zip|css|js|ico|mp4)(\?|$)/i.test(u.pathname)) continue
      if (!internal.includes(u.href)) internal.push(u.href)
    } catch {}
  }

  const [robots, sitemap, favicon, psiM, psiD, linkChecks] = await Promise.all([
    safeGet(`${origin}/robots.txt`, { maxBytes: 50000 }).catch(() => null),
    safeGet(`${origin}/sitemap.xml`, { maxBytes: 20000 }).catch(() => null),
    /<link\b[^>]*rel=["'][^"']*icon/i.test(html) ? Promise.resolve({ status: 200 }) : safeGet(`${origin}/favicon.ico`, { read: false }).catch(() => null),
    pageSpeed(url, 'mobile'),
    pageSpeed(url, 'desktop'),
    (async () => {
      const out = []
      const queue = internal.slice(0, 15)
      await Promise.all(Array.from({ length: 5 }, async () => {
        for (let u; (u = queue.shift()); ) {
          const r = await safeGet(u, { read: false, timeout: 10000 }).catch(() => ({ status: 0 }))
          out.push({ url: u, status: r.status })
        }
      }))
      return out
    })(),
  ])

  // ---- Measurement
  const hasGA = /gtag\/js\?id=(G|UA|AW)-|google-analytics\.com\/(analytics|ga)\.js|GoogleAnalyticsObject|['"]G-[A-Z0-9]{6,}['"]/i.test(html)
  const hasGTM = /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/i.test(html)
  const gsc = meta(html, 'google-site-verification')
  add(1, S1, 'Google Search Console', gsc ? 'pass' : 'manual', gsc ? 'Verification tag found' : 'Cannot verify', gsc ? '' : 'Verification may be via DNS. Confirm in the Search Console account.')
  add(2, S1, 'Google Analytics Account', hasGA ? 'pass' : 'issue', hasGA ? 'Tag detected on page' : 'Not detected on page', 'Detected from page source only. Confirm in backend.')
  add(3, S1, 'Google Tag Manager', hasGTM ? 'pass' : 'issue', hasGTM ? 'Tag detected on page' : 'Not detected on page', 'Detected from page source only. Confirm in backend.')
  add(4, S1, 'Google My Business', 'manual', 'Needs manual check', 'Search the business name on Google Maps.')

  // ---- On-page
  const withQuery = internal.filter((u) => new URL(u).search).length
  add(5, S2, 'User-friendly URLs', internal.length && withQuery / internal.length > 0.3 ? 'issue' : 'pass', internal.length && withQuery / internal.length > 0.3 ? 'Issue Found' : 'Present', internal.length ? `${withQuery} of ${internal.length} sampled links use query strings` : 'URLs appear friendly')
  add(6, S2, 'SSL Certificate', url.startsWith('https://') ? 'pass' : 'issue', url.startsWith('https://') ? 'Present' : 'Issue Found', url.startsWith('https://') ? 'HTTPS loads successfully' : 'Site is not served over HTTPS')
  const canon = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0]
  add(7, S2, 'Canonical URL', canon ? 'pass' : 'issue', canon ? 'Present' : 'Not Present', canon ? attr(canon, 'href') || '' : '')

  const title = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
  const desc = meta(html, 'description')
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean)
  const h2n = (html.match(/<h2\b/gi) || []).length
  const metaProblems = []
  if (!title) metaProblems.push('Title is missing')
  else if (title.length < 15 || title.length > 65) metaProblems.push(`Title is ${title.length} characters ("${title.slice(0, 50)}")`)
  if (!desc) metaProblems.push('Description is missing')
  else if (desc.length < 70 || desc.length > 170) metaProblems.push(`Description is ${desc.length} characters`)
  add(8, S2, 'Meta Tags', metaProblems.length ? 'issue' : 'pass', metaProblems.length ? 'Present (Not Proper)' : 'Present', metaProblems.join('. '))
  const hdr = []
  if (h1s.length === 0) hdr.push('No H1 found')
  if (h1s.length > 1) hdr.push(`${h1s.length} H1 tags (should be 1)`)
  if (h2n === 0) hdr.push('No H2 tags')
  add(9, S2, 'Optimize Header Tags on Landing Pages (h1, h2..)', hdr.length ? 'issue' : 'pass', hdr.length ? 'Issue Found' : 'Present', hdr.join('. ') || (h1s[0] ? `H1: ${h1s[0].slice(0, 80)}` : ''))

  const bad = linkChecks.filter((l) => l.status >= 400 || l.status === 0)
  const nf = bad.filter((l) => l.status === 404)
  add(10, S2, '404 Issues', nf.length ? 'issue' : 'pass', nf.length ? 'Present' : 'None found', nf.length ? `Page: ${nf.slice(0, 3).map((l) => l.url).join(', ')}` : `${linkChecks.length} internal links checked`)
  const ogT = meta(html, 'og:title'), ogD = meta(html, 'og:description')
  add(11, S2, 'OG Title & Description', ogT && ogD ? 'pass' : 'issue', ogT && ogD ? 'Present' : 'Issue Found', [!ogT && 'og:title missing', !ogD && 'og:description missing'].filter(Boolean).join(', '))
  const robotsMeta = meta(html, 'robots')
  add(12, S2, 'Robots Tag', robotsMeta && /noindex/i.test(robotsMeta) ? 'issue' : 'pass', robotsMeta ? 'Present' : 'Not set (indexable by default)', robotsMeta && /noindex/i.test(robotsMeta) ? 'Page is set to noindex' : robotsMeta || '')
  const titles = (pages || []).map((p) => (p.title || '').trim()).filter(Boolean)
  const dupTitles = titles.length !== new Set(titles).size
  add(13, S2, 'Duplicate Content Check', dupTitles ? 'issue' : 'pass', dupTitles ? 'Issue Found' : 'No duplicates in pages read', dupTitles ? 'Identical titles across pages' : `Compared ${titles.length} pages only. Run a full crawl tool for a complete check.`)
  const viewport = meta(html, 'viewport')
  add(14, S2, 'Mobile Friendly', viewport ? 'pass' : 'issue', viewport ? (psiM ? `${psiM.score}%, Mobile Performance Score` : 'Viewport tag present') : 'Issue Found', viewport ? '' : 'No viewport meta tag')
  add(15, S2, 'Website Schema', /application\/ld\+json/i.test(html) ? 'pass' : 'issue', /application\/ld\+json/i.test(html) ? 'Present' : 'Not Present')
  const sitemapOk = sitemap && sitemap.status === 200 && /<(urlset|sitemapindex)/i.test(sitemap.text)
  const robotsOk = robots && robots.status === 200 && /(user-agent|sitemap|disallow)/i.test(robots.text) && !/<html/i.test(robots.text)
  add(16, S2, 'XML sitemaps', sitemapOk || (robotsOk && /sitemap:/i.test(robots.text)) ? 'pass' : 'issue', sitemapOk || (robotsOk && /sitemap:/i.test(robots.text)) ? 'Present' : 'Not Found', '/sitemap.xml')
  add(17, S2, 'Favicon', favicon && favicon.status === 200 ? 'pass' : 'issue', favicon && favicon.status === 200 ? 'Present' : 'Not Present')
  add(18, S2, 'Robots.txt File', robotsOk ? 'pass' : 'issue', robotsOk ? 'Present' : 'Server not found', robotsOk ? '' : `${origin}/robots.txt did not return a valid file`)
  const social = [...new Set([...html.matchAll(/https?:\/\/(?:www\.)?(facebook|instagram|twitter|x|linkedin|youtube|pinterest|tiktok)\.com\/[^"'\s<>]+/gi)].map((m) => m[1].toLowerCase()))]
  add(19, S2, 'Social Media', social.length ? 'pass' : 'issue', social.length ? 'Present' : 'Not Present', social.join(', '))
  const hasForm = /<form\b/i.test(html)
  add(20, S2, 'Form Submission', hasForm ? 'pass' : 'issue', hasForm ? 'Present' : 'No form on home page', hasForm ? 'Form found. Check the enquiry path: form-only contact suggests an AI sales agent.' : '')
  add(21, S2, 'Site:domain', 'manual', 'Needs manual check', `Search site:${host} on Google.`)
  add(22, S2, 'Cloaking', 'manual', 'Needs manual check', 'Compare what Googlebot sees with what visitors see.')

  // ---- Images
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0])
  const noAlt = imgs.filter((t) => !/\balt\s*=\s*["'][^"']+["']/i.test(t)).length
  add(23, S3, 'Image Alt text', noAlt ? 'issue' : 'pass', noAlt ? 'Missing Alt Text' : 'Present', noAlt ? `Missing Alt Text for ${noAlt} of ${imgs.length} images on the home page` : `${imgs.length} images checked`)
  const imgIssue = psiM?.imageSavings != null && psiM.imageSavings < 0.9
  add(24, S3, 'Image Size Optimization', psiM ? (imgIssue ? 'issue' : 'pass') : 'manual', psiM ? (imgIssue ? 'Need Optimization' : 'OK') : 'Needs manual check', psiM ? '' : 'PageSpeed data unavailable')

  // ---- Performance
  const lcp = psiM?.lcpMs
  add(25, S4, 'Page Loading Time', lcp == null ? 'manual' : lcp > 2500 ? 'issue' : 'pass', lcp == null ? 'Not measured' : `${(lcp / 1000).toFixed(1)} s`, lcp == null ? 'PageSpeed Insights unavailable. Add PAGESPEED_API_KEY.' : 'Largest Contentful Paint (mobile)')
  add(26, S4, 'Page Size', psiM?.bytes ? (psiM.bytes > 3 * 1048576 ? 'issue' : 'pass') : 'manual', psiM?.bytes ? kb(psiM.bytes) : `HTML only: ${kb(html.length)}`, psiM?.bytes ? 'Total transfer size (mobile)' : 'Full page weight not measured')
  add(27, S4, 'Mobile Page Speed Optimization', psiM ? (psiM.score < 80 ? 'issue' : 'pass') : 'manual', psiM ? `${psiM.score}%` : 'Not measured')
  add(28, S4, 'Desktop Page Speed Optimization', psiD ? (psiD.score < 80 ? 'issue' : 'pass') : 'manual', psiD ? `${psiD.score}%` : 'Not measured')
  add(29, S4, 'Broken Link Check', bad.length ? 'issue' : 'pass', bad.length ? 'Present' : 'None found', bad.length ? bad.slice(0, 3).map((l) => `${l.status || 'no response'}: ${l.url}`).join(', ') : `${linkChecks.length} internal links checked`)
  for (const [no, task] of [[30, 'Domain Authority'], [31, 'Spam Score'], [32, 'Backlinks Count'], [33, 'Plagiarism']]) add(no, S4, task, 'manual', 'Needs SEO tool', 'Requires Moz, Ahrefs or similar. Not available automatically.')

  return { items, checkedAt: new Date().toISOString() }
}
