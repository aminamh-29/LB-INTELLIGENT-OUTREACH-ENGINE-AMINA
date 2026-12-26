// node video/make.mjs 01      record one section
// node video/make.mjs join    join every recorded section and add the music
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { OUT, startDemo, hasState } from './demo.mjs'
import { openBrowser } from './browser.mjs'
import { writeMusic } from './music.mjs'
import { PLAN } from './plan.mjs'

const file = (id) => path.join(OUT, `section-${id}.mp4`)
const length = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]))
const progress = () => {
  const done = PLAN.filter((s) => fs.existsSync(file(s.id)))
  console.log(`\nProgress: ${done.length} of ${PLAN.length} sections`)
  for (const s of PLAN) console.log(`  ${fs.existsSync(file(s.id)) ? '[done]' : '[    ]'} ${s.id} ${s.title}${fs.existsSync(file(s.id)) ? ` (${Math.round(length(file(s.id)))}s)` : ''}`)
}
const addMusic = (video, out) => {
  const secs = length(video), wav = path.join(OUT, 'music.wav')
  writeMusic(wav, secs)
  // the music sits well under the voice
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-i', wav, '-filter_complex', '[1:a]volume=0.28[m];[0:a]volume=1.1[s];[s][m]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out])
}

fs.mkdirSync(OUT, { recursive: true })
const what = process.argv[2]
if (what === 'join') {
  const list = path.join(OUT, 'sections.txt'), silent = path.join(OUT, 'joined.mp4')
  fs.writeFileSync(list, PLAN.filter((s) => fs.existsSync(file(s.id))).map((s) => `file '${file(s.id)}'`).join('\n'))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silent])
  addMusic(silent, path.join(OUT, 'lb-outreach-demo.mp4'))
  fs.rmSync(silent)
  console.log(path.join(OUT, 'lb-outreach-demo.mp4'))
} else if (what) {
  // each section starts where the one before it ended
  const ids = what === 'all' ? PLAN.map((s) => s.id) : [what]
  for (const id of ids) {
    const i = PLAN.findIndex((s) => s.id === id), from = i ? PLAN[i - 1].id : 'base'
    if (!hasState(from)) throw new Error(from === 'base' ? 'Run node video/seed.mjs first' : `Record section ${from} first`)
    const { default: script } = await import(`./sections/${id}.mjs`)
    const demo = await startDemo(from)
    let browser
    try {
      browser = await openBrowser(demo.token)
      await browser.record(file(id), (v) => script(v, demo)).catch(async (e) => {
        await browser.snap(path.join(OUT, 'failed.png'))
        console.log(await browser.js('location.hash + " :: " + document.body.innerText.slice(0, 900)'))
        throw e
      })
      demo.save(id)
      addMusic(file(id), path.join(OUT, `preview-${id}.mp4`))
    } finally { browser?.close(); await demo.stop() }
    progress()
  }
}
if (!what || what === 'join') progress()
