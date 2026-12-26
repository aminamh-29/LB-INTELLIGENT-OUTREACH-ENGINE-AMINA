import { SITE_PORT } from '../site.mjs'
import { PORT } from '../demo.mjs'
import * as L from '../lib.mjs'

export default async function (v) {
  await L.title(v, 'LB Outreach', 'From a company website to an approved email')
  await v.goto(`http://127.0.0.1:${SITE_PORT}/`)
  await L.say(v, 'Meet Harbor & Pine, a made-up shop we would like to work with.', 3400)
  await v.highlight(`document.querySelector('main')`, 2600)
  await v.goto(`http://127.0.0.1:${SITE_PORT}/site/help`)
  await L.say(v, 'Their website already hints at where help is needed.', 3600)
  await v.goto(`http://localhost:${PORT}/#/`)
  await L.say(v, 'This is the portal: every company, its contact, status and score.')
  await v.highlight(L.css('main table'), 3400)
  await L.say(v, 'Daily work, insights and management are in the sidebar.')
  await v.highlight(L.css('aside nav'), 2800)
  await L.say(v, 'First, a quick setup.', 2000)
  await L.say(v, '', 500)
}
