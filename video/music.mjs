// Original background music, generated here: soft chords with a light plucked pattern. Nothing licensed.
import fs from 'node:fs'
const RATE = 44100
const CHORDS = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 62]]
const hz = (n) => 440 * 2 ** ((n - 69) / 12)

export function writeMusic(file, seconds) {
  const n = Math.ceil(seconds * RATE), buf = Buffer.alloc(44 + n * 2)
  const BAR = 4, BEAT = 0.5
  for (let i = 0; i < n; i++) {
    const t = i / RATE, chord = CHORDS[Math.floor(t / BAR) % 4], p = t % BAR
    const swell = Math.min(1, p / 0.8, (BAR - p) / 0.8)
    let v = chord.reduce((s, note) => s + Math.sin(2 * Math.PI * hz(note) * t) + 0.3 * Math.sin(2 * Math.PI * hz(note) * 1.004 * t), 0) * 0.042 * swell
    const step = Math.floor(t / BEAT), q = t % BEAT
    v += Math.sin(2 * Math.PI * hz(chord[[0, 2, 1, 3][step % 4]] + 12) * t) * 0.05 * Math.exp(-q * 7) * Math.min(1, q * 200)
    const fade = Math.min(1, t / 2, (seconds - t) / 3)
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * fade)) * 32767), 44 + i * 2)
  }
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  fs.writeFileSync(file, buf)
}
