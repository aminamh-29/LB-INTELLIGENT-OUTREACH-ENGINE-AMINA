import { INBOX, PORT } from '../demo.mjs'
import * as L from '../lib.mjs'
import { openCompany } from './04.mjs'
const confirmed = (text) => `[...document.querySelectorAll('[role=alertdialog] button, [role=dialog] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`

export default async function (v, demo) {
  await L.title(v, 'The first email', 'From your address to their inbox')
  await fetch(`${INBOX}/api/v1/messages`, { method: 'DELETE' }) // the demo's own test inbox
  await openCompany(v, demo, 'Sending')
  await v.card('')
  await L.say(v, 'The approved email is ready to go.', 2400)
  if (await L.exists(v, L.button('Approve'))) { await v.click(L.button('Approve')); await L.sleep(1500) }
  await v.click(L.button('Send from company address'))
  await L.say(v, 'One last confirmation.', 1800)
  await v.click(confirmed('Send email'))
  await L.sleep(2500)

  const mail = (await (await fetch(`${INBOX}/api/v1/messages`)).json()).messages[0]
  const body = await (await fetch(`${INBOX}/api/v1/message/${mail.ID}`)).json()
  await v.goto(`${INBOX}/view/${mail.ID}`)
  await L.say(v, 'This is a test inbox, so you can see what arrives.', 4000)
  const tracked = (body.HTML.match(new RegExp(`http://localhost:${PORT}/[^"'<> ]+`, 'g')) || []).find((u) => !/unsub|brand/i.test(u))
  if (tracked) {
    await L.say(v, 'They click the button.')
    const spot = `(() => { const f = document.querySelector('iframe'); const a = [...(f?.contentDocument?.querySelectorAll('a') || [])].find((x) => x.textContent.includes('Book')); if (!a) return null; a.scrollIntoView({ block: 'center' }); const r = a.getBoundingClientRect(), o = f.getBoundingClientRect(); const box = { x: o.x + r.x, y: o.y + r.y, width: r.width, height: r.height }; return { getBoundingClientRect: () => box, scrollIntoView() {} } })()`
    if (await L.exists(v, spot)) { await v.point(spot); await L.sleep(900) }
    await v.goto(tracked)
    await L.say(v, 'It opens your booking page, and the click is recorded.', 3600)
  }
  if (!(await demo.call('/analytics?days=0')).engagement.clicked) throw new Error('The click was not recorded')
  await v.goto(`http://localhost:${PORT}/#/`)
  await openCompany(v, demo, 'Sending')
  await v.js('scrollTo(0, 0)'); await L.sleep(900)
  await L.say(v, 'Back in the portal, the company shows as clicked.')
  await v.highlight(L.panel('Progress'), 3400)
  await L.say(v, '', 500)
}
