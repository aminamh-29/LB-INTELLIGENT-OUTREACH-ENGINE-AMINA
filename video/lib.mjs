import { sleep } from './browser.mjs'
export { sleep }
const q = JSON.stringify
const shown = '.filter((e) => e.getClientRects().length)'
export const button = (text) => `[...document.querySelectorAll('[role=dialog] button, [role=alertdialog] button, main button')]${shown}.find((b) => b.textContent.trim().startsWith(${q(text)}))`
export const tab = (text) => `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.trim() === ${q(text)})`
export const link = (to) => `document.querySelector('aside a[href="#${to}"]')`
export const heading = (text) => `[...document.querySelectorAll('main h2, main h3')].find((h) => h.textContent.trim().startsWith(${q(text)}))`
export const panel = (text) => `(${heading(text)})?.closest('section') || (${heading(text)})?.parentElement`
export const css = (s) => `document.querySelector(${q(s)})`
export const exists = (v, target) => v.js(`!!(${target})`)

export async function title(v, big, small) {
  await v.card(big, small)
  await sleep(3400)
}
/** Opens a page of the portal and waits for it. */
export async function open(v, hash, ms = 1400) { await v.js(`location.hash=${q('#' + hash)}; scrollTo(0, 0)`); await sleep(ms) }
/** Replaces what is in a field by typing, as a person would. */
export async function retype(v, target, text) { await v.click(target); await v.js(`(${target}).select()`); await v.type(text) }
export async function say(v, text, ms) { await v.caption(text); if (ms) await sleep(ms) }
