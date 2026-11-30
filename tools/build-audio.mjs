// Cuts the game's clips (assets/Audio) from the owner's recordings (assets/SFX,
// kept out of the deploy by .dclignore). Run: node tools/build-audio.mjs
import { execFileSync } from 'child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

const IN = 'assets/SFX/'
const OUT = 'assets/Audio/'
mkdirSync(OUT, { recursive: true })

/** 16-bit PCM WAV -> mono floats. */
function read(file) {
  const b = readFileSync(IN + file)
  let o = 12, ch = 1, sr = 44100, data = null
  while (o < b.length - 8) {
    const id = b.toString('latin1', o, o + 4)
    const n = b.readUInt32LE(o + 4)
    if (id === 'fmt ') {
      ch = b.readUInt16LE(o + 10)
      sr = b.readUInt32LE(o + 12)
      if (b.readUInt16LE(o + 22) !== 16) throw new Error(`${file}: not 16-bit`)
    }
    if (id === 'data') data = b.subarray(o + 8, Math.min(b.length, o + 8 + n))
    o += 8 + n + (n & 1)
  }
  const x = new Float64Array(Math.floor(data.length / 2 / ch))
  for (let i = 0; i < x.length; i++) {
    let v = 0
    for (let c = 0; c < ch; c++) v += data.readInt16LE((i * ch + c) * 2)
    x[i] = v / ch / 32768
  }
  return { x, sr }
}
const cut = ({ x, sr }, from, to) => ({ x: x.slice(Math.round(from * sr), Math.round(to * sr)), sr })
function normalise({ x, sr }, peak) {
  const m = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
  return { x: x.map((v) => (v * peak) / m), sr }
}
/** Soft clip: raises a quiet bed without a few peaks limiting it. */
const drive = ({ x, sr }, g) => ({ x: x.map((v) => Math.tanh(v * g)), sr })
function fade({ x, sr }, inS, outS) {
  return { x: x.map((v, i) => v * Math.min(1, i / (inS * sr), (x.length - 1 - i) / (outS * sr))), sr }
}
/** Seamless loop: the last `s` seconds are crossfaded into the start. */
function loop({ x, sr }, s) {
  const n = Math.round(s * sr)
  const len = x.length - n
  const y = x.slice(0, len)
  for (let i = 0; i < n; i++) {
    const t = ((i / n) * Math.PI) / 2
    y[i] = x[i] * Math.sin(t) + x[len + i] * Math.cos(t)
  }
  return { x: y, sr }
}
function write(file, { x, sr }) {
  const b = Buffer.alloc(44 + x.length * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + x.length * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(sr, 24)
  b.writeUInt32LE(sr * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(x.length * 2, 40)
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  writeFileSync(OUT + file, b)
  console.log(file, (x.length / sr).toFixed(2) + ' s', b.length, 'bytes')
}

// One staple hitting the floor: the single hit at 1.34 s.
write('staple-land.wav', fade(normalise(cut(read('Staple - landing (need to isolate).wav'), 1.335, 1.7), 0.9), 0.002, 0.08))
write('staple-fire.wav', fade(normalise(cut(read('Staple - firing.wav'), 0.015, 0.49), 0.9), 0.002, 0.06))
write('activation-loop.wav', normalise(drive(loop(cut(read('Printer - activation phase.wav'), 0.28, 4.42), 0.25), 2.5), 0.85))
const copies = {
  'Printer - End of attack phase (1).mp3': 'printer-break-1.mp3',
  'Printer - End of attack phase (2).mp3': 'printer-break-2.mp3',
  'Printer - End of attack phase (3).mp3': 'printer-break-3.mp3',
  'paper crumple.mp3': 'paper-crumple.mp3'
}
for (const [from, to] of Object.entries(copies)) copyFileSync(IN + from, OUT + to)

// ---- CC0 sounds (assets/SFX/cc0; sources in the README credits) and the fire walls ----
// Needs ffmpeg: set FFMPEG to its path if it is not on PATH.
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const ffmpeg = (args, input) => execFileSync(FFMPEG, ['-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 })
function decode(file) {
  const b = ffmpeg(['-i', IN + file, '-ac', '1', '-ar', '44100', '-f', 's16le', '-'])
  const x = new Float64Array(b.length >> 1)
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2) / 32768
  return { x, sr: 44100 }
}
function encode(file, { x, sr }) {
  const b = Buffer.alloc(x.length * 2)
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2))
  ffmpeg(['-f', 's16le', '-ar', String(sr), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', OUT + file], b)
  console.log(file, (x.length / sr).toFixed(2) + ' s')
}
const shot = (out, src, from, to, peak = 0.85, gain = 0) => {
  const s = cut(decode('cc0/' + src), from, to)
  encode(out, fade(normalise(gain ? drive(s, gain) : s, peak), 0.003, Math.min(0.1, (to - from) / 4)))
}
shot('warning.ogg', 'beep-beep.mp3', 0, 0.36)
shot('toner-blast.ogg', 'explosion.mp3', 0.16, 1.9)
shot('paper-hit.ogg', 'ball-impact.mp3', 0.49, 0.75)
shot('ignite.ogg', 'fire-ignite.mp3', 0.26, 0.98)
shot('zap.ogg', 'electric-zap.mp3', 0, 0.72)
shot('countdown.ogg', 'robotic-countdown.mp3', 0.08, 3.6)
shot('hurry.ogg', 'bomb-beeps.mp3', 0.1, 2.04, 0.7)
shot('ding.ogg', 'desk-bell.mp3', 0.05, 1.1)
shot('failure.ogg', 'horn-fail-1.mp3', 0.06, 3.5)
shot('victory.ogg', 'win-jingle.ogg', 0, 3.75)
// The end of the printer: a motor's whine running down for 2.6 s (raised, as it is
// 14 dB under the blast), then the blast at 9.205 s, a second bang and a crash of parts.
{
  const BLAST = 9.205
  const { x, sr } = cut(decode('618489__anderlk__exploding-washing-machine.wav'), BLAST - 2.6, 13.4)
  const y = x.map((v, i) => {
    const toBlast = Math.max(0, Math.min(1, (i / sr - 2.585) / 0.015))
    return Math.tanh(v * 3.2) * 0.8 * (1 - toBlast) + v * toBlast
  })
  encode('victory-explosion.ogg', fade(normalise({ x: y, sr }, 0.95), 0.35, 0.5))
}
// Ten separate grunts from one recording.
const oof = decode('cc0/oof.mp3')
;[[0.3, 0.66], [1.62, 1.88], [2.92, 3.18], [4.97, 5.42], [6.26, 6.64], [8.25, 8.7], [9.97, 10.4], [11.65, 11.98], [13.11, 13.34], [14.28, 14.52]].forEach(([a, b], i) =>
  encode(`oof-${i + 1}.ogg`, fade(normalise(cut(oof, a - 0.01, b), 0.8), 0.004, 0.06)))
encode('fire-walls.ogg', normalise(drive(loop(cut(decode('Fire wall - burning.mp3'), 0, 15), 0.5), 5), 0.8))
const rms = ({ x }) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)
const running = normalise(loop(cut(decode('cc0/office-printer.mp3'), 5.1, 14.3), 0.4), 0.7)
encode('printer-running.ogg', running)
// Stages 2-3, on top of printer-running and at the same loudness.
const haywire = loop(cut(decode('Printer - Haywire.wav'), 100, 115), 0.6)
encode('printer-haywire.ogg', drive(haywire, rms(running) / rms(haywire)))
// The last 5 s, where it runs down; the busiest 3.4 s of paper; one button press.
encode('wind-down.ogg', fade(normalise(drive(cut(decode('Printer - Wind down.wav'), 12.25, 17.1), 3), 0.85), 0.02, 0.6))
encode('paper-eject.ogg', fade(normalise(drive(cut(decode('Printer - paper ejection.wav'), 9.6, 13.1), 10), 0.85), 0.02, 0.3))
encode('button.ogg', fade(normalise(cut(decode('Participation station - button press.mp3'), 0.2, 0.62), 0.85), 0.003, 0.06))
ffmpeg(['-i', IN + 'cc0/urban-boss-battle.ogg', '-c:a', 'libvorbis', '-q:a', '2', OUT + 'music-battle.ogg'])
