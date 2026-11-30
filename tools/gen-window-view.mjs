// Draws what is outside the arena's windows: four panes of night skyline -> blender/textures/window-view.png.
//   node tools/gen-window-view.mjs, then rerun blender/arena_windows.py (the model carries the picture).
import { mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pngjs from 'pngjs'

const W = 1024
const H = 256
const PANE = W / 4
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../blender/textures/window-view.png')
const png = new pngjs.PNG({ width: W, height: H })
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const set = (x, y, [r, g, b], a = 1) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return
  const i = (y * W + x) * 4
  ;[r, g, b].forEach((c, k) => (png.data[i + k] = Math.round(png.data[i + k] * (1 - a) + c * a)))
  png.data[i + 3] = 255
}
const rect = (x, y, w, h, c) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, c)
}

// Dusk: deep blue above, a haze of light near the streets.
for (let y = 0; y < H; y++) {
  const t = y / H
  for (let x = 0; x < W; x++) set(x, y, [34 + 70 * t * t, 58 + 62 * t, 104 + 36 * t])
}
// Towers: far ones pale, near ones dark with more lit offices.
for (const { color, lit, minH, maxH, minW, maxW, chance } of [
  { color: [48, 70, 112], lit: [128, 138, 142], minH: 90, maxH: 190, minW: 26, maxW: 50, chance: 0.16 },
  { color: [24, 35, 60], lit: [255, 208, 112], minH: 50, maxH: 150, minW: 34, maxW: 64, chance: 0.34 }
]) {
  for (let x = -10; x < W; ) {
    const w = Math.round(minW + rnd() * (maxW - minW))
    const h = Math.round(minH + rnd() * (maxH - minH))
    rect(x, H - h, w, h, color)
    if (rnd() < 0.3) rect(x + (w >> 1), H - h - 16, 3, 16, color)
    for (let wy = H - h + 8; wy < H - 6; wy += 12)
      for (let wx = x + 5; wx < x + w - 6; wx += 10) if (rnd() < chance) rect(wx, wy, 5, 6, lit)
    x += w + Math.round(rnd() * 14)
  }
}
// Cartoon glass: two slanted streaks of light on every pane, like the lounge's windows.
for (let p = 0; p < 4; p++)
  for (let y = 14; y < 130; y++) {
    const lean = Math.round((130 - y) * 0.6)
    for (const [off, thick] of [[28, 20], [60, 7]]) for (let i = 0; i < thick; i++) set(p * PANE + off + lean + i, y, [205, 228, 245], 0.55)
  }
mkdirSync(path.dirname(OUT), { recursive: true })
writeFileSync(OUT, pngjs.PNG.sync.write(png))
