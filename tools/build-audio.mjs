// Cuts the game's clips (assets/Audio) from the owner's recordings (assets/SFX,
// kept out of the deploy by .dclignore). Run: node tools/build-audio.mjs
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
