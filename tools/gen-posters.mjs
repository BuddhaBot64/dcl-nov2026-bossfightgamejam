// Draws the tongue-in-cheek office posters -> docs/images/posters/*.png, plus numbered contact sheets
// and the sheet of those on the arena's wall -> blender/textures/posters.png.
//   node tools/gen-posters.mjs [file-prefix ...]   (needs Microsoft Edge; EDGE=path to use another Chromium)
import { execFileSync } from 'child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/images/posters')
const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const W = 900 // 3:4, so a 4 x 3 sheet of twelve is square
const H = 1200
const [RED, CREAM, INK, GOLD] = ['#c4261d', '#f3e6c8', '#1a1512', '#e9b23a']

// --- helpers ---
let seed = 7
const rnd = (a = 0, b = 1) => ((seed = (seed * 16807) % 2147483647), a + ((seed - 1) / 2147483646) * (b - a))
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const at = (x, y, s, r, body) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`
const rect = (x, y, w, h, fill, rx = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${more}/>`
const circ = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`
const poly = (pts, fill, more = '') => `<polygon points="${pts}" fill="${fill}" ${more}/>`
const d = (p, fill, more = '') => `<path d="${p}" fill="${fill}" ${more}/>`
const line = (pts, c, w) => `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
let grads = 0
/** Vertical gradient filling a box. */
const sky = (x, y, w, h, ...stops) => {
  const id = `g${grads++}`
  return `<linearGradient id="${id}" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>${rect(x, y, w, h, `url(#${id})`)}`
}
const glow = (x, y, r, c, o = 0.9) => {
  const id = `g${grads++}`
  return `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>${circ(x, y, r, `url(#${id})`)}`
}
const FONTS = {
  serif: 'font-family="Georgia, serif" font-weight="400"',
  serifI: 'font-family="Georgia, serif" font-style="italic"',
  impact: 'font-family="Impact, sans-serif"',
  black: 'font-family="Arial Black, sans-serif" font-weight="900"',
  sans: 'font-family="Bahnschrift, Arial, sans-serif" font-weight="600"',
  rock: 'font-family="Rockwell, Georgia, serif" font-weight="700"'
}
/** Centred line, shrunk in the page to at most `max` wide. */
const text = (x, y, size, s, fill, font, max = 800, sp = 0) => `<text class="fit" data-max="${max}" x="${x + sp / 2}" y="${y}" font-size="${size}" letter-spacing="${sp}" ${FONTS[font]} text-anchor="middle" fill="${fill}">${s}</text>`
/** Wedges from a point: the propaganda sunburst. */
const rays = (cx, cy, n, c, r = 1600, off = 0) => range(n, (i) => {
  const a = ((i + off) / n) * Math.PI * 2
  const b = a + Math.PI / n
  return poly(`${cx},${cy} ${cx + r * Math.cos(a)},${cy + r * Math.sin(a)} ${cx + r * Math.cos(b)},${cy + r * Math.sin(b)}`, c)
})
/** Pictogram person: head, torso and limbs. */
const person = (c, head, torso, ...limbs) => circ(...head, 46, c) + line(torso, c, 70) + limbs.map((l) => line(l, c, 36)).join('')
/** Standing person, feet at 0,0, about 460 tall. */
const stand = (c, armL = [[-30, -320], [-62, -240], [-58, -160]], armR = [[30, -320], [62, -240], [58, -160]]) =>
  person(c, [0, -415], [[0, -318], [0, -200]], [[-17, -195], [-30, -18]], [[17, -195], [30, -18]], armL, armR)
const walk = (c, armL, armR) => person(c, [10, -415], [[4, -318], [0, -200]], [[-8, -195], [-40, -110], [-95, -35]], [[10, -195], [55, -110], [50, -18]], armL, armR)
const sheet = (x, y, s, r, fill = '#fff', ink = '#9aa') => at(x, y, s, r, rect(-45, -60, 90, 120, fill, 0, `stroke="${ink}" stroke-width="4"`) + [-36, -16, 4, 24].map((v, i) => rect(-30, v, i === 3 ? 36 : 60, 8, ink)).join(''))
const star = (x, y, r, fill, more = '') => poly(Array.from({ length: 10 }, (_, i) => { const q = i % 2 ? r * 0.42 : r, a = -Math.PI / 2 + (i * Math.PI) / 5; return `${(x + q * Math.cos(a)).toFixed(1)},${(y + q * Math.sin(a)).toFixed(1)}` }).join(' '), fill, more)
const FACE = {
  calm: rect(-58, -366, 46, 9, '#dffcff') + rect(12, -366, 46, 9, '#dffcff') + rect(-50, -354, 30, 34, '#dffcff') + rect(20, -354, 30, 34, '#dffcff') + rect(-32, -296, 64, 9, '#dffcff'),
  smile: rect(-50, -362, 30, 38, '#dffcff') + rect(20, -362, 30, 38, '#dffcff') + `<path d="M-42-310 Q0-272 42-310" fill="none" stroke="#dffcff" stroke-width="10" stroke-linecap="round"/>`,
  angry: poly('-64,-368 -18,-344 -26,-318 -58,-326', '#dffcff') + poly('64,-368 18,-344 26,-318 58,-326', '#dffcff') + `<path d="M-44-288 L-22-302 L0-288 L22-302 L44-288" fill="none" stroke="#dffcff" stroke-width="9"/>`
}
/** The game's printer, feet at 0,0, 410 tall. */
const printer = (x, y, s, face = 'calm', body = '#e8d9c0', dark = '#4a3436') => at(x, y, s, 0,
  rect(-128, -18, 256, 20, dark) + rect(-112, -232, 224, 216, body, 10) + rect(60, -232, 52, 216, '#000', 10, 'opacity=".12"') +
  rect(-82, -216, 164, 42, dark, 4) + ['#6b7fc0', GOLD, '#f6e6e0', '#6b7fc0'].map((c, i) => rect(-62 + i * 36, -203, 20, 16, c, 3)).join('') +
  rect(-118, -160, 236, 9, '#6d73a0') + [-142, -98, -54].map((v) => rect(-92, v, 184, 36, '#fff', 4, 'opacity=".28"') + rect(-36, v + 13, 72, 10, '#6d73a0', 3)).join('') +
  rect(-14, -270, 28, 42, dark) + rect(-112, -402, 224, 144, dark, 10) + rect(-96, -388, 192, 114, '#0e5566', 4) + FACE[face])

// --- poster styles ---
/** Framed-photo motivational poster; the picture is 780 x 780. */
const motivate = (title, lines, pic) => rect(0, 0, W, H, '#0b0b0c') +
  `<clipPath id="pic"><rect width="780" height="780"/></clipPath><g transform="translate(60 60)"><g clip-path="url(#pic)">${pic}</g><rect x="-10" y="-10" width="800" height="800" fill="none" stroke="#d8d4c8" stroke-width="3"/></g>` +
  text(450, 985, 104, title, '#f2efe6', 'serif', 760, 12) + lines.map((l, i) => text(450, (lines.length > 1 ? 1065 : 1085) + i * 64, 50, l, '#d8d4c8', 'serifI', 790)).join('')
/** Bold propaganda poster: art above, block lettering on a band. */
const decree = (bg, art, band, top, big, small, c = CREAM, accent = GOLD) => rect(0, 0, W, H, bg) + art +
  rect(0, 850, W, 350, band) + rect(0, 850, W, 12, accent) +
  (top ? text(450, 975, 92, top, c, 'impact', 800, 2) + text(450, 1085, 108, big, accent, 'impact', 800, 2) : text(450, 1060, 160, big, accent, 'impact', 800, 2)) +
  text(450, 1160, 52, small, c, 'sans', 800) + `<rect x="16" y="16" width="868" height="1168" fill="none" stroke="${c}" stroke-width="8"/>`
/** Flat, friendly HR poster. */
const hr = (bg, ink, accent, title, lines, art) => rect(0, 0, W, H, bg) + rect(0, 0, W, 26, accent) + art +
  title.map((l, i) => text(450, 130 + i * 108, 104, l, ink, 'black', 800)).join('') +
  rect(0, 1010, W, 190, ink) + lines.map((l, i) => text(450, (lines.length > 1 ? 1088 : 1124) + i * 68, 54, l, '#fff', 'sans', 800)).join('')

const gear = (x, y, r, n, c, rot = 0) => at(x, y, 1, rot, range(n, (i) => `<g transform="rotate(${(360 / n) * i})">${poly(`-26,${-r + 6} -17,${-r - 38} 17,${-r - 38} 26,${-r + 6}`, c)}</g>`) + circ(0, 0, r, c) + circ(0, 0, r * 0.72, '#000', 'opacity=".16"'))

// --- the posters: [file, group, art] ---
const POSTERS = [
  ['01-teamwork', () => motivate('TEAMWORK', ['So the blame can be', 'shared equally.'],
    sky(0, 0, 780, 780, '#2b2c5e', '#a0456a', '#f08a4b', '#ffd27a') + glow(250, 430, 330, '#fff0b0') + circ(250, 430, 80, '#fff3c4') +
    poly('0,560 140,400 260,540 420,330 600,520 780,380 780,780 0,780', '#7a3a62', 'opacity=".75"') + poly('0,780 0,740 250,610 420,500 560,330 640,215 780,190 780,780', '#1d1530') +
    line([[690, 120], [560, 285], [412, 440], [240, 560], [150, 650]], '#f4d9a0', 4) +
    at(690, 206, 0.32, 0, stand('#0c0818', [[-25, -320], [-95, -360], [-120, -450]], [[25, -320], [95, -360], [120, -450]])) +
    at(548, 350, 0.32, 22, walk('#0c0818', [[-20, -320], [-70, -240], [-40, -180]], [[30, -320], [100, -290], [150, -350]])) +
    at(398, 518, 0.32, 18, walk('#0c0818', [[-20, -320], [-70, -240], [-40, -180]], [[30, -320], [100, -290], [150, -350]])) +
    at(140, 690, 0.32, 20, person('#0c0818', [40, -330], [[0, -260], [-70, -170]], [[-70, -165], [-150, -120], [-210, -60]], [[-70, -165], [-100, -60], [-190, -20]], [[10, -265], [90, -290], [150, -330]], [[-10, -240], [60, -200], [110, -230]])))],
  ['02-perseverance', () => motivate('PERSEVERANCE', ['The inbox refills overnight.'],
    sky(0, 0, 780, 780, '#0d1b33', '#24476b', '#6f9bb0') + range(50, () => circ(rnd(0, 780), rnd(0, 330), rnd(1, 3), '#fff', 'opacity=".8"')) + circ(640, 130, 58, '#f4f1dc') + circ(664, 116, 52, '#16294a') +
    range(210, (i) => { const t = Math.sqrt(i / 209); const y = 190 + t * 610; const half = 26 + t * 400; return sheet(400 + rnd(-half, half), y, rnd(0.62, 0.95), rnd(-75, 75), ['#fff', '#f2f4f0', '#dfe7ea'][i % 3], '#9fb0bb') }) +
    at(152, 552, 0.42, 14, person('#e0552f', [50, -400], [[25, -305], [-20, -200]], [[-20, -195], [40, -130], [10, -40]], [[-20, -195], [-70, -110], [-110, -20]], [[35, -305], [110, -330], [150, -400]], [[15, -290], [80, -240], [140, -270]])) + at(402, 175, 1, 0, line([[0, 30], [0, -95]], '#e8e2d0', 7) + poly('0,-95 96,-68 0,-40', RED)))],
  ['03-ambition', () => motivate('AMBITION', ['Reach for the stars.', 'Fill in Form 12 first.'],
    sky(0, 0, 780, 780, '#070a24', '#1c1f5c', '#5a3f86', '#c96f8e') + range(90, () => circ(rnd(0, 780), rnd(0, 560), rnd(1, 3.2), '#fff', 'opacity=".85"')) +
    glow(560, 130, 190, '#ffe9a0', 0.8) + star(560, 130, 62, '#ffe27a') + poly('0,780 0,700 200,660 420,690 780,640 780,780', '#120c2a') +
    range(5, (i) => at(380 + [0, 16, -14, 10, -6][i], 690 - i * 62, 1, 0, rect(-82, -62, 164, 58, ['#c1663c', '#4d7fa6', '#d8a13f', '#5f8f5a', '#a8485a'][i], 6) + rect(-28, -42, 56, 14, '#1b1230', 4))) +
    at(390, 382, 0.55, 0, person('#060412', [10, -415], [[4, -318], [-4, -200]], [[-14, -195], [-30, -18]], [[14, -195], [32, -18]], [[-28, -320], [-84, -270], [-96, -190]], [[28, -322], [98, -380], [148, -440]])))],
  ['04-leadership', () => motivate('LEADERSHIP', ['Somebody has to point.'],
    sky(0, 0, 780, 780, '#f7c873', '#f3a25f', '#d9674f', '#7c3350') + circ(520, 300, 130, '#fff0c0') + glow(520, 300, 330, '#fff2c8', 0.7) +
    poly('0,780 0,420 120,400 300,410 345,470 360,780', '#2a1426') + at(220, 412, 0.62, 0, stand('#170a18', [[-30, -320], [-88, -260], [-44, -205]], [[30, -320], [130, -330], [225, -350]])) +
    poly('300,780 340,712 780,690 780,780', '#1c0d1c') +
    at(590, 705, 0.4, 0, at(-230, 0, 1, 0, stand('#170a18', [[-30, -320], [-60, -400], [-50, -490]], [[30, -320], [60, -400], [50, -490]])) + stand('#170a18', [[-30, -320], [-60, -400], [-50, -490]], [[30, -320], [60, -400], [50, -490]]) + at(230, 0, 1, 0, stand('#170a18', [[-30, -320], [-60, -400], [-50, -490]], [[30, -320], [60, -400], [50, -490]]))) +
    printer(590, 507, 0.72, 'calm', '#3a1c30', '#170a18'))],
  ['05-balance', () => motivate('WORK-LIFE BALANCE', ['The small stone is yours.'],
    sky(0, 0, 780, 780, '#cfe3df', '#e8efe4', '#b7cfcb', '#7fa5a4') + circ(150, 190, 78, '#fff', 'opacity=".85"') + poly('0,470 180,390 330,450 520,370 780,460 780,600 0,600', '#9dbcbb', 'opacity=".8"') +
    rect(0, 560, 780, 220, '#8fb3b2') + range(9, (i) => `<ellipse cx="390" cy="700" rx="${250 + i * 46}" ry="${34 + i * 13}" fill="none" stroke="#fff" stroke-opacity="${0.42 - i * 0.04}" stroke-width="4"/>`) +
    `<ellipse cx="390" cy="640" rx="240" ry="92" fill="#39474b"/><ellipse cx="372" cy="614" rx="190" ry="46" fill="#fff" opacity=".08"/><ellipse cx="398" cy="462" rx="190" ry="92" fill="#55646a"/><ellipse cx="380" cy="432" rx="140" ry="44" fill="#fff" opacity=".1"/><ellipse cx="384" cy="304" rx="128" ry="72" fill="#6d7a7c"/><ellipse cx="372" cy="280" rx="90" ry="34" fill="#fff" opacity=".12"/><ellipse cx="396" cy="212" rx="34" ry="22" fill="#e2785a"/>` +
    text(390, 664, 62, 'WORK', '#dfe8e8', 'sans') + text(398, 482, 52, 'MORE WORK', '#eef3f2', 'sans', 320) + text(384, 320, 42, 'EMAIL', '#fff', 'sans') + line([[440, 206], [520, 176]], '#39474b', 4) + text(568, 168, 38, 'life', '#39474b', 'serifI'))],
  ['06-synergy', () => motivate('SYNERGY', ['Nobody can move until', 'everybody approves.'],
    sky(0, 0, 780, 780, '#17232e', '#31485a', '#6b8a98') + glow(390, 400, 420, '#9fd0e0', 0.4) +
    gear(252, 300, 138, 12, '#d8a13f', 0) + gear(560, 300, 138, 12, '#c8553d', 15) + gear(406, 560, 138, 12, '#4f9a94', 0) +
    text(252, 318, 44, 'LEGAL', '#fff', 'sans', 230) + text(560, 318, 44, 'FINANCE', '#fff', 'sans', 230) + text(406, 578, 44, 'PARKING', '#fff', 'sans', 230))],
  ['07-hang-in-there', () => motivate('HANG IN THERE', ['Your break is in six hours.'],
    sky(0, 0, 780, 780, '#8ec6dd', '#cbe7ea', '#f7ecd0') + `<path d="M-10 150 Q390 240 790 130" fill="none" stroke="#2a3138" stroke-width="18"/>` + rect(0, 150, 0, 0, RED) +
    [0].map(() => { const C = '#e58a3c', D = '#b9602a'; return `<g transform="translate(390 0)">` +
      `<path d="M50 610 C130 660 150 720 100 750 C70 765 50 740 70 725" fill="none" stroke="${D}" stroke-width="30" stroke-linecap="round"/>` +
      line([[-70, 440], [-150, 340], [-168, 195]], C, 48) + line([[70, 440], [150, 340], [164, 195]], C, 48) + `<ellipse cx="0" cy="470" rx="104" ry="178" fill="${C}"/><ellipse cx="0" cy="495" rx="62" ry="128" fill="#f8dcb4"/>` +
      line([[-60, 610], [-72, 690]], C, 50) + line([[60, 610], [70, 694]], C, 50) + rect(-196, 148, 58, 50, '#f8dcb4', 24) + rect(134, 148, 58, 50, '#f8dcb4', 24) +
      poly('-104,305 -98,180 -22,250', C) + poly('104,305 98,180 22,250', C) + poly('-88,276 -86,215 -44,252', '#f2b7a0') + poly('88,276 86,215 44,252', '#f2b7a0') + `<ellipse cx="0" cy="330" rx="112" ry="98" fill="${C}"/>` + [-30, 0, 30].map((v) => line([[v, 238], [v * 0.7, 272]], D, 11)).join('') +
      circ(-42, 322, 25, '#fff') + circ(42, 322, 25, '#fff') + circ(-40, 328, 13, INK) + circ(40, 328, 13, INK) + poly('-14,358 14,358 0,374', '#8a3a30') + `<path d="M-24 400 Q0 378 24 400" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>` + [-1, 1].map((s) => line([[s * 60, 368], [s * 140, 356]], '#fff', 4) + line([[s * 60, 380], [s * 138, 392]], '#fff', 4)).join('') +
      poly('-26,424 26,424 18,448 30,540 0,572 -30,540 -18,448', RED) + `</g>` }).join(''))],

  ['08-printer-sees-all', () => decree('#8f1712', rays(450, 420, 18, RED) + circ(450, 420, 335, CREAM) + circ(450, 420, 335, 'none', `stroke="${INK}" stroke-width="14"`) + printer(450, 960, 1.72, 'calm'), INK, 'THE PRINTER', 'SEES ALL', 'Including your drafts.')],
  ['09-see-someone-idle', () => decree('#143c3c', rays(450, 440, 22, '#1c5452', 1600, 0.3) + d('M60 440 Q450 90 840 440 Q450 790 60 440Z', CREAM, `stroke="${INK}" stroke-width="18"`) + circ(450, 440, 168, RED) + circ(450, 440, 132, '#fff8e4', `stroke="${INK}" stroke-width="12"`) +
    range(12, (i) => `<rect x="444" y="322" width="12" height="${i % 3 ? 16 : 28}" fill="${INK}" transform="rotate(${i * 30} 450 440)"/>`) + line([[450, 440], [450, 352]], INK, 16) + line([[450, 440], [515, 478]], INK, 16) + circ(450, 440, 18, RED) + range(7, (i) => { const a = -Math.PI * (0.2 + i * 0.1); return line([[450 + 410 * Math.cos(a), 455 + 285 * Math.sin(a)], [450 + 500 * Math.cos(a), 455 + 370 * Math.sin(a)]], CREAM, 14) }), INK, 'SEE SOMEONE IDLE?', 'SAY SOMETHING', 'Breaks are for glass.')],
  ['10-lunch', () => decree('#d98f2b', rays(450, 470, 20, '#e9ad4a') + `<g transform="translate(450 500)">` + line([[-250, 330], [-205, 120]], INK, 120) + line([[250, 330], [205, 120]], INK, 120) +
    d('M-290 -120 Q-300 -250 0 -262 Q300 -250 290 -120Z', '#c98445', `stroke="${INK}" stroke-width="12"`) + range(14, () => `<ellipse cx="${rnd(-220, 220)}" cy="${rnd(-225, -160)}" rx="11" ry="6" fill="#f6dfae"/>`) +
    d('M-315-118 Q-270-60-220-104 Q-170-58-115-104 Q-60-58 0-104 Q60-58 115-104 Q170-58 220-104 Q270-60 315-118Z', '#6fa53a', `stroke="${INK}" stroke-width="8"`) + rect(-292, -82, 584, 40, RED, 16, `stroke="${INK}" stroke-width="8"`) + d('M-290 -30 H290 V30 Q290 80 230 80 H-230 Q-290 80-290 30Z', '#c98445', `stroke="${INK}" stroke-width="12"`) + poly('-300,-44 300,-44 210,-10 110,-34 20,22 -70,-34 -300,-34', '#ffd34f', `stroke="${INK}" stroke-width="8"`) +
    range(2, (k) => range(4, (i) => rect((k ? 130 : -290) + i * 41, 0, 38, 128, '#e9b48c', 19, `stroke="${INK}" stroke-width="8"`))) + `</g>`, INK, 'LUNCH IS', 'A PRIVILEGE', 'Chew with purpose.')],
  ['11-morale', () => decree(CREAM, range(20, (i) => { const x = 130 + (i % 5) * 160, y = 120 + Math.floor(i / 5) * 185, sad = i === 13; return (sad ? circ(x, y + 10, 92, 'none', `stroke="${RED}" stroke-width="14"`) : '') + d(`M${x - 66} ${y + 98} Q${x - 60} ${y + 48} ${x} ${y + 48} Q${x + 60} ${y + 48} ${x + 66} ${y + 98}Z`, sad ? '#8a8f94' : '#2a4b7c') + circ(x, y, 56, sad ? '#cfd3d4' : GOLD) + circ(x - 20, y - 10, 7, INK) + circ(x + 20, y - 10, 7, INK) + `<path d="${sad ? `M${x - 24} ${y + 30} Q${x} ${y + 6} ${x + 24} ${y + 30}` : `M${x - 28} ${y + 10} Q${x} ${y + 48} ${x + 28} ${y + 10}`}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>` }), RED, 'MORALE IS', 'MANDATORY', 'Smile. We are counting.', '#fff', '#ffe08a')],
  ['12-triplicate', () => decree(RED, poly('0,850 0,560 900,180 900,850', '#9b1812') + rays(900, 0, 26, '#d43a2c', 1300) + poly('0,850 0,790 900,680 900,850', INK) +
    [['#fffdf2', 130, 800], ['#f3a6b8', 355, 775], ['#ffd85a', 580, 750]].map(([c, x, y]) => at(x, y, 1.12, -4, line([[112, -190], [112, -560]], '#3a2a1c', 14) + poly('112,-565 258,-540 248,-385 112,-405', c, `stroke="${INK}" stroke-width="6"`) + range(4, (i) => line([[136, -528 + i * 34], [i === 3 ? 180 : 226, -514 + i * 34]], INK, 7)) + walk(INK, [[-24, -318], [-80, -260], [-110, -180]], [[30, -318], [72, -250], [112, -300]]))).join(''), INK, 'FORWARD,', 'IN TRIPLICATE', 'White copy. Pink copy. Yellow copy.')],
  ['13-silence', () => decree('#26345c', rays(450, 430, 24, '#31426f') + d('M120 860 Q130 640 450 640 Q770 640 780 860Z', INK) + d('M250 330 Q250 90 450 90 Q650 90 650 330 Q650 560 560 650 Q450 730 340 650 Q250 560 250 330Z', '#f0c79b') + d('M235 350 Q215 70 450 66 Q685 70 665 350 Q640 230 560 190 Q430 250 300 190 Q255 240 235 350Z', INK) +
    [-1, 1].map((s) => rect(450 + s * 88 - 58, 318, 116, 84, '#ffffff', 22, `stroke="${INK}" stroke-width="14"`) + circ(450 + s * 88, 362, 17, INK)).join('') + line([[418, 352], [482, 352]], INK, 12) + line([[320, 286], [400, 300]], INK, 16) + line([[580, 286], [500, 300]], INK, 16) + rect(392, 560, 116, 26, '#a5382e', 13) + rect(420, 440, 62, 300, '#e6b583', 31, `stroke="${INK}" stroke-width="8"`) + rect(400, 640, 180, 60, '#e6b583', 30, `stroke="${INK}" stroke-width="8"`) + rect(400, 694, 176, 60, '#e6b583', 30, `stroke="${INK}" stroke-width="8"`) + rect(400, 748, 170, 60, '#e6b583', 30, `stroke="${INK}" stroke-width="8"`), INK, 'SILENCE IS', 'PRODUCTIVITY', 'Your sigh has been noted.')],
  ['14-all-paper', () => decree('#e8c15a', rays(450, 330, 24, '#f4d984') + circ(450, 300, 250, '#fff3c4') + circ(450, 300, 250, 'none', `stroke="${RED}" stroke-width="16"`) + printer(450, 560, 1.14, 'smile') + poly('250,570 650,570 720,650 180,650', RED) + poly('180,650 720,650 800,740 100,740', '#9b1812') +
    [[110, 60, -14], [290, 0, -5], [470, 30, 4], [640, 0, 8], [800, 60, 14]].map(([x, dy, r], i) => at(x, 800 + dy, 1, r, line([[0, 120], [0, -40]], ['#7b4a2c', '#f0c79b', '#a86b42', '#f0c79b', '#5b3520'][i], 58) + rect(-40, 30, 80, 120, ['#26345c', INK, '#2d5a4a', '#26345c', INK][i], 8) + sheet(0, -110, 1.1, 0, '#fff', '#7d868c') + rect(-34, -66, 68, 30, ['#7b4a2c', '#f0c79b', '#a86b42', '#f0c79b', '#5b3520'][i], 14))).join(''), RED, 'ALL PAPER SERVES', 'THE PRINTER', 'Give generously to Tray 2.', '#fff', '#ffe08a')],
  ['15-boss-knows', () => decree('#1d1a1a', glow(450, 360, 560, '#b3261d', 0.95) + d('M60 860 Q80 600 330 560 L570 560 Q820 600 840 860Z', '#0c0a0a') + poly('370,560 450,690 530,560', '#efe6d2') + poly('428,590 472,590 496,800 450,860 404,800', RED) + poly('330,560 370,545 450,690 400,800', '#171313') + poly('570,560 530,545 450,690 500,800', '#171313') + rect(385, 470, 130, 120, '#6e1d15') + `<ellipse cx="305" cy="350" rx="26" ry="46" fill="#8f2a1f"/><ellipse cx="595" cy="350" rx="26" ry="46" fill="#8f2a1f"/>` + d('M330 150 H570 L585 250 V420 Q580 500 520 545 Q450 575 380 545 Q320 500 315 420Z', '#8f2a1f') + d('M300 290 Q280 110 440 104 Q620 90 602 290 L580 270 Q570 215 520 205 Q430 225 350 195 Q325 220 320 270Z', '#0c0a0a') + line([[410, 484], [490, 478]], '#0c0a0a', 12) +
    [-1, 1].map((s) => poly(`${450 + s * 28},318 ${450 + s * 132},300 ${450 + s * 122},372 ${450 + s * 44},378`, '#fff3cf')).join('') + line([[424, 330], [476, 330]], '#fff3cf', 8) + at(718, 690, 1.35, 10, rect(-95, -65, 190, 130, CREAM, 6, `stroke="${INK}" stroke-width="8"`) + line([[-90, -60], [0, 18], [90, -60]], INK, 8) + circ(0, 18, 22, RED)), '#000', 'THE BOSS KNOWS', 'YOU REPLIED ALL', 'A meeting has been scheduled.')],
  ['16-loose-emails', () => decree('#cfd9c8', rays(660, 220, 20, '#dde5d3') + circ(660, 220, 92, RED) + `<g transform="translate(430 560) rotate(-24)">` + line([[0, -150], [0, -370]], INK, 14) + poly('8,-365 150,-320 8,-270', RED) + poly('-310,-150 310,-150 230,130 -230,130', CREAM, `stroke="${INK}" stroke-width="14"`) + line([[-304, -144], [0, 30], [304, -144]], INK, 12) + line([[-230, 130], [-70, -8]], INK, 10) + line([[230, 130], [70, -8]], INK, 10) + circ(0, 24, 40, RED) + text(0, 44, 56, '@', '#fff', 'black') + `</g>` +
    d('M0 640 Q75 590 150 640 T300 640 T450 640 T600 640 T750 640 T900 640 V860 H0Z', '#2d5a73') + d('M0 720 Q75 670 150 720 T300 720 T450 720 T600 720 T750 720 T900 720 V860 H0Z', '#1c4258') + range(5, (i) => circ(680 + i * 30, 600 - (i % 3) * 34, 12 + i * 2, '#fff', `opacity=".75"`)) + line([[140, 700], [105, 610]], '#f0c79b', 26) + line([[190, 700], [222, 612]], '#f0c79b', 26) + circ(165, 690, 34, '#f0c79b'), INK, 'LOOSE EMAILS', 'SINK CAREERS', 'Think before you CC.')],

  ['17-feedback', () => hr('#f7d7cf', '#2c2a4a', '#e2604d', ['WE VALUE', 'YOUR FEEDBACK'], ['Every idea is processed promptly.'],
    sheet(450, 392, 1.35, 5, '#fff', '#9aa4b5') + rect(250, 450, 400, 300, '#4d5a8c', 18) + rect(230, 440, 440, 60, '#3a4570', 14) + rect(340, 458, 220, 20, '#161a30', 10) + rect(320, 560, 260, 110, '#fff', 8) + text(450, 606, 40, 'SUGGESTION', '#2c2a4a', 'sans', 240) + text(450, 652, 40, 'BOX', '#2c2a4a', 'sans') + rect(290, 740, 320, 24, '#161a30', 8) +
    range(18, (i) => `<path d="M${302 + i * 17.5} 764 q${rnd(-18, 18)} 60 ${rnd(-8, 8)} 110 t${rnd(-26, 26)} ${rnd(60, 100)}" fill="none" stroke="${i % 3 ? '#fff' : '#d4dbe6'}" stroke-width="11"/>`))],
  ['18-family', () => hr('#bfe0cf', '#1f3d3a', '#f0a13a', ['WE ARE', 'A FAMILY'], ['Families do not ask', 'for overtime pay.'],
    rect(0, 940, W, 70, '#8fc0a8') + [['#e2604d', 0.88], ['#3f6fa8', 1.02], ['#8a4f9e', 0.94], ['#f0a13a', 0.84]].map(([c, s], i) => at(165 + i * 190, 960, s * 1.05, 0, stand(c, [[-30, -320], [-66, -250], [-88, -185 - (i ? 10 : 0)]], [[30, -320], [66, -250], [88, -185]]) + circ(-15, -420, 6, '#fff') + circ(15, -420, 6, '#fff') + `<path d="M-20-400 Q0-382 20-400" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`)).join('') + d('M450 440 C400 380 330 420 360 480 C380 520 430 540 450 570 C470 540 520 520 540 480 C570 420 500 380 450 440Z', '#e2604d', 'transform="translate(0 -150)"'))],
  ['19-casual-friday', () => hr('#ffe08a', '#5a1f3d', '#e2604d', ['CASUAL FRIDAY'], ['Ties may be loosened by up to 2 cm.'],
    d('M120 1010 V470 Q130 340 300 300 L450 400 L600 300 Q770 340 780 470 V1010Z', '#fff') + poly('300,300 345,235 450,400 372,500', '#f1f1f4', 'stroke="#c9cbd6" stroke-width="5"') + poly('600,300 555,235 450,400 528,500', '#f1f1f4', 'stroke="#c9cbd6" stroke-width="5"') + poly('398,450 502,450 482,545 418,545', '#c4263f') + poly('418,545 482,545 540,900 450,985 360,900', '#e03a53') + [0, 1, 2, 3].map((i) => poly(`${408 - i * 11},${620 + i * 80} ${492 + i * 11},${585 + i * 80} ${495 + i * 11},${610 + i * 80} ${405 - i * 11},${645 + i * 80}`, '#fff', 'opacity=".55"')).join('') +
    line([[560, 402], [650, 402]], '#5a1f3d', 7) + line([[520, 450], [650, 450]], '#5a1f3d', 7) + line([[630, 340], [630, 380]], '#5a1f3d', 7) + line([[630, 472], [630, 515]], '#5a1f3d', 7) + poly('616,378 644,378 630,400', '#5a1f3d') + poly('616,474 644,474 630,452', '#5a1f3d') + text(765, 448, 62, '2 cm', '#5a1f3d', 'black', 190))],
  ['20-outside-the-box', () => hr('#a9d4ee', '#1b3350', '#f0a13a', ['THINK OUTSIDE', 'THE BOX'], ['Be back in the box by 1 p.m.'],
    at(450, 915, 1.12, 0, person('#e2604d', [0, -415], [[0, -318], [0, -160]], [[-30, -320], [-120, -350], [-170, -440]], [[30, -320], [120, -350], [170, -440]]) + circ(-16, -420, 7, '#fff') + circ(16, -420, 7, '#fff') + `<path d="M-20-398 Q0-380 20-398" fill="none" stroke="#fff" stroke-width="6"/>`) + poly('235,690 665,690 640,965 260,965', '#c9935a') + poly('235,690 150,625 195,570 290,690', '#dcae78') + poly('665,690 750,625 705,570 610,690', '#dcae78') + rect(330, 770, 240, 110, '#fff', 8) + text(450, 820, 42, 'HOME', '#1b3350', 'sans') + text(450, 864, 34, 'Desk 4417', '#1b3350', 'sans') + rect(0, 962, W, 48, '#7fb6d6'))],
  ['21-days-since-jam', () => hr('#f4f1e6', '#1f4a35', '#1f4a35', ['DAYS SINCE LAST', 'PAPER JAM'], ['Current record: 1'],
    [0, 1, 2].map((i) => rect(105 + i * 235, 330, 215, 310, '#20262b', 22) + text(212 + i * 235, 566, 250, '0', '#fff', 'impact', 200) + rect(105 + i * 235, 481, 215, 6, '#000')).join('') + printer(450, 1010, 0.72, 'angry') + at(590, 880, 1, 0, sheet(20, -20, 0.8, 34) + sheet(90, 60, 0.75, -28)) + at(300, 880, 1, 0, sheet(-30, -10, 0.8, -30) + sheet(-90, 62, 0.75, 18)))],
  ['22-paperless', () => hr('#e4efd2', '#2f4d2a', '#6fa53a', ['WE ARE GOING', 'PAPERLESS'], ['Details in the attached', '340-page memo.'],
    range(34, (i) => rect(290 + rnd(-16, 16), 985 - i * 15, 320, 13, i % 4 ? '#fff' : '#e8ecec', 2, 'stroke="#b4bfb4" stroke-width="2"')) + d('M450 490 Q440 400 455 340', 'none', 'stroke="#4b8a32" stroke-width="18" stroke-linecap="round"') + d('M452 420 C360 420 300 360 290 290 C390 290 450 340 452 420Z', '#6fa53a') + d('M455 370 C470 290 540 260 620 270 C610 350 550 390 455 370Z', '#8cc24f') + line([[452, 415], [345, 325]], '#4b8a32', 6) + line([[460, 365], [565, 300]], '#4b8a32', 6) + rect(0, 985, W, 25, '#b9cf9f'))],
  ['23-record-profits', () => hr('#2f5d8a', '#12243a', '#ffd34f', [], ['Your bonus has been sliced.'],
    text(450, 148, 110, 'RECORD PROFITS!', '#ffd34f', 'black', 800) + circ(430, 590, 350, '#c98445') + circ(430, 590, 312, '#ffd05a') + range(13, (i) => { const a = 0.45 + i * 0.44, r = i % 2 ? 225 : 120; return circ(430 + r * Math.cos(a), 590 + r * Math.sin(a), 34, '#c8382c') + circ(424 + r * Math.cos(a), 584 + r * Math.sin(a), 11, '#e46a54') }) + rect(150, 660, 530, 104, '#fff3cf', 14) + text(415, 734, 70, 'MANAGEMENT', '#5a2410', 'black', 490) +
    poly('430,590 810,540 810,470', '#2f5d8a') + poly('430,590 800,555 800,445', '#2f5d8a') + `<g transform="translate(22 -14)">` + poly('540,555 802,514 792,478', '#ffd05a') + poly('802,516 792,474 826,462 838,512', '#c98445') + '</g>' + text(800, 420, 64, 'YOU', '#fff', 'black', 160))],
  ['24-employee-of-month', () => hr('#6d1f2b', '#3a0d16', '#e9b23a', [], ['The printer. Again.', '11 months running.'],
    text(450, 118, 88, 'EMPLOYEE', '#f6dfa6', 'rock', 780, 4) + text(450, 208, 74, 'OF THE MONTH', '#f6dfa6', 'rock', 780, 4) + rect(180, 255, 540, 640, '#e9b23a', 6) + rect(206, 281, 488, 588, '#a97817') + rect(220, 295, 460, 560, '#9fc6d0') + `<clipPath id="pf"><rect x="220" y="295" width="460" height="560"/></clipPath><g clip-path="url(#pf)">${glow(450, 560, 330, '#fff', 0.6)}${printer(450, 905, 1.35, 'smile')}</g>` + poly('180,900 250,1000 290,955 340,990 320,860', RED, 'transform="translate(-6 -40)"') + star(235, 850, 92, '#ffd65c', 'stroke="#a97817" stroke-width="8"') + text(235, 872, 58, '#1', '#6d1f2b', 'black'))]
]

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block">${body}</svg>`
const FIT = `<script>document.querySelectorAll('.fit').forEach(t=>{const w=t.getComputedTextLength(),m=+t.dataset.max;if(w>m){const k=m/w;t.setAttribute('font-size',t.getAttribute('font-size')*k);t.setAttribute('letter-spacing',t.getAttribute('letter-spacing')*k)}})</script>`

mkdirSync(OUT, { recursive: true })
const tmp = mkdtempSync(path.join(os.tmpdir(), 'posters-'))
function shoot(html, w, h, file, scale = 1) {
  const page = path.join(tmp, 'p.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body style="margin:0">${html}${FIT}`)
  execFileSync(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'edge')}`, `--force-device-scale-factor=${scale}`, `--window-size=${w},${h}`, `--screenshot=${file}`, pathToFileURL(page).href], { stdio: 'ignore' })
}
const only = process.argv.slice(2)
const drawn = POSTERS.map(([name, art]) => [name, svg(art())])
for (const [name, s] of drawn) if (!only.length || only.some((o) => name.startsWith(o))) shoot(s, W, H, path.join(OUT, `${name}.png`))
// Contact sheets of eight, numbered.
for (let k = 0; k < drawn.length; k += 8) {
  const cells = drawn.slice(k, k + 8).map(([name]) => `<div style="width:450px"><img src="${pathToFileURL(path.join(OUT, `${name}.png`)).href}" width="450" height="600" style="display:block"><div style="font:700 34px Arial;color:#fff;text-align:center;padding:10px">${+name.slice(0, 2)}</div></div>`).join('')
  shoot(`<div style="background:#4a4f55;width:1920px;height:1356px;box-sizing:border-box;padding:24px;display:flex;flex-wrap:wrap;gap:24px">${cells}</div>`, 1920, 1356, path.join(OUT, `sheet-${k / 8 + 1}.png`))
}
// The sixteen on the arena's wall (blender/arena_posters.py), a 4 x 4 sheet with the pictures squashed to squares.
const WALL = ['01', '02', '04', '05', '06', '07', '08', '09', '10', '11', '13', '17', '18', '19', '20', '22']
const pictures = WALL.map((n) => drawn.find(([name]) => name.startsWith(n))[0])
shoot(`<div style="width:2048px;height:2048px;display:flex;flex-wrap:wrap">${pictures.map((name) => `<img src="${pathToFileURL(path.join(OUT, `${name}.png`)).href}" width="512" height="512" style="display:block">`).join('')}</div>`, 2048, 2048, path.join(OUT, '../../../blender/textures/posters.png'))
rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
console.log(`${drawn.length} posters -> ${OUT}`)
