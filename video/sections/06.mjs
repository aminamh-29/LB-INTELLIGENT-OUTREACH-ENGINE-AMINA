import { INBOX, PORT } from '../demo.mjs'
import * as L from '../lib.mjs'
import { openCompany } from './04.mjs'

const last = (text) => `[...document.querySelectorAll('main button')].filter((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}) && b.getClientRects().length).pop()`
const dialog = (text) => `[...document.querySelectorAll('[role=alertdialog] button, [role=dialog] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`
const attempt = (n) => `[...document.querySelectorAll('main b')].find((e) => e.textContent.trim() === 'Attempt ${n}')`

async function plan(v, n) {
  await v.scroll(L.css('[role=tablist]'))
  await v.click(L.button('Plan next attempt'))
  await v.skip(async () => { for (let i = 0; i < 40 && !(await L.exists(v, attempt(n))); i++) await L.sleep(1500) })
  if (!(await L.exists(v, attempt(n)))) throw new Error(`Attempt ${n} was not drafted`)
  await L.sleep(900)
  await v.scroll(attempt(n))
}

export default async function (v, demo) {
  await L.title(v, 'Follow up', 'Several attempts, through different channels')
  await openCompany(v, demo, 'Sending')
  await v.card('')
  await L.say(v, 'They clicked but have not replied, so plan attempt two.')
  await plan(v, 2)
  await L.say(v, 'It is written for someone who clicked, and checked against their website again.', 2600)
  await L.say(v, 'You can also start from a saved email template.')
  await v.click(`[...document.querySelectorAll('main button')].filter((b) => b.textContent.includes('Use a template')).pop()`)
  await L.sleep(1600)
  await v.click(`[...document.querySelectorAll('[role=option]')].filter((o) => !o.textContent.includes('Use a template'))[0]`)
  await L.sleep(1200)
  if (await L.exists(v, `document.querySelector('[role=alertdialog]')`)) await v.click(`[...document.querySelectorAll('[role=alertdialog] button')].pop()`)
  await L.sleep(2200)
  await L.say(v, 'Edit anything, then approve and send.')
  await v.click(last('Approve'))
  await L.sleep(1500)
  await v.click(last('Send from company address'))
  await L.sleep(500)
  await v.click(dialog('Send email'))
  await L.sleep(2200)

  const mails = (await (await fetch(`${INBOX}/api/v1/messages`)).json()).messages
  if (mails.length < 2) throw new Error('The second email did not arrive')
  await v.goto(`${INBOX}/`)
  await L.say(v, 'Both emails are now in the test inbox.', 2600)
  await v.goto(`${INBOX}/view/${mails[0].ID}`)
  await L.say(v, 'Here is the second one, as they receive it.', 3200)
  await v.goto(`http://localhost:${PORT}/#/`)
  await openCompany(v, demo, 'Sending')

  await L.say(v, 'Attempt three moves to WhatsApp, which opens up after a click.')
  await v.click(`document.querySelector('main input[placeholder="With country code"]')`)
  await v.type('919000000001')
  await v.click(L.button('Save'))
  await L.sleep(1200)
  await plan(v, 3)
  await v.click(last('Approve'))
  await L.sleep(1500)
  await L.say(v, 'Open it in WhatsApp or copy it, then mark it as sent.')
  await v.click(last('Copy message'))
  await L.sleep(1000)
  await v.click(last('Mark as sent'))
  await L.sleep(500)
  await v.click(dialog('Yes, it was sent'))
  await L.sleep(2000)
  await L.say(v, 'Later attempts follow your plan: LinkedIn, then another email.')
  await plan(v, 4)
  await L.sleep(2500)
  await L.say(v, '', 500)
}
