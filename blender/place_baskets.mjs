// Picks waste basket spots (Phase 3.3) against the finished maze and writes src/config/basketLayout.ts.
// Rerun after arena_environment.py (from the project folder):  node blender/place_baskets.mjs
// Rules: backed onto a wall or desk, no overlap with anything visible, clear of cables, panels and ammo
// dumps, out of the plaza, both ring corridors (deploy ring, toner landing strip) and the perimeter
// walkway, and no route (0.35 m body, or a comfortable 1.2 m wide one) may be cut.
import { readFileSync, writeFileSync } from 'fs'

const CELL = 0.1
const HALF = 250
const N = HALF * 2 + 1
const RIM = 0.27
// Owner 2026-11-29: one basket per pizza slice. Slice edges line up with the dividers (30 / 150 / 270 degrees).
// About 720 triangles each; nine took the scene to 89.1k of 90k.
const SLICES = 6
const SLICE_DEG = 360 / SLICES
const FIRST_EDGE_DEG = 30
const at = (i) => (i - HALF) * CELL
const ix = (v) => Math.round(v / CELL) + HALF

const b = readFileSync('assets/models/arena/arena_maze.glb')
const n = b.readUInt32LE(12)
const j = JSON.parse(b.subarray(20, 20 + n))
const bin = b.subarray(28 + n)
const solid = new Uint8Array(N * N) // colliders
const visible = new Uint8Array(N * N) // any visible mesh standing on the floor
for (const nd of j.nodes) {
  if (nd.mesh === undefined) continue
  if (nd.translation || nd.rotation || nd.scale || nd.matrix) throw new Error('node has a transform: ' + nd.name)
  const mask = /_collider/.test(nd.name) ? solid : visible
  for (const p of j.meshes[nd.mesh].primitives) {
    const a = j.accessors[p.attributes.POSITION]
    const v = j.bufferViews[a.bufferView]
    const po = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const ps = v.byteStride ?? 12
    const ia = j.accessors[p.indices]
    const iv = j.bufferViews[ia.bufferView]
    const io = (iv.byteOffset ?? 0) + (ia.byteOffset ?? 0)
    const idx = (i) => (ia.componentType === 5125 ? bin.readUInt32LE(io + i * 4) : bin.readUInt16LE(io + i * 2))
    // glTF -> floor-pivot local, as in export_clear_floor.mjs
    const vert = (i) => {
      const o = po + i * ps
      return [bin.readFloatLE(o), bin.readFloatLE(o + 4), -bin.readFloatLE(o + 8)]
    }
    for (let i = 0; i < ia.count; i += 3) {
      const t = [vert(idx(i)), vert(idx(i + 1)), vert(idx(i + 2))]
      const ys = t.map((q) => q[1])
      if (Math.min(...ys) > 1.9 || Math.max(...ys) < 0.24) continue
      const len = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([u, w]) => Math.hypot(t[u][0] - t[w][0], t[u][2] - t[w][2])))
      const k = Math.max(1, Math.ceil(len / (CELL * 0.5)))
      for (let u = 0; u <= k; u++) {
        for (let w = 0; w <= k - u; w++) {
          const x = ix((t[0][0] * u + t[1][0] * w + t[2][0] * (k - u - w)) / k)
          const z = ix((t[0][2] * u + t[1][2] * w + t[2][2] * (k - u - w)) / k)
          if (x >= 0 && z >= 0 && x < N && z < N) mask[z * N + x] = 1
        }
      }
    }
  }
}

// Distance to the nearest marked cell, up to 1.2 m.
function field(mask) {
  const d = new Float32Array(N * N).fill(9)
  const R = 12
  const stamp = []
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) if (Math.hypot(x, z) <= R) stamp.push([x, z, Math.hypot(x, z) * CELL])
  for (let z = R; z < N - R; z++) {
    for (let x = R; x < N - R; x++) {
      if (!mask[z * N + x]) continue
      for (const [u, w, h] of stamp) {
        const i = (z + w) * N + x + u
        if (h < d[i]) d[i] = h
      }
    }
  }
  return d
}
const dSolid = field(solid)
const dBoth = field(visible.map((v, i) => v | solid[i]))

const layout = readFileSync('src/config/arenaLayout.ts', 'utf8')
const spots = (name) =>
  [...layout.split('export const ' + name + ' = [')[1].split(']')[0].matchAll(/x: (-?[\d.]+), z: (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]])
const dumps = spots('ARENA_AMMO_DUMPS')
const panels = spots('ARENA_PANELS')
const nums = readFileSync('src/config/cablePaths.ts', 'utf8').split('number[][] = [')[1].match(/-?\d+\.\d+/g).map(Number)
const cables = []
for (let i = 0; i + 2 < nums.length; i += 3) cables.push([nums[i], nums[i + 2]])

const chosen = []

// Floor a body can walk to from the plaza, counting visible furniture as solid.
const walk = new Uint8Array(N * N)
{
  let best = -1
  for (let a = 0; a < 360; a += 5) {
    const i = ix(9.5 * Math.sin((a * Math.PI) / 180)) * N + ix(9.5 * Math.cos((a * Math.PI) / 180))
    if (dBoth[i] >= 0.35) best = i
  }
  if (best < 0) throw new Error('no start cell')
  walk[best] = 1
  const queue = [best]
  while (queue.length) {
    const i = queue.pop()
    for (const k of [i - 1, i + 1, i - N, i + N]) {
      if (walk[k] || dBoth[k] < 0.35 || Math.hypot(at(k % N), at(Math.floor(k / N))) > 22.9) continue
      walk[k] = 1
      queue.push(k)
    }
  }
}
/** Walkable floor cells touching a basket here: how open its front is. */
function openFront(x, z) {
  let c = 0
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12
    if (walk[ix(z + Math.sin(a) * 0.65) * N + ix(x + Math.cos(a) * 0.65)]) c++
  }
  return c
}

/** Does a basket at (x, z) cut any route in the 3.5 m window around it? */
function cuts(x, z, dist, clearance) {
  const W = 35
  const S = 2 * W + 1
  const cx = ix(x)
  const cz = ix(z)
  const open = (extra) => {
    const g = new Uint8Array(S * S)
    const all = [...chosen, ...extra]
    for (let v = 0; v < S; v++) {
      for (let u = 0; u < S; u++) {
        const X = cx + u - W
        const Z = cz + v - W
        if (X < 0 || Z < 0 || X >= N || Z >= N || Math.hypot(at(X), at(Z)) > 22.9) continue
        if (dist[Z * N + X] < clearance) continue
        if (all.some((c) => Math.hypot(at(X) - c.x, at(Z) - c.z) < RIM + clearance)) continue
        g[v * S + u] = 1
      }
    }
    return g
  }
  const label = (g) => {
    const l = new Int32Array(S * S)
    let count = 0
    for (let s = 0; s < g.length; s++) {
      if (!g[s] || l[s]) continue
      l[s] = ++count
      const queue = [s]
      while (queue.length) {
        const i = queue.pop()
        const u = i % S
        const next = [i - S, i + S]
        if (u > 0) next.push(i - 1)
        if (u < S - 1) next.push(i + 1)
        for (const k of next) {
          if (k < 0 || k >= g.length || !g[k] || l[k]) continue
          l[k] = count
          queue.push(k)
        }
      }
    }
    return l
  }
  const before = label(open([]))
  const after = label(open([{ x, z }]))
  const parts = new Map()
  for (let i = 0; i < after.length; i++) {
    if (!after[i]) continue
    const m = parts.get(before[i]) ?? new Map()
    m.set(after[i], (m.get(after[i]) ?? 0) + 1)
    parts.set(before[i], m)
  }
  for (const m of parts.values()) if ([...m.values()].filter((c) => c > 12).length > 1) return true
  return false
}

const candidates = []
for (let iz = 0; iz < N; iz += 1) {
  for (let ixx = 0; ixx < N; ixx += 1) {
    const x = at(ixx)
    const z = at(iz)
    const r = Math.hypot(x, z)
    const i = iz * N + ixx
    // Between the first and second ring walls: nothing beyond the third (r 18, owner 2026-11-29), and the
    // corridor between the second and third is the toner landing strip.
    if (r < 11.9 || r > 14.9) continue
    if (dBoth[i] < 0.33 || dSolid[i] > 0.48) continue
    if (dumps.some(([p, q]) => Math.hypot(x - p, z - q) < 1.9)) continue
    if (panels.some(([p, q]) => Math.hypot(x - p, z - q) < 2.2)) continue
    if (cables.some(([p, q]) => Math.hypot(x - p, z - q) < 0.5)) continue
    if (!walk[i] && dBoth[i] >= 0.35) continue // sealed pocket or the inside of a block
    if (openFront(x, z) < 8) continue // must be in view and reachable
    // How much is close around it: more reads as tucked into a corner.
    let hug = 0
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12
      if (dBoth[ix(z + Math.sin(a) * 0.55) * N + ix(x + Math.cos(a) * 0.55)] < 0.11) hug++
    }
    const deg = (Math.atan2(z, x) * 180) / Math.PI
    candidates.push({ x, z, r, deg, hug, slice: Math.floor(((deg - FIRST_EDGE_DEG + 360) % 360) / SLICE_DEG) })
  }
}
console.log(candidates.length, 'candidates')

const bad = new Set()
for (let slice = 0; slice < SLICES; slice++) {
  // Nearest the middle of the slice; then the most tucked-in spot.
  const middle = FIRST_EDGE_DEG + (slice + 0.5) * SLICE_DEG
  const offMiddle = (c) => Math.abs(((c.deg - middle + 540) % 360) - 180)
  const score = (c) => c.hug * 0.5 - offMiddle(c)
  const pool = candidates.filter((c) => c.slice === slice && !bad.has(c)).sort((p, q) => score(q) - score(p))
  const pick = pool.find((c) => {
    const no = cuts(c.x, c.z, dSolid, 0.35) || cuts(c.x, c.z, dBoth, 0.35) || cuts(c.x, c.z, dBoth, 0.6)
    if (no) bad.add(c)
    return !no
  })
  if (!pick) {
    console.log('no spot: slice', slice)
    continue
  }
  // Model front (label) faces the open side.
  let gx = 0
  let gz = 0
  for (let k = 0; k < 36; k++) {
    const a = (k * Math.PI) / 18
    const d = dBoth[ix(pick.z + Math.sin(a) * 0.5) * N + ix(pick.x + Math.cos(a) * 0.5)]
    gx += Math.cos(a) * Math.min(d, 1.2)
    gz += Math.sin(a) * Math.min(d, 1.2)
  }
  pick.yaw = ((Math.atan2(gx, gz) * 180) / Math.PI + 360) % 360
  chosen.push(pick)
}

const rows = chosen.map((c) => `  { x: ${c.x.toFixed(2)}, z: ${c.z.toFixed(2)}, yawDeg: ${c.yaw.toFixed(1)} }`)
writeFileSync(
  'src/config/basketLayout.ts',
  `// Generated by blender/place_baskets.mjs - do not edit by hand; rerun after the arena changes.
// Waste baskets, local to the rotating floor pivot (arena centre), metres; they stand on ARENA_FLOOR_Y.
export const ARENA_BASKETS = [
${rows.join(',\n')}
]
`
)
for (const c of chosen) console.log(rows[chosen.indexOf(c)], 'r', c.r.toFixed(1), 'angle', c.deg.toFixed(0), 'slice', c.slice, 'hug', c.hug)
