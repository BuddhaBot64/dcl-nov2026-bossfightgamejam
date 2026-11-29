// Generates assets/images/floor-carpet.png: 2x2 office carpet tiles, streaked
// charcoal fibres, alternating stripe direction (parquet laid). Seamless.
const fs = require('fs')
const { PNG } = require('pngjs')
const S = 512, T = S / 2
const png = new PNG({ width: S, height: S })
let seed = 12345
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
// per-tile, per-line brightness so each fibre line streaks along the stripe
const lines = [0, 1, 2, 3].map(() => Array.from({ length: T }, () => rnd()))
const grain = Array.from({ length: S * S }, () => rnd())
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const tx = x < T ? 0 : 1, ty = y < T ? 0 : 1, t = ty * 2 + tx
  const lx = x % T, ly = y % T
  const vertical = (tx + ty) % 2 === 0
  const line = lines[t][vertical ? lx : ly]
  const along = vertical ? ly : lx
  // fibre: light where the line value is high, broken up along its length
  const broken = Math.sin(along * 0.35 + line * 40) * 0.5 + 0.5
  let v = 66 + (line > 0.55 ? (line - 0.55) * 260 * (0.5 + broken * 0.5) : 0)
  v += (grain[y * S + x] - 0.5) * 22
  const edge = Math.min(lx, ly, T - 1 - lx, T - 1 - ly)
  if (edge < 2) v *= 0.55 // tile seam
  v = Math.max(0, Math.min(255, v))
  const i = (y * S + x) * 4
  png.data[i] = v; png.data[i + 1] = v + 2; png.data[i + 2] = v + 1; png.data[i + 3] = 255
}
fs.writeFileSync('assets/images/floor-carpet.png', PNG.sync.write(png))
