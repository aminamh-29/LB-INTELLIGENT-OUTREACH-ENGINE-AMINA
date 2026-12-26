import * as L from '../lib.mjs'
import { openCompany } from './04.mjs'

export default async function (v, demo) {
  await L.title(v, 'Keep an eye on it', 'History, results and cost')
  await L.open(v, '/history')
  await v.card('')
  await L.say(v, 'Every research run: when, by whom, and what it cost.')
  await v.highlight(L.css('main table'), 3000)
  await v.click(L.link('/activity'))
  await L.sleep(900)
  await L.say(v, 'Every change is recorded against the person who made it.')
  await v.highlight(L.css('main'), 3200)
  await v.click(L.link('/analytics'))
  await L.sleep(900)
  await L.say(v, 'Analytics: from added to replied, and email quality.')
  await v.highlight(L.panel('From added to reply'), 2800, 1.08)
  await v.highlight(L.panel('Email quality'), 2600, 1.1)
  await v.click(L.link('/usage'))
  await L.sleep(1500)
  await L.say(v, 'Usage shows AI spend and pages read.')
  await v.highlight(L.css('main'), 3400)
  await L.say(v, '')
  await openCompany(v, demo, 'Lighthouse')
  await L.say(v, 'Lighthouse can also check how fast their website is, kept separate from emails.')
  await v.highlight(L.button('Run Lighthouse'), 3200)
  await L.say(v, '', 500)
}
