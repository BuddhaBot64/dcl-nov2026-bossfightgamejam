// Generates the Staple Burst pieces: assets/models/arena/staple.glb (a U of
// three boxes, origin at the prong tips, crossbar along Z) and
// assets/images/staple-crosshair.png (the landing marker, filling the image).
const fs = require('fs')
const { PNG } = require('pngjs')

// ---- staple.glb ----
const W = 1.0, H = 0.95, T = 0.15 // metres: width, height, wire thickness (oversized so it reads from the arena camera)
const boxes = [
  [[-T / 2, H - T, -W / 2], [T / 2, H, W / 2]],
  [[-T / 2, 0, -W / 2], [T / 2, H - T, -W / 2 + T]],
  [[-T / 2, 0, W / 2 - T], [T / 2, H - T, W / 2]]
]
const pos = [], nor = [], idx = []
for (const [lo, hi] of boxes) {
  for (let axis = 0; axis < 3; axis++) for (const side of [0, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, base = pos.length / 3
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = []
      p[axis] = side ? hi[axis] : lo[axis]
      p[u] = a ? hi[u] : lo[u]
      p[v] = b ? hi[v] : lo[v]
      pos.push(...p)
      const n = [0, 0, 0]
      n[axis] = side ? 1 : -1
      nor.push(...n)
    }
    const q = side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
    idx.push(...q.map((i) => base + i))
  }
}
const bin = Buffer.concat([Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Float32Array(nor).buffer), Buffer.from(new Uint16Array(idx).buffer)])
const pb = pos.length * 4
const gltf = {
  asset: { version: '2.0', generator: 'tools/gen-staple.js' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Staple' }],
  meshes: [{ name: 'Staple', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'StapleSteel', pbrMetallicRoughness: { baseColorFactor: [0.78, 0.8, 0.85, 1], metallicFactor: 0.2, roughnessFactor: 0.35 }, emissiveFactor: [0.22, 0.22, 0.25] }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [-T / 2, 0, -W / 2], max: [T / 2, H, W / 2] },
    { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' }
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: pb, target: 34962 },
    { buffer: 0, byteOffset: pb, byteLength: pb, target: 34962 },
    { buffer: 0, byteOffset: pb * 2, byteLength: idx.length * 2, target: 34963 }
  ],
  buffers: [{ byteLength: bin.length }]
}
const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)])
const chunk = (type, b) => {
  const h = Buffer.alloc(8)
  h.writeUInt32LE(b.length, 0)
  h.write(type, 4, 'latin1')
  return Buffer.concat([h, b])
}
const body = Buffer.concat([chunk('JSON', pad(Buffer.from(JSON.stringify(gltf)), 0x20)), chunk('BIN\0', pad(bin, 0))])
const head = Buffer.alloc(12)
head.write('glTF', 0, 'latin1')
head.writeUInt32LE(2, 4)
head.writeUInt32LE(body.length + 12, 8)
fs.writeFileSync('assets/models/arena/staple.glb', Buffer.concat([head, body]))

// ---- staple-crosshair.png ---- (radii as fractions of half the image; edges antialiased)
const S = 256
const png = new PNG({ width: S, height: S })
const inside = (x, y) => {
  const r = Math.hypot(x, y)
  if (r > 0.98) return 0
  if (r > 0.86) return 1 // outer ring = the edge of the hit
  if (r > 0.42 && r < 0.5) return 1
  if (Math.min(Math.abs(x), Math.abs(y)) < 0.05 && r > 0.2) return 1 // cross arms
  if (r < 0.1) return 1
  return 0.22 // faint fill
}
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  let a = 0
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) a += inside(((x + (i + 0.5) / 4) / S) * 2 - 1, ((y + (j + 0.5) / 4) / S) * 2 - 1)
  png.data.set([255, 20, 10, Math.round((a / 16) * 255)], (y * S + x) * 4)
}
fs.writeFileSync('assets/images/staple-crosshair.png', PNG.sync.write(png))
