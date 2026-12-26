import * as L from '../lib.mjs'
import { openCompany } from './04.mjs'

const dialog = (text) => `[...document.querySelectorAll('[role=alertdialog] button, [role=dialog] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`
const replied = `[...document.querySelectorAll('main button')].filter((b) => b.textContent.trim() === 'Replied' && b.getClientRects().length)[0]`

export default async function (v, demo) {
  await L.title(v, 'They replied', 'Follow-ups stop, and a person takes over')
  await openCompany(v, demo, 'Sending')
  await v.card('')
  await L.say(v, 'When a reply comes in, record it on the email.')
  await v.scroll(replied)
  await v.click(replied)
  await L.sleep(700)
  await v.click(dialog('Log replied'))
  await L.sleep(2000)
  await v.js('scrollTo(0, 0)'); await L.sleep(900)
  await L.say(v, 'Every stage is now complete, and pending attempts are cancelled.')
  await v.highlight(L.panel('Progress'), 3200)

  await L.open(v, '/')
  await L.say(v, 'On the pipeline, drag them across to Customer.')
  await v.click(L.button('Pipeline'))
  await L.sleep(1200)
  const column = (name) => `[...document.querySelectorAll('main div.w-64')].find((c) => c.firstElementChild.textContent.startsWith('${name}'))`
  const card = `[...document.querySelectorAll('main .cursor-grab')].find((c) => c.textContent.includes('Harbor & Pine'))`
  // bring the later stages into view
  await v.js(`(() => { const c = ${column('Engaged')}; c.parentElement.scrollTo({ left: c.offsetLeft - c.parentElement.firstElementChild.offsetLeft, behavior: 'smooth' }) })()`)
  await L.sleep(1200)
  // hold the board still while dragging, or it scrolls on its own near the edge
  await v.js(`${column('Engaged')}.parentElement.style.overflow = 'hidden'`)
  await v.drag(card, column('Customer'))
  if (!(await L.exists(v, `document.querySelector('[role=dialog]')?.textContent.includes('to a customer')`))) throw new Error('The card was not dropped on Customer')
  await L.say(v, 'Note the plan and value, and save them as a customer.')
  await v.click(`document.querySelector('[role=dialog] input[placeholder^="Plan"]')`); await v.type('Order automation')
  await v.click(`document.querySelector('[role=dialog] input[placeholder^="Value"]')`); await v.type('Rs. 25,000 / month')
  await v.click(`[...document.querySelectorAll('[role=dialog] button')].filter((b) => !/Cancel|Close/.test(b.textContent + b.getAttribute('aria-label'))).pop()`)
  await L.sleep(1800)
  await L.say(v, 'And they appear in your clients.')
  await v.click(L.button('Clients'))
  await L.sleep(1800)
  if (!(await L.exists(v, `document.querySelector('main table').textContent.includes('Harbor')`))) throw new Error('No client record')
  await v.highlight(L.css('main table'), 2800)
  await openCompany(v, demo, 'History')
  await L.say(v, 'The whole story is kept on the company.')
  await v.highlight(L.css('main [role=tabpanel]') + ' || ' + L.css('main'), 3600)
  await L.say(v, '', 500)
}
