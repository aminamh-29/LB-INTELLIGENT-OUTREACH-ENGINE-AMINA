// Drives headless Chrome over its DevTools protocol and records what is on screen.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { OUT, PORT } from './demo.mjs'
import { speak } from './voice.mjs'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// cursor, spotlight, caption and title card, drawn inside the page
const OVERLAY = `(() => {
  if (window.__v) return
  const ease = 'cubic-bezier(.22,1,.36,1)'
  const add = (css, html = '') => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; e.innerHTML = html; document.body.appendChild(e); return e }
  const spot = add('left:0;top:0;width:100vw;height:100vh;border-radius:14px;box-shadow:0 0 0 100vmax rgba(15,23,42,0);transition:all .8s ' + ease)
  const cursor = add('left:720px;top:500px;transition:left .9s ' + ease + ',top .9s ' + ease, '<svg width="22" height="26" viewBox="0 0 26 30" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,.25))"><path d="M2 2v22l6-5.5 4 9 4.5-2-4-8.8 8.5-.4z" fill="#111827" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>')
  const caption = add('left:0;right:0;bottom:30px;display:flex;justify-content:center')
  const card = add('inset:0;display:grid;place-content:center;justify-items:center;background:#fff;color:#0f172a;font-family:Outfit,system-ui,sans-serif;text-align:center;opacity:0;transition:opacity .6s')
  const rise = (el, delay) => el.animate([{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 650, delay, easing: ease, fill: 'both' })
  const words = (text, step, start) => text.split(' ').map((w, i) => { const s = document.createElement('span'); s.textContent = w; s.style.cssText = 'display:inline-block;margin:0 .14em'; rise(s, start + i * step); return s })
  window.__v = {
    move(x, y) { cursor.style.left = x - 2 + 'px'; cursor.style.top = y - 2 + 'px' },
    ripple(x, y) { const r = add('left:' + (x - 8) + 'px;top:' + (y - 8) + 'px;width:16px;height:16px;border-radius:50%;border:2px solid #2563eb'); r.animate([{ transform: 'scale(.6)', opacity: 1 }, { transform: 'scale(2.8)', opacity: 0 }], { duration: 550, easing: ease }).onfinish = () => r.remove() },
    spot(b) {
      const on = !!b, r = b ? { x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 } : { x: 0, y: 0, w: innerWidth, h: innerHeight }
      Object.assign(spot.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', boxShadow: '0 0 0 100vmax rgba(15,23,42,' + (on ? .2 : 0) + ')' })
    },
    zoom(b, k) {
      const root = document.querySelector('main'); if (!root) return
      root.style.transition = 'transform 1.1s ' + ease
      if (b && !root.style.transform) { const r = root.getBoundingClientRect(); root.style.transformOrigin = (b.x + b.w / 2 - r.x) + 'px ' + (b.y + b.h / 2 - r.y) + 'px' }
      root.style.transform = b ? 'scale(' + k + ')' : ''
    },
    caption(text) {
      const old = caption.firstChild
      if (old) old.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 250, fill: 'forwards' }).onfinish = () => old.remove()
      if (!text) return
      const pill = document.createElement('div')
      pill.style.cssText = 'position:absolute;bottom:0;white-space:nowrap;padding:11px 22px;border-radius:999px;background:rgba(255,255,255,.96);border:1px solid #e2e8f0;box-shadow:0 10px 30px rgba(15,23,42,.14);color:#0f172a;font:500 18px/1.4 Outfit,system-ui,sans-serif'
      pill.append(...words(text, 45, 300)); caption.appendChild(pill); rise(pill, 150)
    },
    card(title, sub) {
      if (!title) { card.style.opacity = 0; cursor.style.opacity = 1; return }
      card.innerHTML = '<div style="font-size:60px;font-weight:600;letter-spacing:-.03em"></div><div style="height:3px;width:56px;background:#2563eb;border-radius:2px;margin:18px 0"></div><div style="font-size:21px;color:#64748b"></div>'
      const [h, line, p] = card.children
      h.append(...words(title, 140, 200)); p.append(...words(sub || '', 60, 900))
      line.animate([{ width: '0px' }, { width: '56px' }], { duration: 700, delay: 600, easing: ease, fill: 'both' })
      card.style.opacity = 1; cursor.style.opacity = 0
    },
  }
})()`

export async function openBrowser(token) {
  const profile = path.join(OUT, 'chrome')
  fs.rmSync(profile, { recursive: true, force: true })
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' })
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 50 && !fs.existsSync(portFile); i++) await sleep(200)
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  let id = 0, frames = null, skipped = 0, paused = false, cues = [], talking = 0
  const waiting = new Map()
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id, late = setTimeout(() => { waiting.delete(n); reject(new Error(`Chrome did not answer ${method} ${String(params.expression || '').slice(0, 120)}`)) }, 25000)
    waiting.set(n, { resolve: (r) => { clearTimeout(late); resolve(r) }, reject: (e) => { clearTimeout(late); reject(e) } })
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); return m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result) }
    if (m.method === 'Page.screencastFrame') {
      send('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {}) // Chrome drops this one while a page is changing
      if (!paused) frames?.push({ at: Date.now() - skipped, data: m.params.data })
    }
  })
  const CAST = () => send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080 })
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value
  }
  await send('Page.enable')
  // the portal ignores clicks from automated browsers, and these recorded clicks stand in for a person's
  await send('Network.setUserAgentOverride', { userAgent: (await send('Browser.getVersion')).userAgent.replace('HeadlessChrome', 'Chrome') })
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 4 / 3, mobile: false })
  await send('Network.setCookie', { name: (await import('./cookie.mjs')).COOKIE, value: token, url: `http://localhost:${PORT}/`, httpOnly: true })
  await send('Page.navigate', { url: `http://localhost:${PORT}/#/` })
  await sleep(2500)
  await js(OVERLAY)

  /** `target` is a JS expression that gives the element to point at. */
  const box = async (target) => {
    for (let i = 0; i < 30; i++) {
      const b = await js(`(() => { const e = ${target}; if (!e) return null; e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
      if (b) return b
      await sleep(200)
    }
    throw new Error(`Nothing on screen for ${target}`)
  }
  // where each spoken line starts, on the same clock as the frames
  const say = (voice, delay) => { const at = Date.now() - skipped + delay; if (frames) cues.push({ at, file: voice.file }); talking = at + voice.ms + 250 }
  const api = {
    js,
    /** Shows a line and reads it out. The next line waits until this one has been said. */
    async caption(text) {
      let voice
      if (text) await api.skip(async () => { voice = await speak(text) })
      await api.hush()
      if (text) console.log('    ·', text)
      await js(`__v.caption(${JSON.stringify(text)})`)
      if (voice) say(voice, 350)
    },
    async card(title, sub) {
      if (!title) { await api.hush(); return js('__v.card("")') }
      let voice
      await api.skip(async () => { voice = await speak(`${title}. ${sub}`) })
      await api.hush()
      await js(`__v.card(${JSON.stringify(title)}, ${JSON.stringify(sub || '')})`)
      say(voice, 500)
    },
    async hush() { const left = talking - (Date.now() - skipped); if (left > 0) await sleep(left) },
    async point(target) {
      await box(target); await sleep(350)
      const b = await box(target), x = b.x + b.w / 2, y = b.y + b.h / 2
      await js(`__v.move(${x}, ${y})`); await sleep(850)
      return { b, x, y }
    },
    /** Dims everything else; with `zoom`, the camera also moves in a little. */
    async highlight(target, ms = 1800, zoom = 0) {
      let b = await box(target)
      if (zoom) { await js(`__v.zoom(${JSON.stringify(b)}, ${zoom})`); await sleep(900); b = await box(target) }
      await js(`__v.spot(${JSON.stringify(b)})`); await sleep(ms); await js('__v.spot(null)')
      if (zoom) { await js('__v.zoom(null)'); await sleep(800) } else await sleep(250)
    },
    /** Types into the focused field, one letter at a time. */
    async type(text) { for (const c of text) { await send('Input.insertText', { text: c }); await sleep(65) } },
    async key(name, code) { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code }) },
    async scroll(target, ms = 1400) { await js(`(${target}).scrollIntoView({ behavior: 'smooth', block: 'start' })`); await sleep(ms) },
    /** Picks something up and carries it to another place, as with a mouse. */
    async drag(from, to) {
      const a = await api.point(from)
      // measure where it stands now: asking to scroll to it would move the board and leave the aim stale
      const b = await js(`(() => { const r = (${to}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
      const x = b.x + b.w / 2, y = b.y + 90, mouse = (type, px, py) => send('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
      await mouse('mousePressed', a.x, a.y)
      for (let i = 1; i <= 30; i++) {
        const t = i / 30, k = t * t * (3 - 2 * t), px = a.x + (x - a.x) * k, py = a.y + (y - a.y) * k
        await mouse('mouseMoved', px, py)
        await js(`__v.move(${px}, ${py})`); await sleep(45)
      }
      await sleep(700); await mouse('mouseReleased', x, y); await sleep(900)
    },
    async click(target) {
      const { x, y } = await api.point(target)
      await js(`__v.ripple(${x}, ${y})`)
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      await sleep(900)
    },
    /** Opens another page (the demo website, the inbox) and puts the overlay back on it. */
    async goto(url) {
      const on = !!frames
      if (on) { paused = true; await send('Page.stopScreencast') }
      const from = Date.now()
      await send('Page.navigate', { url }); await sleep(1800); await js(OVERLAY)
      if (on) { skipped += Date.now() - from - 300; paused = false; await CAST() }
    },
    /** Leaves a long wait out of the recording. */
    async skip(wait) { const was = paused; paused = true; const from = Date.now(); await wait(); skipped += Date.now() - from; paused = was },
    async upload(selector, path_) {
      const { result } = await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` })
      await send('DOM.setFileInputFiles', { objectId: result.objectId, files: [path_] })
    },
    async snap(file) { fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')) },
    async record(file, script) {
      frames = []; skipped = 0; cues = []; talking = 0
      await CAST()
      await script(api)
      await api.hush()
      await sleep(300)
      await send('Page.stopScreencast')
      const end = Date.now() - skipped, got = frames; frames = null
      const dir = path.join(OUT, 'frames'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
      const list = got.map((f, i) => { fs.writeFileSync(path.join(dir, `${i}.jpg`), Buffer.from(f.data, 'base64')); return `file '${i}.jpg'\nduration ${(((got[i + 1]?.at ?? end) - f.at) / 1000).toFixed(3)}` })
      fs.writeFileSync(path.join(dir, 'list.txt'), list.join('\n') + `\nfile '${got.length - 1}.jpg'\n`)
      const secs = (end - got[0].at) / 1000
      const video = file + '.silent.mp4'
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', `fps=30,scale=1920:1080,fade=t=in:d=0.3,fade=t=out:st=${(secs - 0.4).toFixed(2)}:d=0.4,format=yuv420p`, '-t', secs.toFixed(2), '-c:v', 'libx264', '-crf', '20', video])
      const delays = cues.map((c, i) => `[${i + 2}:a]adelay=${Math.max(0, Math.round(c.at - got[0].at))}:all=1[v${i}]`)
      const mix = `${delays.join(';')};[1:a]${cues.map((_, i) => `[v${i}]`).join('')}amix=inputs=${cues.length + 1}:normalize=0[a]`
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-f', 'lavfi', '-t', secs.toFixed(2), '-i', 'anullsrc=r=44100:cl=mono', ...cues.flatMap((c) => ['-i', c.file]),
        '-filter_complex', cues.length ? mix : '[1:a]anull[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-t', secs.toFixed(2), file])
      fs.rmSync(video)
      return secs
    },
    close() { ws.close(); chrome.kill() },
  }
  return api
}
