import * as L from '../lib.mjs'
export const openCompany = async (v, demo, tabName) => {
  const c = (await demo.call('/engine/companies')).find((x) => x.company === 'Harbor & Pine')
  await L.open(v, `/company/${c.id}`)
  await v.js(`(${L.tab(tabName)}).click()`); await L.sleep(600)
  await v.scroll(L.css('[role=tablist]'), 800)
}

export default async function (v, demo) {
  await L.title(v, 'Read, check, approve', 'Nothing is sent without a person saying yes')
  await openCompany(v, demo, 'Email')
  await v.card('')
  await L.say(v, 'Three subject lines to choose from.')
  await v.highlight(L.panel('Subject line'), 2800, 1.08)
  await L.say(v, 'The email, written from the facts found.')
  await v.scroll(L.heading('Email'))
  await v.highlight(L.panel('Email'), 3200, 1.05)
  await L.say(v, 'A score and automatic checks catch claims their website does not support.')
  await v.scroll(L.heading('Quality score'))
  await v.highlight(L.panel('Quality score'), 2800)
  await v.highlight(L.panel('Checks'), 2800)
  await L.say(v, 'Pick a design and see exactly how it will look in their inbox.')
  await v.scroll(L.heading('How it will look'))
  for (const design of ['Classic', 'Personal letter', 'Bold banner', 'Light outline']) { await v.click(L.button(design)); await L.sleep(700) }
  await L.say(v, 'It also adapts to a phone screen.')
  await v.click(`document.querySelector('main button[aria-label="Mobile width"]')`)
  await L.sleep(1500)
  await v.click(`document.querySelector('main button[aria-label="Desktop width"]')`)
  await v.click(L.button('Editorial'))
  await L.sleep(800)
  const passes = () => L.exists(v, `(${L.button('Approve')}) && !(${L.button('Approve')}).disabled`)
  for (let i = 0; i < 2 && !(await passes()); i++) {
    await L.say(v, 'A check flagged something, so ask for a new version. It is checked again.')
    await v.click(L.button('Regenerate'))
    await v.skip(async () => { for (let n = 0; n < 40 && !(await passes()); n++) await L.sleep(1500) })
    await L.sleep(1500)
  }
  await L.say(v, 'Happy with it? Approve.')
  if (await passes()) { await v.click(L.button('Approve')); await L.sleep(500); await v.click(L.button('Approve version')) }
  else {
    await L.say(v, 'A check needs a second look. An admin can still approve, on record.', 2000)
    await v.click(L.button('Approve anyway')); await L.sleep(500)
    await v.click(`[...document.querySelectorAll('[role=alertdialog] button, [role=dialog] button')].find((b) => b.textContent.trim() === 'Approve anyway')`)
  }
  await L.sleep(2200)
  await L.say(v, '', 500)
}
