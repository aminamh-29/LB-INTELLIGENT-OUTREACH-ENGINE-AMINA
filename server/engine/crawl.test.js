import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { crawlForResearch } from './crawl.js'

// a Firecrawl stand-in that always answers with an empty page
function stub(markdown) {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      req.resume().on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ success: true, data: { markdown, links: [], metadata: { title: '' } } })) })
    }).listen(0, '127.0.0.1', () => resolve(s))
  })
}

test('an empty Firecrawl homepage falls back to the built-in fetcher', { timeout: 60000 }, async (t) => {
  const s = await stub('')
  t.after(() => s.close())
  process.env.FIRECRAWL_URL = `http://127.0.0.1:${s.address().port}`
  process.env.FIRECRAWL_API_KEY = 'test'
  const notes = []
  const pages = await crawlForResearch('https://bridges2000.com', 'firecrawl', () => {}, notes)
  assert.ok(pages.length >= 1 && pages[0].text.length > 500, 'pages read by the fallback')
  assert.ok(notes.some((n) => /empty page/i.test(n)))
})

test('a Firecrawl page with text is kept and no fallback note is added', { timeout: 60000 }, async (t) => {
  const s = await stub('Bridges 2000 company text. '.repeat(10))
  t.after(() => s.close())
  process.env.FIRECRAWL_URL = `http://127.0.0.1:${s.address().port}`
  process.env.FIRECRAWL_API_KEY = 'test'
  const notes = []
  const pages = await crawlForResearch('https://bridges2000.com', 'firecrawl', () => {}, notes)
  assert.equal(pages.length, 1)
  assert.ok(pages[0].text.includes('Bridges 2000 company text'))
  assert.equal(notes.length, 0)
})
