// Fictional businesses for the video. Their websites are served here, and the same server answers the
// crawler's scrape calls, so nothing real is researched.
import http from 'node:http'

export const SITE_PORT = 4320
const SITES = {
  'example.com': { name: 'Harbor & Pine', tag: 'Homeware made slowly, shipped with care', color: '#2f5d50', pages: {
    '/': ['Home', 'Harbor & Pine is an online homeware shop selling hand-poured candles, linen and ceramics directly to customers across India.\n\nEvery order is packed by hand and checked before it leaves our studio.\n\nNew this season: our winter table collection, and free delivery on orders above 2,000 rupees.'],
    '/about': ['About us', 'We started in Kochi in 2021 with three products. Today we ship more than 120 products from one small studio.\n\nOur team of eight handles making, packing and customer questions ourselves.'],
    '/shop': ['Shop', 'Candles, table linen, ceramic cups and gift boxes.\n\nGift boxes are assembled to order, so please allow two extra days.'],
    '/help': ['Orders and help', 'Order questions are answered over WhatsApp and email, Monday to Saturday.\n\nTo track an order, message us with your order number and we will reply with the courier link.\n\nReturns are accepted within fourteen days.'],
    '/careers': ['Careers', 'We are hiring a packing assistant and a customer support associate for the festive season.'],
    '/contact': ['Contact', 'Write to hello@harborandpine.example. Our studio is in Kochi, Kerala.'] } },
  'example.org': { name: 'Cedar Physio', tag: 'Physiotherapy clinics close to home', color: '#1d4ed8', pages: {
    '/': ['Home', 'Cedar Physio runs three physiotherapy clinics in Bengaluru.\n\nBook an appointment by calling the clinic nearest to you. We are opening a fourth clinic this year.'],
    '/services': ['Services', 'Sports injury care, post-surgery rehabilitation and home visits.\n\nPlease fill in a paper intake form on your first visit.'],
    '/contact': ['Contact', 'Write to care@cedarphysio.example.'] } },
  'example.net': { name: 'Brightway Freight', tag: 'Road freight for growing manufacturers', color: '#b45309', pages: {
    '/': ['Home', 'Brightway Freight moves goods by road for manufacturers across South India.\n\nWe added twenty vehicles to our fleet this year.'],
    '/services': ['Services', 'Full truck and part load transport.\n\nFor a quote, email your pickup and drop locations and our team will reply within one working day.\n\nProof of delivery is shared as a scanned copy on request.'],
    '/contact': ['Contact', 'Write to ops@brightwayfreight.example.'] } },
}

const html = (site, path) => {
  const [title, text] = site.pages[path]
  return `<!doctype html><meta charset="utf-8"><title>${site.name}</title><style>body{margin:0;font-family:Outfit,system-ui,sans-serif;background:#faf9f7;color:#1f2937}nav{display:flex;gap:28px;align-items:center;padding:22px 80px;border-bottom:1px solid #e7e5e4}nav b{font-size:22px;color:${site.color};margin-right:auto}a{color:inherit;text-decoration:none}main{max-width:820px;margin:90px auto;padding:0 40px}h1{font-size:52px;letter-spacing:-.02em;margin:0 0 24px;color:${site.color}}p{font-size:21px;line-height:1.7}</style><nav><b>${site.name}</b>${Object.entries(site.pages).map(([p, [t]]) => `<a href="/${path === null ? '' : 'site'}${p === '/' ? '' : p}">${t}</a>`).join('')}</nav><main><h1>${path === '/' ? site.tag : title}</h1>${text.split('\n\n').map((t) => `<p>${t}</p>`).join('')}</main>`
}

export function startSite() {
  const server = http.createServer((req, res) => {
    const page = (code, body) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' }); res.end(body) }
    if (req.method === 'POST' && req.url === '/v2/scrape') {
      let raw = ''
      req.on('data', (c) => { raw += c })
      req.on('end', () => {
        const u = new URL(JSON.parse(raw).url), host = u.hostname.replace(/^www\./, ''), site = SITES[host], found = site?.pages[u.pathname.replace(/\/$/, '') || '/']
        res.writeHead(found ? 200 : 404, { 'content-type': 'application/json' })
        res.end(JSON.stringify(found ? { success: true, data: { metadata: { title: `${found[0]} | ${site.name}` }, markdown: `# ${u.pathname === '/' ? site.name : found[0]}\n\n${found[1]}`, links: Object.keys(site.pages).map((p) => `https://${host}${p}`), rawHtml: '' } } : { success: false, error: 'Not found' }))
      })
      return
    }
    if (req.url === '/book') return page(200, '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;font-family:system-ui;background:#f8fafc"><h1>Book a 20 minute call</h1><p style="color:#64748b">This is where your booking page opens.</p>')
    const path = (req.url.replace(/^\/site/, '') || '/').replace(/\/$/, '') || '/', site = SITES['example.com']
    return site.pages[path] ? page(200, html(site, path)) : page(404, 'Not found')
  })
  return new Promise((resolve) => server.listen(SITE_PORT, '127.0.0.1', () => resolve(server)))
}
