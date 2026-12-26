// Turns a narration line into speech. ElevenLabs when its key is in .env, otherwise Gemini.
// Each line is kept, so re-recording a section does not pay for it again.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
process.loadEnvFile(path.join(ROOT, '.env'))
const DIR = path.join(ROOT, 'video/out/voice')
const eleven = process.env.ELEVENLABS_API_KEY
export const PROVIDER = eleven ? 'ElevenLabs' : 'Gemini'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function request(url, headers, body) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...headers, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000) })
    if (res.ok) return res
    if (i >= 4 || (res.status !== 429 && res.status < 500)) throw new Error(`${PROVIDER} voice failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
    await wait(15000 * (i + 1))
  }
}

let voiceId = process.env.ELEVENLABS_VOICE_ID
async function synthesize(text, raw) {
  if (eleven) {
    const headers = { 'xi-api-key': eleven }
    voiceId ||= (await (await request('https://api.elevenlabs.io/v1/voices', headers)).json()).voices.find((v) => v.category === 'premade')?.voice_id
    const res = await request(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, headers, { text, model_id: 'eleven_multilingual_v2' })
    fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()))
    return []
  }
  const res = await request('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent', { 'x-goog-api-key': process.env.GEMINI_API_KEY },
    { contents: [{ parts: [{ text: `Say in a calm, clear, friendly tone: ${text}` }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Sulafat' } } } } })
  const data = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.inlineData?.data
  if (!data) throw new Error('Gemini returned no audio')
  fs.writeFileSync(raw, Buffer.from(data, 'base64'))
  return ['-f', 's16le', '-ar', '24000', '-ac', '1']
}

export async function speak(text) {
  fs.mkdirSync(DIR, { recursive: true })
  const file = path.join(DIR, crypto.createHash('sha1').update(`${PROVIDER}|${text}`).digest('hex').slice(0, 16) + '.wav')
  if (!fs.existsSync(file)) {
    const raw = file + '.raw', format = await synthesize(text, raw)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...format, '-i', raw, '-ar', '44100', '-ac', '1', file])
    fs.rmSync(raw)
  }
  return { file, ms: Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])) * 1000 }
}
