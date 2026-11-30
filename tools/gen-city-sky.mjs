// Paints the dusk sky behind the city -> blender/textures/city-sky.png: bottom = horizon and below, top = straight up.
//   node tools/gen-city-sky.mjs, then rerun blender/city_sky.py (the model carries the picture).
import { writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pngjs from 'pngjs'

const W = 256
const H = 512
// Height in the picture (0 horizon, 1 straight up) and the colour there.
const STOPS = [
  [0, [138, 92, 84]],
  [0.07, [142, 92, 88]],
  [0.16, [112, 80, 98]],
  [0.3, [72, 64, 98]],
  [0.5, [42, 46, 80]],
  [0.75, [24, 30, 58]],
  [1, [16, 21, 44]]
]
const png = new pngjs.PNG({ width: W, height: H })
let seed = 5
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
for (let y = 0; y < H; y++) {
  const t = 1 - y / (H - 1)
  const k = Math.max(1, STOPS.findIndex(([at]) => at >= t))
  const [[a, from], [b, to]] = [STOPS[k - 1], STOPS[k]]
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4
    // A little noise, so the dark blends don't show as bands.
    const noise = rnd() - 0.5
    for (let c = 0; c < 3; c++) png.data[i + c] = Math.round(from[c] + ((to[c] - from[c]) * (t - a)) / (b - a) + noise * 1.6)
    png.data[i + 3] = 255
  }
}
writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../blender/textures/city-sky.png'), pngjs.PNG.sync.write(png))
