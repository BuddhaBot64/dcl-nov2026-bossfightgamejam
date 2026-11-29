// Generates assets/images/paper-sheet.png: white paper with a red border, for
// the Paper Spray sheets. The image is stretched over a LENGTH x WIDTH sheet
// (attacks.ts), so the border is wider in pixels across the short side.
const fs = require('fs')
const { PNG } = require('pngjs')
const S = 128, LENGTH = 0.45, WIDTH = 0.32
const BORDER = Number(process.argv[2] ?? 0.05) // metres
const bx = Math.round((BORDER / LENGTH) * S), by = Math.round((BORDER / WIDTH) * S)
const png = new PNG({ width: S, height: S })
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const red = x < bx || x >= S - bx || y < by || y >= S - by
  png.data.set(red ? [255, 0, 0, 255] : [255, 255, 255, 255], (y * S + x) * 4)
}
fs.writeFileSync('assets/images/paper-sheet.png', PNG.sync.write(png))
