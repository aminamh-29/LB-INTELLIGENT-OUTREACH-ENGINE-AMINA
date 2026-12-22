import PDFDocument from 'pdfkit'

const GREEN = '#38761d', RED = '#dc2626', INK = '#1e293b', HEAD = '#0f172a', ZEBRA = '#f1f5f9', MUTED = '#64748b'
// Built-in PDF fonts only cover Latin-1 + common punctuation; drop anything else (emoji etc.)
const clean = (s) => String(s ?? '').replace(/[^\x09\x0A\x20-\x7E -ÿ–—‘’“”•…€]/g, '')

const collect = (doc) => new Promise((resolve, reject) => {
  const chunks = []
  doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject)
})

/** Draws a table with word-wrapped cells, page breaks and a repeating header. */
function table(doc, { x, widths, head, rows, top, bottom, headFill = HEAD, zebra = true, size = 9, colors = [] }) {
  const w = widths.reduce((a, b) => a + b, 0)
  const rowH = (cells, font) => {
    doc.font(font).fontSize(size)
    return Math.max(...cells.map((c, i) => doc.heightOfString(clean(c), { width: widths[i] - 12 }))) + 10
  }
  const drawHead = () => {
    const h = rowH(head, 'Helvetica-Bold'), y = doc.y
    doc.rect(x, y, w, h).fill(headFill)
    let cx = x
    head.forEach((t, i) => { doc.fillColor('#fff').font('Helvetica-Bold').fontSize(size).text(clean(t), cx + 6, y + 5, { width: widths[i] - 12 }); cx += widths[i] })
    doc.y = y + h
  }
  if (head) { if (doc.y + 30 > doc.page.height - bottom) { doc.addPage(); doc.y = top } drawHead() }
  rows.forEach((cells, r) => {
    const h = rowH(cells, 'Helvetica')
    if (doc.y + h > doc.page.height - bottom) { doc.addPage(); doc.y = top; if (head) drawHead() }
    const y = doc.y
    if (zebra && r % 2) doc.rect(x, y, w, h).fill(ZEBRA)
    let cx = x
    cells.forEach((t, i) => { doc.fillColor(colors[r]?.[i] || INK).font('Helvetica').fontSize(size).text(clean(t), cx + 6, y + 5, { width: widths[i] - 12 }); cx += widths[i] })
    doc.y = y + h
  })
}

/* ------------------------------------------------------------ audit PDF */
export function auditPdf(lead) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: 40, bottom: 40, left: 40, right: 40 } })
  const done = collect(doc)
  const items = lead.audit?.items || []
  const widths = [36, 250, 170, doc.page.width - 80 - 456]
  const x = 40, W = doc.page.width - 80
  const bar = (text, size, h) => {
    if (doc.y + h > doc.page.height - 40) { doc.addPage(); doc.y = 40 }
    doc.rect(x, doc.y, W, h).fill(GREEN)
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(size).text(clean(text), x, doc.y + (h - size) / 2 - 1, { width: W, align: 'center' })
    doc.y += h
  }
  doc.y = 40
  bar('Basic Website Audit', 20, 34)
  doc.fillColor('#1d4ed8').font('Helvetica').fontSize(10).text(clean(lead.website), x, doc.y + 6, { width: W, align: 'center', link: lead.website })
  doc.y += 26
  const sections = []
  for (const it of items) { const l = sections[sections.length - 1]; l && l[0] === it.section ? l[1].push(it) : sections.push([it.section, [it]]) }
  let first = true
  for (const [sec, rows] of sections) {
    if (sec !== 'Measurement') bar(sec, 10, 22)
    table(doc, {
      x, widths, size: 9, zebra: false, top: 40, bottom: 40,
      head: first ? ['No', 'Task', 'Status', 'Comments'] : null,
      rows: rows.map((r) => [String(r.no), r.task, r.value, r.comment]),
      colors: rows.map((r) => [null, null, r.status === 'issue' ? '#dc2626' : r.status === 'manual' ? MUTED : INK, MUTED]),
    })
    first = false
  }
  const issues = items.filter((i) => i.status === 'issue').length, manual = items.filter((i) => i.status === 'manual').length
  doc.moveDown(0.8).fillColor(MUTED).font('Helvetica').fontSize(8).text(clean(`${issues} issues found, ${items.length - issues - manual} passed, ${manual} need a manual check or a paid tool. Red = problem found. Grey = could not be verified automatically. Page-source checks cover the home page only. Generated ${new Date().toLocaleDateString('en-GB')}.`), x, doc.y, { width: W })
  doc.end()
  return done
}

/* --------------------------------------------------------- proposal PDF */
const val = (lead, no) => { const i = lead.audit?.items.find((x) => x.no === no); return i && i.status !== 'manual' ? i.value : 'To be verified' }
const issueOf = (lead, no) => { const i = lead.audit?.items.find((x) => x.no === no); return i?.status === 'issue' ? i : null }

export function proposalPdf(lead, settings) {
  const c = settings.company, pr = settings.proposal, p = lead.proposal
  if (!p) throw new Error('No proposal for this lead')
  const M = { top: 118, bottom: 80, left: 50, right: 50 }
  const doc = new PDFDocument({ size: 'A4', margins: M, bufferPages: true })
  const done = collect(doc)
  const W = doc.page.width - M.left - M.right, x = M.left
  const name = lead.company || lead.domain
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  const heading = (n, t) => { if (doc.y > doc.page.height - M.bottom - 70) { doc.addPage() } doc.moveDown(0.7).fillColor(RED).font('Helvetica-Bold').fontSize(12).text(`${n}. ${clean(t)}`, x, doc.y, { width: W }); doc.moveDown(0.3) }
  const para = (t, o = {}) => doc.fillColor(INK).font('Helvetica').fontSize(10).text(clean(t), x, doc.y, { width: W, lineGap: 2, ...o })

  doc.fillColor(HEAD).font('Helvetica-Bold').fontSize(17).text('SEO PROPOSAL & MONTHLY GROWTH STRATEGY', x, M.top, { width: W })
  doc.moveDown(0.5)
  doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text('Client: ', x, doc.y, { continued: true }).font('Helvetica').text(`${clean(name)}   |   `, { continued: true }).font('Helvetica-Bold').text('Website: ', { continued: true }).font('Helvetica').text(clean(lead.domain))
  doc.font('Helvetica-Bold').text('Prepared by: ', x, doc.y, { continued: true }).font('Helvetica').text(`${clean(c.name)}   |   `, { continued: true }).font('Helvetica-Bold').text('Date: ', { continued: true }).font('Helvetica').text(date)
  doc.moveDown(0.8)
  table(doc, { x, widths: [W * 0.4, W * 0.3, W * 0.3], top: M.top, bottom: M.bottom, zebra: false, size: 10, head: ['MONTHLY SEO PACKAGE', 'TARGET KEYWORDS', 'SERVICE BASIS'], rows: [[pr.price, `${p.keywords.length} Keywords`, pr.basis]] })

  heading(1, 'Objective'); para(p.objective)
  heading(2, 'Key Findings From Website Audit')
  const onpage = [8, 9].map((n) => issueOf(lead, n)).filter(Boolean).map((i) => i.comment).join('. ')
  const tech = [10, 6, 18, 13].map((n) => issueOf(lead, n)).filter(Boolean).map((i) => i.task).join(', ')
  const meas = [2, 3].map((n) => issueOf(lead, n)).filter(Boolean).map((i) => i.task).join(' and ')
  table(doc, { x, widths: [W * 0.35, W * 0.65], top: M.top, bottom: M.bottom, size: 9.5, head: ['Area', 'Audit finding'], rows: [
    ['Domain authority / backlinks', `${val(lead, 30)} / ${val(lead, 32)}`],
    ['Mobile / desktop performance', `${val(lead, 27)} / ${val(lead, 28)}`],
    ['Page loading time / size', `${val(lead, 25)} / ${val(lead, 26)}`],
    ['On-page SEO', onpage || 'No major issues found'],
    ['Image SEO', issueOf(lead, 23)?.comment || 'No missing alt text found'],
    ['Technical issues', tech || 'None flagged'],
    ['Measurement', meas ? `${meas} not detected` : 'Tracking tags detected'],
  ] })
  doc.moveDown(0.3).fillColor(MUTED).fontSize(8).text('All audit findings will be rechecked before fixes; some items may need hosting or developer access.', x, doc.y, { width: W })

  heading(3, `Target Keyword Plan (${p.keywords.length} Keywords)`)
  const half = Math.ceil(p.keywords.length / 2), kr = []
  for (let i = 0; i < half; i++) kr.push([String(i + 1), p.keywords[i] || '', p.keywords[i + half] ? String(i + half + 1) : '', p.keywords[i + half] || ''])
  table(doc, { x, widths: [28, W / 2 - 28, 28, W / 2 - 28], top: M.top, bottom: M.bottom, size: 9.5, head: ['#', 'Keyword', '#', 'Keyword'], rows: kr })
  doc.moveDown(0.3).fillColor(MUTED).fontSize(8).text('Final keyword selection is subject to product relevance, search intent, search volume, competitiveness and ranking validation.', x, doc.y, { width: W })

  heading(4, 'Monthly SEO Scope')
  for (const s of pr.scope) { doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(`${clean(s.title)}: `, x, doc.y, { continued: true, width: W, lineGap: 2 }).font('Helvetica').text(clean(s.text)); doc.moveDown(0.4) }
  heading(5, 'Monthly Deliverables')
  table(doc, { x, widths: [W * 0.55, W * 0.45], top: M.top, bottom: M.bottom, size: 9.5, head: ['Service', 'Monthly quantity / scope'], rows: pr.deliverables })
  heading(6, 'Ongoing Growth Process'); para(pr.process)
  heading(7, 'Pricing and Terms')
  table(doc, { x, widths: [W * 0.6, W * 0.4], top: M.top, bottom: M.bottom, zebra: false, size: 10, head: ['Package', 'Investment'], rows: [[pr.packageName, pr.price]] })
  doc.moveDown(0.5); pr.terms.forEach((t) => { para(t); doc.moveDown(0.4) })
  heading(8, 'Conclusion'); para(p.conclusion)
  doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10).fillColor(INK).text(`Prepared by ${clean(c.name)}`, x, doc.y); doc.font('Helvetica').text(clean(pr.preparedBy))

  // letterhead + footer on every page
  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const ml = doc.page.margins.bottom; doc.page.margins.bottom = 0
    doc.fillColor(HEAD).font('Helvetica-Bold').fontSize(20).text(clean(c.name), M.left, 42, { width: W * 0.55, lineBreak: false })
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
    doc.moveTo(M.left, 100).lineTo(M.left + W, 100).lineWidth(0.6).strokeColor('#cbd5e1').stroke()
    const fy = doc.page.height - 58
    doc.moveTo(M.left, fy - 8).lineTo(M.left + W, fy - 8).lineWidth(0.6).strokeColor('#cbd5e1').stroke()
    doc.fillColor(MUTED).fontSize(8).text(clean(c.address), M.left, fy, { width: W * 0.55, lineBreak: true })
    doc.text(clean([c.phone, c.email].filter(Boolean).join('\n')), M.left + W * 0.6, fy, { width: W * 0.4, align: 'right' })
    doc.fillColor(MUTED).text(`Page ${i + 1} of ${range.count}`, M.left, doc.page.height - 22, { width: W, align: 'center', lineBreak: false })
    doc.page.margins.bottom = ml
  }
  doc.end()
  return done
}
