// Generates assets/images/printer-screen-crack.png: the crack over the printer's screen once it is defeated.
// 512x256, hard-edged (used as a cutout): pale lines with a dark rim, so they show on the lit screen, on the
// red result card and on the dead black screen. Run from the project folder: node tools/gen-screen-crack.js
const fs = require('fs')
const { PNG } = require('pngjs')
const W = 512, H = 256
const IMPACT = [322, 104]
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

const segments = [] // [x0, y0, x1, y1, width at start, width at end]
const RAYS = 11
const rays = []
for (let i = 0; i < RAYS; i++) {
  let angle = ((i + (rnd() - 0.5) * 0.6) / RAYS) * Math.PI * 2
  let [x, y] = IMPACT
  const long = i % 3 !== 1
  const reach = long ? 420 : 90 + rnd() * 60
  let width = long ? 8 : 6
  const points = [[x, y]]
  for (let run = 0; run < reach; ) {
    const step = 24 + rnd() * 30
    const a = angle + (rnd() - 0.5) * 0.7
    const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step
    const next = Math.max(3, width - (long ? 0.5 : 1.2))
    segments.push([x, y, nx, ny, width, next])
    // A side branch now and then.
    if (run > 50 && rnd() < 0.3) {
      const b = a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.5), l = 25 + rnd() * 35
      segments.push([nx, ny, nx + Math.cos(b) * l, ny + Math.sin(b) * l, next * 0.8, 2])
    }
    x = nx; y = ny; width = next; run += step
    points.push([x, y])
  }
  rays.push(points)
}
// Web between neighbouring rays, near the impact.
for (const ring of [1, 2]) for (let i = 0; i < RAYS; i++) {
  const a = rays[i][ring], b = rays[(i + 1) % RAYS][ring]
  if (a && b && rnd() < (ring === 1 ? 0.85 : 0.55)) segments.push([...a, ...b, 5, 5])
}

const png = new PNG({ width: W, height: H })
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let d = Math.hypot(x - IMPACT[0], y - IMPACT[1]) - 9 // the hole
  for (const [x0, y0, x1, y1, w0, w1] of segments) {
    const dx = x1 - x0, dy = y1 - y0
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)))
    d = Math.min(d, Math.hypot(x - x0 - dx * t, y - y0 - dy * t) - (w0 + (w1 - w0) * t) / 2)
  }
  png.data.set(d <= 0 ? [222, 232, 238, 255] : d <= 2.5 ? [8, 10, 14, 255] : [8, 10, 14, 0], (y * W + x) * 4)
}
fs.writeFileSync('assets/images/printer-screen-crack.png', PNG.sync.write(png))
