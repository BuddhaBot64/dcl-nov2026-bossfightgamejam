// Generates the printer's Stage 2 and Stage 3 faces (assets/images/printer-face-*.png), in the style of the
// neutral face in printer_boss_head.glb (blender/printer_boss.py). 256x128; the warning card covers the
// bottom 58 %, so the eyes and brows stay above y 54.
const fs = require('fs')
const { PNG } = require('pngjs')
const W = 256, H = 128

function face(file, bg, line, fg, shapes) {
  const png = new PNG({ width: W, height: H })
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = (y === 4 || y === 5 || y === 122 || y === 123) && x > 3 && x < 252
    const on = shapes.some((s) => s(x + 0.5, y + 0.5))
    png.data.set([...(on ? fg : edge ? line : bg), 255], (y * W + x) * 4)
  }
  fs.writeFileSync(file, PNG.sync.write(png))
}
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1
/** A bar from (x0, y0) to (x1, y1), thick pixels tall. */
const bar = (x0, y0, x1, y1, thick) => (x, y) =>
  x >= x0 && x <= x1 && Math.abs(y - (y0 + ((y1 - y0) * (x - x0)) / (x1 - x0))) <= thick / 2
const without = (s, cut) => (x, y) => s(x, y) && !cut(x, y)
/** Everything above the line through (x0, y0) and (x1, y1). */
const aboveLine = (x0, y0, x1, y1) => (x, y) => y < y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)

// Annoyed (amber): half-shut eyes under level lids, brows drawn down; a frown.
face('assets/images/printer-face-annoyed.png', [43, 27, 6], [120, 80, 20], [255, 184, 40], [
  bar(46, 15, 104, 25, 9), bar(152, 22, 210, 10, 9),
  rect(50, 34, 102, 40), rect(62, 40, 92, 54),
  rect(154, 34, 206, 40), rect(164, 40, 194, 54),
  bar(84, 108, 106, 94, 11), bar(106, 94, 150, 94, 9), bar(150, 94, 172, 108, 11)
])

// Angry (red): heavy slanted brows cutting into the eyes, bared zigzag teeth.
const zig = (x) => 86 + 24 * Math.abs((((x - 60) / 17) % 2) - 1)
face('assets/images/printer-face-angry.png', [48, 4, 4], [150, 20, 14], [255, 48, 28], [
  bar(36, 12, 114, 38, 15), bar(142, 38, 220, 12, 15),
  without(rect(52, 10, 96, 56), aboveLine(36, 25, 114, 51)),
  without(rect(160, 10, 204, 56), aboveLine(142, 51, 220, 25)),
  (x, y) => x >= 60 && x <= 196 && Math.abs(y - zig(x)) <= 7
])
