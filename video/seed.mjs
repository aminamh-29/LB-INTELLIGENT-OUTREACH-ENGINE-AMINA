// Researches two fictional companies, so lists and charts have something in them.
import fs from 'node:fs'
import path from 'node:path'
import { OUT, startDemo } from './demo.mjs'

fs.mkdirSync(path.join(OUT, 'state'), { recursive: true })
fs.rmSync(path.join(OUT, 'inbox.db'), { force: true })
const demo = await startDemo()
try {
  for (const [company_url, company] of [['https://example.org', 'Cedar Physio'], ['https://example.net', 'Brightway Freight']]) await demo.call('/engine/companies', { company_url, company })
  let list
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    list = await demo.call('/engine/runs')
    if (list.length >= 2 && list.every((r) => /review|approved|failed|cancelled|insufficient/.test(r.status))) break
  }
  console.log(list.map((r) => `${r.company}: ${r.status}, ${r.versions} drafts, $${r.cost.toFixed(4)}`).join('\n'))
  demo.save('base')
} finally { await demo.stop() }
