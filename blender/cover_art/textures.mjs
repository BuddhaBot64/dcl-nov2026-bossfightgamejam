// Makes the textures the cover renders need (crisp angry face, email pages, the printed memo) with headless Edge.
//   COVER_TMP=<folder> node blender/cover_art/textures.mjs
import { writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { pathToFileURL } from 'url'
import path from 'path'
const TMP = process.env.COVER_TMP
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
export function shot(name, w, h, body, transparent = false) {
  const html = path.join(TMP, name + '.html')
  writeFileSync(html, `<!doctype html><meta charset=utf-8><style>*{margin:0;box-sizing:border-box}body{width:${w}px;height:${h}px;overflow:hidden;position:relative}</style>${body}`)
  execFileSync(EDGE, ['--headless=new', '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1',
    ...(transparent ? ['--default-background-color=00000000'] : []),
    `--window-size=${w},${h}`, `--screenshot=${path.join(TMP, name + '.png')}`, '--virtual-time-budget=3000', pathToFileURL(html).href], { stdio: 'ignore' })
}

if (process.argv[1].endsWith('textures.mjs')) {
  // Same shapes as tools/gen-printer-faces.js, as vectors.
  let zig = ''
  for (let x = 60; x <= 196.01; x += 17) zig += `${x},${(86 + 24 * Math.abs((((x - 60) / 17) % 2) - 1)).toFixed(2)} `
  const up = zig.trim().split(' ').map((p) => p.split(',').map(Number))
  const mouth = [...up.map(([x, y]) => `${x},${y - 7}`), ...up.reverse().map(([x, y]) => `${x},${y + 7}`)].join(' ')
  shot('face', 2048, 1024, `<svg viewBox="0 0 256 128" width=2048 height=1024 style="display:block;background:#300404">
   <g fill="#96140e"><rect x=4 y=4 width=248 height=2 /><rect x=4 y=122 width=248 height=2 /></g>
   <g fill="#ff301c"><polygon points="36,4.5 114,30.5 114,45.5 36,19.5"/><polygon points="142,30.5 220,4.5 220,19.5 142,45.5"/>
   <polygon points="52,30.3 96,45 96,56 52,56"/><polygon points="160,45 204,30.3 204,56 160,56"/><polygon points="${mouth}"/></g>
   <g stroke="#000" stroke-opacity=".16" stroke-width=".5">${Array.from({ length: 64 }, (_, i) => `<path d="M0 ${i * 2}H256"/>`).join('')}</g></svg>`)

  const email = (subj, lines) => `<div style="background:#fbfaf6;width:100%;height:100%;padding:60px;font:700 34px Arial;color:#222">
   <div style="border:14px solid #e0231b;position:absolute;inset:0"></div>
   <div style="font:900 64px Arial;border-bottom:6px solid #222;padding-bottom:14px;margin-bottom:22px">EMAIL</div>
   <div style="color:#555">To: Everyone<br>Re: <span style="color:#c00">${subj}</span></div><br>
   ${lines.map((l) => (l ? `<div style="font-size:42px;margin:14px 0">${l}</div>` : '')).join('')}
   ${[96, 90, 98, 70, 94, 88, 60].map((w) => `<div style="height:16px;margin:20px 0;background:#b9b9b9;width:${w}%"></div>`).join('')}</div>`
  shot('page0', 700, 990, email('my boss', ['Do NOT print this.']))
  shot('page1', 700, 990, email('the boss\'s tie', ['Who let him wear that?']))
  shot('page2', 700, 990, email('my boss (again)', ['Delete after reading!']))

  // The memo. PANIC's i is a plain bar, so its place is known: the paper ball in scenes.py D sits above it.
  const W = 1800, H = 2100
  const t = (s, x, y, w, size, c) => `<text x=${x} y=${y} font-size=${size} textLength=${w} lengthAdjust=spacingAndGlyphs fill="${c}">${s}</text>`
  shot('memo', W, H, `<div style="width:${W}px;height:${H}px;background:#fdfcf8;position:relative">
   <svg style="display:block" width=${W} height=${H} font-family="Arial Black" font-weight=900>
    <rect x=110 y=520 width=1580 height=12 fill="#222" /><text x=900 y=495 font-family=Arial font-weight=700 font-size=62 text-anchor=middle textLength=1400 fill="#777">MOST INCRIMINATING EMAIL</text>
    ${t('PAPER', 90, 980, 1620, 560, '#16161c')}${t('JAM', 90, 1430, 1620, 560, '#16161c')}
    ${t('PAN', 90, 1900, 985, 560, '#e0231b')}<rect x=1140 y=1640 width=135 height=260 fill="#e0231b" />${t('C', 1310, 1900, 400, 560, '#e0231b')}</svg></div>`)
}
