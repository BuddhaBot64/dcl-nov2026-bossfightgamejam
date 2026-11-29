// Puts titles and effects over the renders -> docs/cover-options/*.png.  COVER_TMP=<folder> node compose.mjs [A B ...]
import { copyFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { shot } from './textures.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(HERE, '../../docs/cover-options')
// Each drop-shadow adds to the last, so four directions give a round outline.
const line = (px, c) => [[px, 0], [-px, 0], [0, px], [0, -px]].map(([x, y]) => `drop-shadow(${x * 0.7}px ${y * 0.7}px 0 ${c})`).join(' ')
const bg = (f, bloom = 0.55) => `<img src=${f} style="position:absolute;inset:0;width:1920px;height:1080px">
 <img src=${f} style="position:absolute;inset:0;width:1920px;height:1080px;mix-blend-mode:screen;opacity:${bloom};filter:saturate(1.8) contrast(2.6) brightness(.62) blur(22px)">`
const vig = (c, s = 0.75, at = '50% 48%') => `<div style="position:absolute;inset:0;background:radial-gradient(ellipse 78% 82% at ${at},transparent 52%,${c});opacity:${s}"></div>`
const img = (f, x, y, w, css = '') => `<img src=${f} style="position:absolute;left:${x}px;top:${y}px;width:${w}px;${css}">`
const COVERS = {
  A: ['1-rampage', () => bg('bgA.png', 0.3) + vig('#12030c') + `<div style="position:absolute;inset:0;background:linear-gradient(100deg,rgba(18,3,20,.7) 15%,transparent 52%)"></div>` +
    img('titleA.png', 30, 110, 980, `filter:${line(7, '#1a0208')} drop-shadow(0 16px 22px rgba(0,0,0,.75))`)],
  B: ['2-overhead-chaos', () => bg('bgB.png', 0.35) + vig('#08101c', 0.85) + `<div style="position:absolute;left:0;right:0;bottom:0;height:420px;background:linear-gradient(transparent,rgba(5,8,18,.85))"></div>` +
    img('titleB.png', 60, 645, 1800, 'filter:drop-shadow(0 16px 12px rgba(0,0,0,.75))')],
  C: ['3-comic-poster', () => `<div style="position:absolute;inset:0;background:repeating-conic-gradient(from 3deg at 66% 46%,#ffc81e 0 7.5deg,#ff9d0a 7.5deg 15deg)"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(circle at 66% 46%,#fff3b0 0,rgba(255,240,150,0) 46%)"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(#d8320f 34%,transparent 36%) 0 0/26px 26px;-webkit-mask:radial-gradient(ellipse 75% 85% at 62% 46%,transparent 55%,#000 115%)"></div>` +
    [['cut_pg0', 1010, 40, 300, -20], ['cut_pg1', 1600, 60, 290, 25], ['cut_pg2', 1640, 560, 330, 10], ['cut_pg1', 900, 700, 260, -60], ['cut_pg0', 1480, 800, 240, 60], ['cut_pg2', 820, 20, 220, 120], ['cut_pg0', 1700, 330, 190, 100]]
      .map(([f, x, y, w, r]) => img(f + '.png', x, y, w, `transform:rotate(${r}deg);filter:brightness(1.15) ${line(5, '#05050c')}`)).join('') +
    img('bgC.png', 400, 0, 1920, `filter:${line(7, '#05050c')} drop-shadow(26px 20px 0 rgba(120,10,0,.55))`) +
    [[890, 560, 120], [1690, 250, 130], [1010, 900, 100], [60, 925, 110]].map(([x, y, w]) => img('cut_ball.png', x, y, w, `transform:rotate(${x}deg);filter:brightness(1.22) ${line(5, '#05050c')}`)).join('') +
    img('titleC.png', 20, 95, 1040, `filter:${line(9, '#05050c')} drop-shadow(14px 14px 0 #c4160a) ${line(4, '#05050c')}`) +
    `<div style="position:absolute;inset:0;border:18px solid #05050c"></div>`],
  D: ['4-the-printout', () => bg('bgD.png', 0.22) + vig('#03040e', 0.8)],
  E: ['5-coworkers-vs-boss', () => bg('bgE.png', 0.22) + vig('#140004', 0.85, '50% 42%') + `<div style="position:absolute;left:0;right:0;bottom:0;height:400px;background:linear-gradient(transparent,rgba(16,0,4,.95) 75%)"></div>` +
    img('titleE.png', 60, 690, 1800, `filter:${line(7, '#120003')} drop-shadow(0 0 26px rgba(255,90,10,.55))`)]
}
const want = process.argv.slice(2)
for (const [k, [name, body]] of Object.entries(COVERS)) {
  if (want.length && !want.includes(k)) continue
  shot('cover' + k, 1920, 1080, body())
  copyFileSync(path.join(process.env.COVER_TMP, `cover${k}.png`), path.join(OUT, `cover-${name}.png`))
}
