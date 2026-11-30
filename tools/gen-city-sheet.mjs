// Paints the whole city at dusk on one 1024 x 1024 sheet -> blender/textures/city-sheet.png. The city model only glows
// with this picture and takes no light from the scene (owner 2026-11-30), so light and shade are painted here.
//   node tools/gen-city-sheet.mjs, then rerun blender/city.py (the model carries the picture).
// Left: six facades, 4 windows wide and 16 floors high (bottom floors warm from the street, top floors catch the sky).
// Right: far skyline in two depths, shop front, lamp light on road and pavement, plain colours (order: COLORS in city.py).
import { writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pngjs from 'pngjs'

const N = 1024
const png = new pngjs.PNG({ width: N, height: N })
let seed = 23
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
function put(x, y, [r, g, b]) {
  const k = (y * N + x) * 4
  png.data[k] = clamp(r)
  png.data[k + 1] = clamp(g)
  png.data[k + 2] = clamp(b)
  png.data[k + 3] = 255
}
function rect(x, y, w, h, color) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, typeof color === 'function' ? color(i, j) : color)
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const scale = (c, f) => c.map((v) => v * f)
const add = (a, b) => a.map((v, i) => v + b[i])

// ---- facades ----
const CW = 32
const CH = 64
const FACADES = [
  [56, 62, 80], // slate
  [88, 58, 60], // brick
  [48, 56, 86], // blue
  [46, 70, 78], // teal
  [88, 77, 76], // sand
  [104, 98, 98] // ours
]
const WARM = [[255, 200, 104], [255, 222, 150], [250, 180, 90]]
/** Street glow at the bottom, dusk sky on the top floors. h: 0 at the street, 16 at the roof. */
const dusk = (color, h) => add(scale(mix(color, [84, 92, 120], 0.3 * Math.max(0, (h - 9) / 7)), 0.78 + 0.34 * Math.max(0, (h - 7) / 9)), scale([62, 34, 12], Math.exp(-h / 1.6)))
FACADES.forEach((tint, s) => {
  const x0 = s * 4 * CW
  rect(x0, 0, 4 * CW, N, (_, y) => dusk(tint, (N - y) / CH))
  for (let f = 0; f < 16; f++) {
    const y0 = N - (f + 1) * CH
    rect(x0, y0 + CH - 3, 4 * CW, 3, (_, y) => scale(dusk(tint, (N - y) / CH), 0.78)) // floor line
    for (let c = 0; c < 4; c++) {
      const x = x0 + c * CW + 6
      const y = y0 + 12
      rect(x - 2, y - 2, 24, 42, (_, j) => scale(dusk(tint, (N - j) / CH), 0.7)) // frame
      rect(x, y, 20, 38, (_, j) => mix([22, 27, 42], [44, 52, 74], (y + 38 - j) / 38)) // glass: a little sky in the top
      rect(x - 2, y + 40, 24, 3, (_, j) => scale(dusk(tint, (N - j) / CH), 1.3)) // sill
      if (rnd() < 0.36) {
        const warm = WARM[Math.floor(rnd() * 3)]
        const blind = rnd() < 0.35 ? 12 : 0
        rect(x, y + blind, 20, 38 - blind, (_, j) => scale(warm, 0.82 + 0.18 * ((y + 38 - j) / 38))) // brighter by the ceiling
        if (rnd() < 0.3) rect(x + 4, y + 27, 8, 11, [120, 78, 44]) // somebody's desk
      }
      rect(x + 9, y, 2, 38, (_, j) => scale(dusk(tint, (N - j) / CH), 0.7)) // mullion
    }
  }
})

// ---- right-hand column ----
const R = 768
// Far skyline, 16 x 8 small windows each: the nearer towers, then the farther, paler ones.
for (const [y0, low, high, pane, glow, chance] of [
  [0, [56, 60, 82], [56, 60, 82], 0.8, [255, 206, 128], 0.2],
  [128, [84, 86, 100], [84, 86, 100], 0.92, [214, 182, 132], 0.13]
]) {
  const body = (_, y) => mix(low, high, (y0 + 128 - y) / 128) // same top and bottom: tall towers are stacked
  rect(R, y0, 256, 128, body)
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 16; c++) {
      const lit = rnd() < chance
      rect(R + c * 16 + 4, y0 + r * 16 + 4, 8, 9, lit ? glow : (i, y) => scale(body(i, y), pane))
    }
}
// Shop front: warm window between dark posts, a counter along the bottom.
rect(R, 256, 128, 128, (x, y) => scale([255, 196, 104], 0.72 + 0.28 * ((384 - y) / 128)))
for (const x of [0, 41, 83, 122]) rect(R + x, 256, 6, 128, [70, 46, 34])
rect(R, 256, 128, 6, [70, 46, 34])
rect(R, 356, 128, 28, [128, 82, 46])
// Lamp light on the road and on the pavement: fades into their plain colours at the edge.
const ROAD = [40, 42, 52]
const WALK = [72, 73, 84]
for (const [x0, ground] of [[R, ROAD], [R + 128, WALK]])
  rect(x0, 384, 128, 128, (x, y) => {
    const d = Math.min(1, Math.hypot(x - x0 - 63.5, y - 447.5) / 63)
    return add(ground, scale([150, 104, 46], (1 - d) * (1 - d) * 0.9))
  })
// Plain colours, 32 px squares, eight to a row; same order as COLORS in city.py.
const COLORS = [
  [58, 63, 80], // roof
  [74, 79, 97], // trim
  ROAD,
  WALK,
  [176, 168, 142], // paint
  [255, 226, 160], // lamp
  [255, 62, 48], // red
  [222, 150, 52], // car
  [44, 84, 66], // leaf
  [112, 64, 58], // brick
  [16, 17, 20] // dark
]
COLORS.forEach((c, i) => rect(R + (i % 8) * 32, 512 + Math.floor(i / 8) * 32, 32, 32, c))

writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../blender/textures/city-sheet.png'), pngjs.PNG.sync.write(png))
