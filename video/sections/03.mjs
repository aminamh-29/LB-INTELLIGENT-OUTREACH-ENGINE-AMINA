import * as L from '../lib.mjs'
const field = (hint) => `document.querySelector('[role=dialog] input[placeholder^="${hint}"]')`

export default async function (v, demo) {
  await L.title(v, 'Add and research', 'Give it a website. It reads the pages for you.')
  await L.open(v, '/')
  await v.card('')
  await L.say(v, 'Add Harbor & Pine with its website.')
  await v.click(L.button('Add company'))
  await v.click(field('Website')); await v.type('example.com')
  await v.click(field('Company name')); await v.type('Harbor & Pine')
  await v.click(field('Email')); await v.type('hello@harborandpine.example')
  await v.click(L.button('Add and research'))
  await L.sleep(1500)
  if (!(await demo.call('/engine/companies')).some((c) => c.company === 'Harbor & Pine')) throw new Error('The company was not added')
  await L.say(v, 'It now reads their pages, checks facts and writes a draft.', 4200)
  await L.say(v, 'A short wait, trimmed from this video.')
  await v.skip(async () => {
    for (let i = 0; i < 100; i++) {
      await L.sleep(2000)
      const run = (await demo.call('/engine/runs')).find((r) => r.company === 'Harbor & Pine')
      if (run && /review|approved|failed|insufficient/.test(run.status)) return
    }
  })
  await L.sleep(3000)
  if (!(await L.exists(v, L.tab('Research')))) {
    await v.click(`[...document.querySelectorAll('main a[href^="#/company/"]')].find((a) => a.textContent.includes('Harbor'))`)
    await L.sleep(1500)
  }
  await L.say(v, 'Done. Progress and the next step are on top.')
  await v.highlight(L.panel('Progress'), 3000)
  await v.click(L.tab('Research'))
  await L.sleep(800)
  await v.scroll(L.css('[role=tablist]'))
  await L.say(v, 'A summary, and how well they fit.')
  await v.highlight(L.panel('Business summary'), 3000, 1.06)
  await L.say(v, 'Every fact is a quote from their website, with the time it was read.')
  await v.scroll(L.heading('Evidence'))
  await v.highlight(L.panel('Evidence'), 3600, 1.04)
  await L.say(v, 'Then: who to write to, and what to propose.')
  await v.scroll(L.heading('What to propose'))
  await v.highlight(L.panel('What to propose'), 3200)
  await L.say(v, '', 500)
}
