// Composes the HUD mock-ups from the rendered parts -> docs/ui-mockup/*.png (headless Edge).
//   COVER_TMP=<scratch folder with ui_*.png and ArchivoBlack-Regular.ttf> node blender/ui_mockup/mockup.mjs
import { copyFileSync, writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { fileURLToPath, pathToFileURL } from 'url'
import path from 'path'

const TMP = process.env.COVER_TMP
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = path.join(ROOT, 'docs/ui-mockup')
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BG = pathToFileURL(path.join(ROOT, 'docs/images/thumbnail.jpg')).href

const CSS = `@font-face{font-family:AB;src:url(ArchivoBlack-Regular.ttf)}
*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;overflow:hidden;position:relative;font-family:AB;color:#222}
.a{position:absolute}.c{text-align:center}.t{position:absolute;white-space:nowrap;line-height:1}
.o{filter:drop-shadow(2px 0 0 #1d1a26)drop-shadow(-2px 0 0 #1d1a26)drop-shadow(0 2px 0 #1d1a26)drop-shadow(0 -2px 0 #1d1a26)drop-shadow(0 6px 0 #0008)}
.sh{text-shadow:0 2px 0 #1d1a26,2px 0 0 #1d1a26,-2px 0 0 #1d1a26,0 -2px 0 #1d1a26,0 4px 0 #1d1a26}`

const img = (n, x, y, w, extra = '') => `<img src="ui_${n}.png" class="a" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`
const txt = (s, x, y, w, size, color = '#222', extra = '') => `<div class="t c" style="left:${x}px;top:${y}px;width:${w}px;font-size:${size}px;color:${color};${extra}">${s}</div>`
const group = (x, y, w, h, body, scale = 1, origin = '0 0', cls = 'o') => `<div class="a ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:scale(${scale});transform-origin:${origin}">${body}</div>`

/** Bar fill of crumpled paper with a ragged leading edge. */
function bar(name, x, y, w, h, pct) {
  if (pct <= 0) return ''
  const f = (w * pct) / 100
  const e = pct >= 100 ? 0 : 7
  const p = [`0 0`, `${f - e}px 0`, `${f}px ${h * 0.2}px`, `${f - e}px ${h * 0.42}px`, `${f - 1}px ${h * 0.65}px`, `${f - e * 1.2}px ${h * 0.84}px`, `${f - 2}px ${h}px`, `0 ${h}px`].join(',')
  return `<div class="a" style="left:${x}px;top:${y}px;width:${f}px;height:${h}px;clip-path:polygon(${p});background:url(ui_fill_${name}.png) 0 0/${w}px ${h}px"></div>`
}
const well = (x, y, w, h) => `<div class="a" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:#1b1922;box-shadow:inset 0 4px 0 #0009"></div>`

function jam([a, b, c], face, name = 'POSP, DESTROYER OF WORKPLACES') {
  const seg = (i, v) => well(52 + i * 208, 41, 202, 36) + bar(i + 1, 52 + i * 208, 41, 202, 36, v)
  return group(560, 6, 850, 130, `<div class="a" style="left:100px;top:0">${img('jambar', 0, 0, 760)}${seg(0, a)}${seg(1, b)}${seg(2, c)}</div>`) +
    group(510, 4, 190, 124, img(`head_${face}`, 0, 0, 190)) +
    `<div class="t c sh" style="left:660px;top:136px;width:760px;font-size:21px;color:#ffd77a;letter-spacing:1px">${name}</div>`
}

const timer = (time, red) => group(1556, 14, 340, 180, img(`slip_${red ? 'red' : 'pink'}`, 0, 0, 340) +
  txt('INVOLUNTARY REDUNDANCY', 70, 41, 236, 14, red ? '#fff' : '#8d1f35') +
  txt(time, 24, 66, 292, 78, red ? '#fff' : '#222'))

function status(hp, ammo, note = '') {
  const balls = [0, 1, 2, 3, 4].map((i) => (i < ammo ? img('ball', 31 + i * 66, -3 - (i % 2) * 3, 68, `transform:rotate(${i * 73}deg)`) : `<div class="a" style="left:${43 + i * 66}px;top:8px;width:44px;height:44px;border:3px dashed #8b8998;border-radius:50%"></div>`)).join('')
  const low = hp <= 30
  return group(1490, 750, 400, 110, img('tray', 0, 0, 400) + balls + (ammo ? '' : `<div class="t c sh" style="left:0;top:15px;width:400px;font-size:34px;color:#ff5b4e">NO PAPER</div>`)) +
    group(1480, 868, 420, 190, img('badge', 0, 0, 420) +
      `<div class="a" style="left:31px;top:55px;width:107px;height:107px;overflow:hidden">${img('portrait', 0, 0, 107, low ? 'filter:sepia(1) hue-rotate(-50deg) saturate(3)' : '')}</div>` +
      txt(note || 'STAFF', 157, 53, 242, 19, '#fff', 'letter-spacing:2px') +
      well(163, 91, 230, 28) + bar(low ? 'low' : 'hp', 163, 91, 230, 28, hp) +
      `<div class="t" style="left:160px;top:130px;font-size:17px;color:#777;letter-spacing:1px">HEALTH</div><div class="t" style="right:24px;top:126px;font-size:24px;color:${low ? '#d42a20' : '#222'}">${hp} / 100</div>`)
}

/** Page feeding out of the printer slot. x = left edge of the 1040 px page. */
const page = (x, y, head, body, extra = '', scale = 1) => group(x, y, 1040, 300, img('sheet', 0, 0, 1040) +
  txt(head, 90, 98, 860, 15, '#6f6a60', 'letter-spacing:6px') + `<div class="a" style="left:120px;top:118px;width:800px;height:3px;background:#222"></div>` + body + extra, scale)

const big = (s, dy, size, color = '#222') => txt(s, 40, dy + 22, 960, size, color)

const panels = (done, n) => Array.from({ length: n }, (_, i) => group(520 - (n * 196) / 2 + i * 196, 170, 190, 90, img(`panel_${i < done ? 'on' : 'off'}`, 0, 0, 190) + txt(i < done ? 'OCCUPIED' : `PANEL ${i + 1}`, 21, 37, 148, 20, i < done ? '#06300a' : '#39ff14'), 1, '0 0', '')).join('')

const sticky = (x, y, small, n, scale = 1) => group(x, y, 240, 240, img('sticky', 0, 0, 240) + txt(small, 25, 44, 190, 17, '#7a5a00', 'letter-spacing:1px') + txt(n, 25, 78, 190, 104), scale)

function shot(name, body, bg = `url(${BG}) center/cover`) {
  const html = path.join(TMP, name + '.html')
  writeFileSync(html, `<!doctype html><meta charset=utf-8><style>${CSS}body{background:${bg}}</style>${body}`)
  const png = path.join(TMP, name + '.png')
  execFileSync(EDGE, ['--headless=new', '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1920,1080', `--screenshot=${png}`, '--virtual-time-budget=4000', pathToFileURL(html).href], { stdio: 'ignore' })
  copyFileSync(png, path.join(OUT, name + '.png'))
}

shot('1-battle', jam([100, 58, 0], 'annoyed') + timer('3:42') + status(72, 3))
shot('2-panic', jam([100, 100, 84], 'angry') + timer('0:24', true) + status(24, 0))
shot('3-activation', jam([100, 0, 0], 'neutral') + timer('3:58') + status(100, 5) +
  page(440 + 520 * 0.16, 152, 'INTERNAL MEMO', big('ONE PLAYER PER GLOWING PANEL', 108, 43) + txt('12s', 750, 188, 160, 48, '#e0332b'), panels(1, 2), 0.84))

const cap = (s, x, y) => `<div class="t" style="left:${x}px;top:${y}px;font:700 22px Arial;color:#aeb0c8">${s}</div>`
const S = 0.8
const P = (x, y, ...a) => page(x, y, ...a, '', S)
shot('4-messages',
  cap('Countdown', 70, 24) + P(60, 46, 'NEW PRINT JOB', big('GET READY', 110, 46) + big('3', 158, 58, '#e0332b')) +
  cap('Stage change', 1000, 24) + P(990, 46, 'ALL PANELS ACTIVATED', big('STAGE 2', 118, 84, '#e0332b')) +
  cap('Activation failed', 70, 296) + P(60, 318, 'INTERNAL MEMO', big('ACTIVATION FAILED', 108, 50, '#e0332b') + big('JAM REVERTED', 163, 38)) +
  cap('Knocked out', 1000, 296) + P(990, 318, 'SICK LEAVE', big('KNOCKED OUT', 108, 54, '#e0332b') + big('BACK IN 4', 166, 38)) +
  cap('Victory', 70, 568) + P(60, 590, 'PRINT JOB CANCELLED', big('PAPER JAM: SYSTEM FAILURE', 108, 44) + big('YOU WIN!', 160, 56, '#e0332b')) +
  cap('Defeat', 1000, 568) + P(990, 590, 'MOST INCRIMINATING EMAIL', big('INVOLUNTARY REDUNDANCY', 108, 48) + big('COMPLETE', 164, 48, '#e0332b')) +
  cap('Join countdown (lounge)', 70, 836) + sticky(60, 852, 'STARTS IN', '7', 0.92) +
  cap('Font', 420, 836) +
  `<div class="t" style="left:420px;top:880px;font:900 54px/1 'Arial Black';color:#fff">PAPER JAM 0:24</div><div class="t" style="left:420px;top:952px;font:700 20px Arial;color:#aeb0c8">Arial Black - on the cover, licence does not allow shipping it</div>` +
  `<div class="t" style="left:1080px;top:880px;font-size:54px;color:#fff">PAPER JAM 0:24</div><div class="t" style="left:1080px;top:952px;font:700 20px Arial;color:#aeb0c8">Archivo Black - free (SIL OFL), used in these mock-ups</div>`,
  '#25233a')
