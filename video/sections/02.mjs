import fs from 'node:fs'
import path from 'node:path'
import { OUT } from '../demo.mjs'
import * as L from '../lib.mjs'
const save = async (v) => { await v.click(L.button('Save changes')); await L.sleep(900) }

export default async function (v) {
  // a logo made for the demo
  const png = await v.js(`(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#2954d4'; g.roundRect(0, 0, 128, 128, 28); g.fill(); g.fillStyle = '#fff'; g.font = '600 62px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LB', 64, 68); return c.toDataURL().split(',')[1] })()`)
  const logo = path.join(OUT, 'logo.png'); fs.writeFileSync(logo, Buffer.from(png, 'base64'))

  await L.title(v, 'Set up once', 'Who you are, what you offer, how your emails look')
  await L.open(v, '/settings/company')
  await v.card('')
  await L.say(v, 'Add your logo. It appears in the app and on your emails.')
  await v.point(L.button('Upload image'))
  await v.upload('main input[type=file]', logo)
  await L.sleep(1800)
  await v.highlight(`document.querySelector('main input[type=file]').parentElement`, 1800)
  await L.say(v, 'Say what your company does. The AI writes from this.')
  await v.highlight(L.css('main textarea'), 2800, 1.08)

  await L.say(v, 'List your services. Only approved ones are ever offered.')
  await v.click(`document.querySelector('a[href="#/settings/services"]')`)
  await L.sleep(900)
  await v.highlight(L.panel('Services you offer'), 3400)

  await L.say(v, 'Choose how your emails look.')
  await v.click(`document.querySelector('a[href="#/settings/email"]')`)
  await L.sleep(900)
  await v.click(L.button('Editorial'))
  await v.click(`document.querySelector('[aria-label="Teal"]') || ${L.button('Teal')}`)
  await L.sleep(900)
  await L.say(v, 'Set the button people click, and where it takes them.')
  await v.scroll(L.heading('Buttons'))
  await L.retype(v, `document.querySelector('main input[placeholder="Button text"]')`, 'Book a 20 minute call')
  await v.highlight(L.panel('Buttons'), 2400)
  await L.say(v, 'Add your signature and preferred length.')
  await v.scroll(L.heading('Signature and length'))
  await v.highlight(L.panel('Signature and length'), 2600)
  await save(v)

  await L.say(v, 'Plan the follow-ups: which channel, and after how many days.')
  await v.click(`document.querySelector('a[href="#/settings/followups"]')`)
  await L.sleep(900)
  await v.highlight(L.panel('Sequence'), 3200)
  await L.say(v, 'Check that the AI, crawler and mail are connected.')
  await v.click(`document.querySelector('a[href="#/settings/connections"]')`)
  await L.sleep(1200)
  await v.highlight(L.css('main'), 3000)
  await L.say(v, '', 500)
}
