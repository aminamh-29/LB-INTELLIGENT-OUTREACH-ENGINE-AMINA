import * as L from '../lib.mjs'

export default async function (v, demo) {
  if (!(await demo.call('/users').catch(() => [])).length) console.log('users list not available')
  await L.title(v, 'Work as a team', 'Each person gets the access they need')
  await L.open(v, '/users')
  await v.card('')
  await L.say(v, 'Admins manage everything.', 2400)
  await L.say(v, 'Operators research and write. Reviewers check and approve.')
  await v.highlight(L.css('main'), 3600)
  await L.open(v, '/settings/limits')
  await L.say(v, 'Admins also set the score needed for approval.')
  await v.highlight(L.css('main'), 2800)
  await L.open(v, '/settings/prompts')
  await L.say(v, 'And can adjust the writing instructions, with versions.')
  await v.highlight(L.css('main'), 2600)
  await L.say(v, '')
  await v.card('LB Outreach', 'Research. Write. Check. Approve. Send.')
  await L.sleep(4200)
}
