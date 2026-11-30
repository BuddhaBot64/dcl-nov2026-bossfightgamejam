// Draws the tutorial's workplace safety signs -> docs/images/tutorial/*.png (and the poster),
// and the sheet of them used in the lounge -> assets/images/safety-signs.png.
//   node tools/gen-safety-signs.mjs            (needs Microsoft Edge; EDGE=path to use another Chromium)
import { execFileSync } from 'child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import pngjs from 'pngjs'
import { fileURLToPath, pathToFileURL } from 'url'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/images/tutorial')
const GAME = path.join(OUT, '../../../assets/images')
const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const Y = '#ffcc00'
const K = '#111111'
const W = 800
const H = 1000
const FONT = `font-family="Arial Black, Arial, sans-serif" font-weight="900"`

// --- drawing helpers (pictogram space: x 0-800, y 0-560, ground at 535) ---
const path_ = (pts, w = 40) => `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
/** Sign-style person: head, torso and any number of limbs, each a list of points. */
const person = (head, torso, ...limbs) => `<circle cx="${head[0]}" cy="${head[1]}" r="46" fill="${K}"/>` + path_(torso, 70) + limbs.map((l) => path_(l, 38)).join('')
const at = (x, y, s, r, body) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`
const ground = `<rect x="60" y="548" width="680" height="12" fill="${K}"/>`
const text = (x, y, size, s, fill = K) => `<text x="${x}" y="${y}" font-size="${size}" ${FONT} text-anchor="middle" fill="${fill}">${s}</text>`
const sheet = (x, y, s, r) => at(x, y, s, r, `<rect x="-45" y="-60" width="90" height="120" fill="${Y}" stroke="${K}" stroke-width="12"/>` + [-28, -4, 20].map((v) => `<rect x="-26" y="${v}" width="52" height="9" fill="${K}"/>`).join(''))
const ball = (x, y, s = 1) => at(x, y, s, 0, `<path d="M-34-8 L-18-32 L10-36 L33-16 L35 14 L14 34 L-16 33 L-36 14Z" fill="${Y}" stroke="${K}" stroke-width="11" stroke-linejoin="round"/><path d="M-16-12 L4-4 L-4 16 M10-20 L4-4 L22 8" fill="none" stroke="${K}" stroke-width="8" stroke-linecap="round"/>`)
const speed = (x, y, n = 3, len = 70, gap = 26) => Array.from({ length: n }, (_, i) => `<rect x="${x - (i % 2) * 22}" y="${y + i * gap}" width="${len}" height="10" rx="5" fill="${K}"/>`).join('')
const flame = (x, y, s) => at(x, y, s, 0, `<path d="M0-150 C22-105 78-78 62-18 C56 4 34 14 0 14 C-34 14-58 2-62-24 C-68-62-36-72-30-112 C-18-98-10-88-8-76 C2-96 4-124 0-150Z" fill="${K}"/><path d="M2-66 C14-44 34-34 28-10 C24 2 12 6 0 6 C-14 6-26 0-27-14 C-28-32-12-38-8-54Z" fill="${Y}"/>`)
const staple = (x, y, s, r) => at(x, y, s, r, `<path d="M-44 60 V-34 H44 V60" fill="none" stroke="${K}" stroke-width="22" stroke-linejoin="miter"/>`)
const cross = (x, y, s) => at(x, y, s, 0, `<ellipse rx="70" ry="22" fill="none" stroke="${K}" stroke-width="10"/><path d="M-96 0 H96 M0-34 V34" stroke="${K}" stroke-width="10"/>`)
/** The boss: monitor head with an angry face on a three-drawer printer; its feet are at 0,0. */
const printer = (x, y, s) => at(x, y, s, 0, `<rect x="-110" y="-230" width="220" height="230" rx="10" fill="${K}"/><rect x="-125" y="-16" width="250" height="18" fill="${K}"/>
  <rect x="-90" y="-212" width="180" height="46" fill="${Y}"/>${[-60, -20, 20, 60].map((v) => `<rect x="${v - 11}" y="-198" width="22" height="18" fill="${K}"/>`).join('')}
  ${[-148, -102, -56].map((v) => `<rect x="-90" y="${v}" width="180" height="34" fill="${Y}"/><rect x="-32" y="${v + 11}" width="64" height="12" fill="${K}"/>`).join('')}
  <rect x="-16" y="-270" width="32" height="50" fill="${K}"/><rect x="-105" y="-400" width="210" height="140" rx="12" fill="${K}"/><rect x="-88" y="-384" width="176" height="108" fill="${Y}"/>
  <path d="M-64-366 L-22-346 L-30-322 L-58-330Z M64-366 L22-346 L30-322 L58-330Z" fill="${K}"/><path d="M-44-292 L-22-306 L0-292 L22-306 L44-292" fill="none" stroke="${K}" stroke-width="10"/>`)
const arrow = (d, id) => `<defs><marker id="${id}" markerWidth="4" markerHeight="4" refX="1.4" refY="2" orient="auto"><path d="M0 0 L4 2 L0 4Z" fill="${K}"/></marker></defs><path d="${d}" fill="none" stroke="${K}" stroke-width="13" stroke-dasharray="26 20" marker-end="url(#${id})"/>`

// --- the signs: [file, header, pictogram, big line, small lines] ---
const SIGNS = [
  ['1-join', 'NOTICE', ground +
    person([215, 120], [[215, 215], [215, 340]], [[195, 350], [165, 525]], [[235, 350], [275, 525]], [[225, 205], [310, 265], [405, 285]], [[200, 210], [150, 290], [155, 365]]) +
    `<polygon points="455,548 720,548 680,325 495,325" fill="${K}"/><rect x="430" y="292" width="310" height="40" rx="8" fill="${K}"/><path d="M445 292 a45 34 0 0 1 90 0Z" fill="${K}"/>
     <rect x="578" y="205" width="22" height="90" fill="${K}"/><rect x="480" y="70" width="230" height="145" rx="12" fill="${K}"/><rect x="498" y="88" width="194" height="109" fill="${Y}"/>` + text(595, 160, 54, 'JOIN') + text(588, 460, 110, '!', Y),
    'REPORT FOR DUTY', 'Press the button|to join the fight.'],
  ['2-grab', 'MANDATORY', ground +
    person([395, 205], [[215, 300], [325, 248]], [[205, 315], [265, 425], [210, 525]], [[190, 315], [165, 430], [95, 525]], [[335, 260], [385, 350], [455, 415]], [[305, 265], [330, 365], [425, 455]]) +
    [0, 1, 2, 3].map((i) => `<rect x="${470 + (i % 2) * 14}" y="${508 - i * 30}" width="225" height="34" fill="${Y}" stroke="${K}" stroke-width="11"/>`).join('') + sheet(585, 385, 0.62, 76) +
    ball(530, 100, 1.05) + ball(625, 100, 1.05) + ball(720, 100, 1.05) + text(440, 130, 84, '+'),
    'GRAB PAPER', '3 balls a pile, 5 max.|Budget cuts.'],
  ['3-throw', 'MANDATORY', ground + printer(605, 548, 1.02) +
    person([205, 165], [[205, 260], [190, 365]], [[180, 375], [120, 450], [95, 525]], [[200, 375], [255, 445], [275, 525]], [[215, 248], [290, 215], [315, 135]], [[190, 250], [125, 300], [90, 240]]) +
    ball(335, 75, 0.95) + arrow('M385 65 Q440 45 480 120', 'a3'),
    'JAM THE PRINTER', 'Left click to throw.|Fill the Jam Meter.'],
  ['4-panels', 'MANDATORY', [235, 565].map((x) =>
    `<polygon points="${x - 135},560 ${x - 95},500 ${x + 95},500 ${x + 135},560" fill="${Y}" stroke="${K}" stroke-width="14" stroke-linejoin="round"/>` +
    [[-160, 480, -205, 440], [-178, 525, -225, 515], [160, 480, 205, 440], [178, 525, 225, 515]].filter(([a]) => (x < 400 ? a < 0 : a > 0)).map(([a, b, c, d]) => path_([[x + a, b], [x + c, d]], 16)).join('') +
    person([x, 90], [[x, 185], [x, 305]], [[x - 18, 315], [x - 32, 518]], [[x + 18, 315], [x + 32, 518]], [[x - 18, 180], [x - 85, 115], [x - 105, 30]], [[x + 18, 180], [x + 85, 115], [x + 105, 30]])).join('') +
    `<path d="M420 190 L355 330 H398 L375 450 L452 290 H408 L440 190Z" fill="${K}"/>`,
    'STAND ON LIT PANELS', 'One each, all at once.|Teamwork!'],
  ['5-paper-spray', 'CAUTION', ground + printer(145, 548, 0.62) +
    speed(172, 95) + speed(234, 270) + speed(262, 440, 3, 40) + sheet(320, 120, 0.95, -14) + sheet(385, 295, 0.95, 12) + sheet(385, 465, 0.95, -8) +
    person([545, 110], [[545, 205], [545, 320]], [[545, 330], [535, 430], [540, 525]], [[550, 330], [580, 425], [570, 525]], [[545, 195], [520, 270], [535, 350]], [[550, 195], [578, 270], [562, 350]]) +
    sheet(680, 165, 0.95, 10) + sheet(690, 395, 0.95, -12),
    'PAPER SPRAY', "Furniture won't help.|Use the gaps."],
  ['6-staple-burst', 'CAUTION', cross(110, 535, 0.85) + cross(322, 535, 0.95) + cross(650, 535, 0.95) +
    person([400, 125], [[400, 220], [400, 330]], [[385, 340], [345, 430], [322, 515]], [[415, 340], [480, 415], [460, 500]], [[385, 215], [305, 175], [275, 85]], [[415, 215], [495, 175], [525, 85]]) +
    staple(322, 495, 0.8, 0) + staple(110, 375, 1.05, 0) + staple(650, 225, 1.05, 0) + [110, 650].map((x, i) => [-34, 34].map((d) => `<rect x="${x + d - 5}" y="${(i ? 225 : 375) - 175}" width="10" height="${110}" rx="5" fill="${K}"/>`).join('')).join(''),
    'STAPLE BURST', 'Get off the marks,|or get pinned.'],
  ['7-toner-blast', 'DANGER', ground + printer(165, 548, 0.98) +
    [0, 1, 2].map((i) => `<path d="M${325 + i * 62} ${215 - i * 32} Q${395 + i * 80} ${350} ${325 + i * 62} ${500 + i * 16}" fill="none" stroke="${K}" stroke-width="${30 - i * 7}" stroke-linecap="round"/>`).join('') +
    at(595, 205, 0.88, 52, person([0, -120], [[0, -30], [0, 70]], [[-15, 80], [-75, 150], [-60, 235]], [[15, 80], [60, 165], [135, 190]], [[-15, -35], [-85, -60], [-120, -135]], [[15, -35], [85, -75], [105, -150]])) +
    speed(590, 440, 3, 110, 30),
    'TONER BLAST', 'Crowd the printer and|you leave by air.'],
  ['8-fire-walls', 'DANGER', ground + flame(205, 530, 2.1) + flame(105, 535, 1.25) + flame(300, 535, 1.2) +
    speed(330, 180, 3, 80, 34) +
    person([575, 110], [[560, 205], [520, 310]], [[515, 320], [600, 385], [585, 500], [625, 510]], [[505, 320], [480, 420], [400, 440]], [[565, 200], [640, 260], [705, 205]], [[545, 205], [465, 225], [430, 300]]),
    'FIRE WALLS', 'Two touches: out.|HR has been told.'],
  ['9-burning-bins', 'HOT TIP', ground + printer(660, 548, 0.72) +
    person([150, 215], [[150, 305], [140, 385]], [[132, 395], [95, 460], [75, 525]], [[148, 395], [195, 455], [205, 525]], [[160, 295], [225, 265], [245, 190]], [[140, 298], [85, 340], [60, 285]]) +
    `<path d="M338 420 H462 L444 548 H356Z" fill="${K}"/><rect x="326" y="405" width="148" height="24" rx="8" fill="${K}"/>` + [372, 400, 428].map((x) => `<rect x="${x - 5}" y="445" width="10" height="84" fill="${Y}"/>`).join('') + flame(400, 398, 1.05) +
    ball(270, 135, 0.8) + arrow('M312 115 Q400 60 475 125', 'a9a') + at(555, 180, 1, 0, flame(-10, 6, 0.85) + ball(0, 0, 0.62)),
    'BURNING BINS', 'Throw over the fire:|1.5 times the jam.']
]

const triangle = (x, y, s) => at(x, y, s, 0, `<path d="M0-50 L58 50 H-58Z" fill="${Y}" stroke="${Y}" stroke-width="16" stroke-linejoin="round"/><rect x="-8" y="-24" width="16" height="42" rx="6" fill="${K}"/><circle cy="34" r="9" fill="${K}"/>`)
const fit = (s, max, size, ratio) => Math.min(size, max / (s.length * ratio))
const sign = ([, header, art, big, small]) => {
  const size = fit(header, 400, 84, 0.8)
  const lines = small.split('|')
  const smallSize = Math.min(...lines.map((l) => fit(l, 660, 60, 0.55)))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" rx="46" fill="${K}"/><rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="36" fill="${Y}"/><rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="26" fill="${K}"/>
  <rect x="38" y="152" width="${W - 76}" height="${H - 190}" rx="14" fill="${Y}"/>
  ${triangle(125, 89, 0.8)}${triangle(675, 89, 0.8)}${text(400, 89 + size * 0.36, size, header, Y)}
  <g transform="translate(72 170) scale(.82)">${art}</g>
  <rect x="38" y="664" width="${W - 76}" height="12" fill="${K}"/>
  ${text(400, 766, fit(big, 650, 80, 0.79), big)}
  ${lines.map((l, k) => `<text x="400" y="${846 + k * 72}" font-size="${smallSize}" font-family="Arial, sans-serif" font-weight="700" text-anchor="middle" fill="${K}">${l}</text>`).join('')}
  ${[[68, 182], [732, 182], [68, 932], [732, 932]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${K}"/>`).join('')}</svg>`
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'signs-'))
mkdirSync(OUT, { recursive: true })
function shot(name, w, h, body, dir = OUT) {
  const html = path.join(tmp, `${name}.html`)
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>*{margin:0}svg{display:block}body{width:${w}px;height:${h}px;overflow:hidden}</style>${body}`)
  execFileSync(EDGE, ['--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--user-data-dir=${path.join(tmp, 'profile')}`, `--window-size=${w + 200},${h + 200}`, `--screenshot=${path.join(dir, `${name}.png`)}`, pathToFileURL(html).href], { stdio: 'ignore' })
  // Edge's page is a little smaller than its window, so it is given room and the picture cut out.
  const file = path.join(dir, `${name}.png`)
  const full = pngjs.PNG.sync.read(readFileSync(file))
  const cut = new pngjs.PNG({ width: w, height: h })
  pngjs.PNG.bitblt(full, cut, 0, 0, w, h, 0, 0)
  writeFileSync(file, pngjs.PNG.sync.write(cut))
  console.log('wrote', name)
}
for (const s of SIGNS) shot(s[0], W, H, sign(s))

// Poster: all nine under a striped banner.
const PW = 1640
const PH = 2290
const stripes = (y) => `<div style="position:absolute;left:0;top:${y}px;width:100%;height:46px;background:repeating-linear-gradient(-45deg,${K} 0 40px,${Y} 40px 80px)"></div>`
shot('poster', PW, PH, `<div style="position:relative;width:${PW}px;height:${PH}px;background:#f4f1e6;font-family:'Arial Black',Arial;color:${K};text-align:center">${stripes(0)}
  <div style="position:absolute;top:66px;width:100%;font-size:104px;line-height:1.15">WORKPLACE SAFETY</div>
  <div style="position:absolute;top:196px;width:100%;font:700 37px Arial">The printer has gone rogue. Jam it within 5 minutes, or it prints <i>that</i> email.</div>
  ${SIGNS.map((s, i) => `<div style="position:absolute;left:${40 + (i % 3) * 530}px;top:${270 + Math.floor(i / 3) * 648}px;width:500px;height:625px">${sign(s).replace(`width="${W}" height="${H}"`, 'width="500" height="625"')}</div>`).join('')}
  ${stripes(PH - 46)}</div>`)
// The signs standing in the lounge (src/systems/loungeSigns.ts): one 3 x 3 sheet, on the frame's grey because the
// signs' corners are round.
shot('safety-signs', 2046, 2046, `<div style="position:relative;width:2046px;height:2046px;background:#6b7075">${SIGNS.map((s, i) => `<div style="position:absolute;left:${(i % 3) * 682}px;top:${Math.floor(i / 3) * 682}px">${sign(s).replace(`width="${W}" height="${H}"`, 'width="682" height="682" preserveAspectRatio="none"')}</div>`).join('')}</div>`, GAME)
try { rmSync(tmp, { recursive: true, force: true }) } catch { /* Edge may still hold its profile */ }
