// Cuts see-through openings in the arena's wall behind the windows of arena_windows.py (owner 2026-11-30).
//   node blender/cut_windows.mjs      (after arena_environment.py and cull_hidden.py; safe to run twice)
// Changes assets/models/arena/arena_enclosure.glb in place: each window's panel of the inner and the outer face becomes
// four strips round the opening. The collider mesh keeps the wall solid.
import { readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/models/arena/arena_enclosure.glb')
// Same as arena_windows.py, a little larger so the edge hides behind the frame.
const HALF = 0.85
const LOW = 1.22
const HIGH = 3.38

const raw = readFileSync(FILE)
const jsonLength = raw.readUInt32LE(12)
const g = JSON.parse(raw.subarray(20, 20 + jsonLength))
let bin = Buffer.from(raw.subarray(28 + jsonLength))
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3 }
const KIND = { 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }

function read(i) {
  const a = g.accessors[i]
  const v = g.bufferViews[a.bufferView]
  const [type, bytes] = KIND[a.componentType]
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const n = a.count * SIZE[a.type]
  return Array.from(new type(new Uint8Array(bin.subarray(start, start + n * bytes)).buffer))
}
function write(i, values) {
  const a = g.accessors[i]
  const [type] = KIND[a.componentType]
  const data = Buffer.from(type.from(values).buffer)
  if (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))])
  const target = g.bufferViews[a.bufferView].target
  a.bufferView = g.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: data.length, ...(target && { target }) }) - 1
  delete a.byteOffset
  a.count = values.length / SIZE[a.type]
  if (a.min) {
    const n = SIZE[a.type]
    a.min = Array.from({ length: n }, (_, k) => values.filter((_, j) => j % n === k).reduce((p, q) => Math.min(p, q)))
    a.max = Array.from({ length: n }, (_, k) => values.filter((_, j) => j % n === k).reduce((p, q) => Math.max(p, q)))
  }
  bin = Buffer.concat([bin, data])
}

let cut = 0
const wall = g.nodes.find((n) => n.name === 'Arena_Enclosure_Wall')
for (const prim of g.meshes[wall.mesh].primitives) {
  const name = g.materials[prim.material].name
  if (name !== 'K_metalDark' && name !== 'M_Wall_Light') continue
  const { POSITION, NORMAL, TEXCOORD_0 } = prim.attributes
  const pos = read(POSITION), nor = read(NORMAL), tex = read(TEXCOORD_0), idx = read(prim.indices)
  const panels = new Map()
  for (let t = 0; t < idx.length; t += 3) {
    const tri = idx.slice(t, t + 3)
    const x = tri.reduce((s, v) => s + pos[v * 3], 0), z = tri.reduce((s, v) => s + pos[v * 3 + 2], 0)
    const k = ((Math.round((Math.atan2(-z, x) * 180) / Math.PI / 5) % 72) + 72) % 72
    panels.set(k, [...(panels.get(k) ?? []), tri])
  }
  const out = []
  for (const [k, tris] of panels) {
    const corners = [...new Map(tris.flat().map((v) => [pos.slice(v * 3, v * 3 + 3).map((c) => c.toFixed(3)).join(), v])).values()]
    if (k % 4 > 1 || tris.length !== 2 || corners.length !== 4) {
      tris.forEach((t) => out.push(...t))
      continue
    }
    // Corners as left/right along the panel, bottom/top; the winding of the first triangle is kept.
    const a = (k * 5 * Math.PI) / 180
    const along = (v) => pos[v * 3] * Math.sin(a) + pos[v * 3 + 2] * Math.cos(a)
    const byHeight = [...corners].sort((p, q) => pos[p * 3 + 1] - pos[q * 3 + 1])
    const low = byHeight.slice(0, 2).sort((p, q) => along(p) - along(q))
    const high = byHeight.slice(2).sort((p, q) => along(p) - along(q))
    const at = (v) => pos.slice(v * 3, v * 3 + 3)
    const L = at(low[0]), R = at(low[1])
    const uL = along(low[0]), uR = along(low[1]), y0 = L[1], y1 = at(high[0])[1]
    const n = nor.slice(tris[0][0] * 3, tris[0][0] * 3 + 3)
    const add = (u, y) => {
      const s = (u - uL) / (uR - uL)
      pos.push(L[0] + (R[0] - L[0]) * s, y, L[2] + (R[2] - L[2]) * s)
      nor.push(...n)
      tex.push(0, 0)
      return pos.length / 3 - 1
    }
    const quad = (ua, ub, ya, yb) => {
      const [p, q, r, s] = [add(ua, ya), add(ub, ya), add(ub, yb), add(ua, yb)]
      const e1 = at(q).map((c, i) => c - at(p)[i]), e2 = at(s).map((c, i) => c - at(p)[i])
      const facing = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2]
      out.push(...(facing > 0 ? [p, q, r, p, r, s] : [p, r, q, p, s, r]))
    }
    quad(uL, uR, y0, LOW)
    quad(uL, uR, HIGH, y1)
    quad(uL, -HALF, LOW, HIGH)
    quad(HALF, uR, LOW, HIGH)
    cut++
  }
  write(POSITION, pos)
  write(NORMAL, nor)
  write(TEXCOORD_0, tex)
  write(prim.indices, out)
}

// Repack: keep only the views still in use.
let packed = Buffer.alloc(0)
const moved = new Map()
for (const a of g.accessors) {
  if (!moved.has(a.bufferView)) {
    const v = g.bufferViews[a.bufferView]
    if (packed.length % 4) packed = Buffer.concat([packed, Buffer.alloc(4 - (packed.length % 4))])
    const data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    moved.set(a.bufferView, { id: moved.size, view: { ...v, byteOffset: packed.length } })
    packed = Buffer.concat([packed, data])
  }
  a.bufferView = moved.get(a.bufferView).id
}
if (g.images?.some((i) => i.bufferView !== undefined)) throw new Error('images in the file: not handled')
g.bufferViews = [...moved.values()].map((m) => m.view)
if (packed.length % 4) packed = Buffer.concat([packed, Buffer.alloc(4 - (packed.length % 4))])
g.buffers = [{ byteLength: packed.length }]
let json = Buffer.from(JSON.stringify(g))
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(20)
header.writeUInt32LE(0x46546c67, 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(28 + json.length + packed.length, 8)
header.writeUInt32LE(json.length, 12)
header.writeUInt32LE(0x4e4f534a, 16)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(packed.length, 0)
binHeader.writeUInt32LE(0x004e4942, 4)
writeFileSync(FILE, Buffer.concat([header, json, binHeader, packed]))
console.log('panels cut:', cut, '(72 expected the first time, 0 after)')
