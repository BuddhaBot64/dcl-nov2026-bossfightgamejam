import { Entity, engine, Physics, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { CLEAR_CELL, CLEAR_ROWS, CLEAR_SIZE } from '../config/clearFloor'
import { ARENA_CENTER, ATTACK_CONFIG, RING_WALLS, TONER_ZONE_RADIUS } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { currentFloorAngle, floorToWorld } from '../shared/arenaFloor'
import { encounterRoom, TonerBlastState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { setMazeSolid } from './arenaEnvironment'
import { setBasketsSolid } from './baskets'
import { box, yawToward } from './attackShapes'
import { currentEncounter } from './encounterClient'
import { healthView, pinPlayer, reportDamage, unpinPlayer } from './health'

// Toner Blast from the purple circle (owner request 2026-11-29): when any
// player is inside the circle (not drawn) during a stage, the server fires a
// wave from the printer. Everyone inside that it reaches is launched through
// the air, through the maze walls, with controls off until they land. It runs
// on top of the scheduled attacks. The toner ring is shared with attacks.ts.

const TONER_SEGMENTS = 32
const TONER_COLOR = Color4.create(0.25, 0.05, 0.45, 1)
/** How often a client inside the circle repeats its report (the server ignores extras). */
const REPORT_MS = 250

/** A launch never counts as landed before this, and is ended after the second whatever happens. */
const FLIGHT_MIN_MS = 250
const FLIGHT_MAX_MS = 3_000
/** Feet this close to the standing height, and no longer moving vertically, for this long = landed. */
const LANDED_HEIGHT = 0.15
const LANDED_MS = 80
/** How far from where they came down to look for clear floor (nobody may be left inside a wall or desk). */
const CLEAR_SEARCH_M = 3
const FLOOR_Y = ARENA_Y + 0.25
/** Metres flown outward per unit of outward impulse, at launchUp 7.5 (measured in Explorer: 33 -> 16 m). */
const FLIGHT_PER_IMPULSE = 0.485
/** Landing areas less player clearance: the corridor between the second and third ring walls, and outside the third. */
const LAND_CORRIDOR = { minR: RING_WALLS[1] + 0.4, maxR: RING_WALLS[2] - 0.4 }
const LAND_OUTSIDE = { minR: RING_WALLS[2] + 0.4, maxR: 22.5 }

// ---- toner wave (also used by the scheduled Toner Blast in attacks.ts) ----

export function createTonerRing(): Entity[] {
  return Array.from({ length: TONER_SEGMENTS }, () =>
    box(Vector3.create(ARENA_CENTER.x, -5, ARENA_CENTER.z), Vector3.Zero(), Quaternion.Identity(), TONER_COLOR, 1.5))
}

export function placeTonerRing(ring: Entity[], radius: number): void {
  ring.forEach((e, i) => {
    const a = (i / TONER_SEGMENTS) * Math.PI * 2
    const t = Transform.getMutable(e)
    t.position = Vector3.create(ARENA_CENTER.x + Math.cos(a) * radius, ARENA_Y + 0.6, ARENA_CENTER.z + Math.sin(a) * radius)
    t.rotation = yawToward(a + Math.PI / 2)
    t.scale = Vector3.create((Math.PI * 2 * radius) / TONER_SEGMENTS + 0.1, 1.1, 0.35)
  })
}

// ---- launch ----

type Flight = { startedAt: number; from: Vector3; apex: number; lowSince: number; area: { minR: number; maxR: number } }
let flight: Flight | null = null

/** True while the local player is in the air from a blast. */
export function isLaunched(): boolean {
  return flight !== null
}

/** Throw the local player outward, through the maze walls, to come down at landRadius. */
export function launchPlayer(landRadius: number, source: 'toner' | 'tonerBlast'): void {
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (flight || !p) return
  const a = Math.atan2(p.z - ARENA_CENTER.z, p.x - ARENA_CENTER.x)
  const { launchUp } = ATTACK_CONFIG.tonerBlast
  const launchOut = (landRadius - Math.hypot(p.x - ARENA_CENTER.x, p.z - ARENA_CENTER.z)) / FLIGHT_PER_IMPULSE
  flight = { startedAt: Date.now(), from: Vector3.create(p.x, p.y, p.z), apex: p.y, lowSince: 0, area: landRadius < RING_WALLS[2] ? LAND_CORRIDOR : LAND_OUTSIDE }
  setMazeSolid(false)
  setBasketsSolid(false)
  pinPlayer(FLIGHT_MAX_MS)
  Physics.applyImpulseToPlayer(Vector3.create(Math.cos(a) * launchOut, launchUp, Math.sin(a) * launchOut))
  reportDamage(source)
  console.log(`[CLIENT] hit by ${source}: launched to r ${landRadius.toFixed(1)}`)
}

/** Nearest clear floor spot in the landing area to a world point: not inside a wall or furniture, and possible to walk out of. */
function nearestClearSpot(x: number, z: number, area: { minR: number; maxR: number }): { x: number; z: number } {
  const angle = currentFloorAngle()
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const dx = x - ARENA_CENTER.x
  const dz = z - ARENA_CENTER.z
  const half = (CLEAR_SIZE - 1) / 2
  const u = (dx * c + dz * s) / CLEAR_CELL + half
  const v = (-dx * s + dz * c) / CLEAR_CELL + half
  const reach = Math.ceil(CLEAR_SEARCH_M / CLEAR_CELL)
  let best = Infinity
  let bx = u
  let bz = v
  for (let row = Math.max(0, Math.round(v) - reach); row <= Math.min(CLEAR_SIZE - 1, Math.round(v) + reach); row++) {
    for (let col = Math.max(0, Math.round(u) - reach); col <= Math.min(CLEAR_SIZE - 1, Math.round(u) + reach); col++) {
      if (!((parseInt(CLEAR_ROWS[row][col >> 2], 16) >> (col & 3)) & 1)) continue
      const r = Math.hypot(col - half, row - half) * CLEAR_CELL
      if (r < area.minR || r > area.maxR) continue
      const d = Math.hypot(col - u, row - v)
      if (d >= best) continue
      best = d
      bx = col
      bz = row
    }
  }
  return floorToWorld({ x: (bx - half) * CLEAR_CELL, z: (bz - half) * CLEAR_CELL }, angle)
}

/** Each frame in the air: on landing, make the maze solid again and give the controls back. */
function updateFlight(): void {
  if (!flight) return
  const now = Date.now()
  const elapsed = now - flight.startedAt
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (p) {
    flight.apex = Math.max(flight.apex, p.y)
    if (p.y > FLOOR_Y + LANDED_HEIGHT || elapsed < FLIGHT_MIN_MS) flight.lowSince = now
  }
  const landed = now - flight.lowSince >= LANDED_MS
  if (p && !landed && elapsed < FLIGHT_MAX_MS) return
  if (p) {
    const spot = nearestClearSpot(p.x, p.z, flight.area)
    const off = Math.hypot(spot.x - p.x, spot.z - p.z)
    if (isOnArenaLevel(p.y, 3) && off > CLEAR_CELL) void movePlayerTo({ newRelativePosition: Vector3.create(spot.x, FLOOR_Y + 0.15, spot.z) })
    const r = (q: Vector3) => Math.hypot(q.x - ARENA_CENTER.x, q.z - ARENA_CENTER.z).toFixed(1)
    console.log(`[CLIENT] toner launch landed after ${elapsed} ms: r ${r(flight.from)} -> ${r(p)}, apex ${flight.apex.toFixed(2)} m, moved ${off.toFixed(2)} m to clear floor`)
  }
  flight = null
  setMazeSolid(true)
  setBasketsSolid(true)
  unpinPlayer()
}

// ---- blast from the purple circle ----

function blastState() {
  for (const [, s] of engine.getEntitiesWith(TonerBlastState)) return s
  return undefined
}

/** True from a blast's warning until its wave reaches the circle (drives the printer screen). */
export function tonerBlastActive(now = serverNow()): boolean {
  const s = blastState()
  return !!s && currentEncounter()?.phase === 'stage' && now >= Number(s.telegraphAt) && now <= Number(s.endsAt)
}

export function setupTonerBlast(): void {
  let ring: Entity[] = []
  let ringSeq = -1 // blast this ring belongs to
  let hitSeq = -1 // last blast that hit this player
  let lastReport = 0

  engine.addSystem(() => {
    updateFlight()
    const now = serverNow()
    const s = blastState()
    const blasting = tonerBlastActive(now)

    if (ring.length && (!blasting || s!.seq !== ringSeq)) {
      for (const e of ring) engine.removeEntity(e)
      ring = []
    }
    if (currentEncounter()?.phase !== 'stage') return

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const distance = player ? Math.hypot(player.x - ARENA_CENTER.x, player.z - ARENA_CENTER.z) : Infinity
    const health = healthView()
    const inside = !!player && isOnArenaLevel(player.y, 3) && distance < TONER_ZONE_RADIUS && !isLaunched() &&
      !!health && health.knockedOutMs === 0 && !health.invulnerable

    if (inside && !blasting && isStateSyncronized() && Date.now() - lastReport >= REPORT_MS) {
      lastReport = Date.now()
      encounterRoom.send('enterTonerZone', {})
    }

    if (!blasting || !s || now < Number(s.executeAt)) return
    const tn = ATTACK_CONFIG.toner
    const ringR = Math.min(TONER_ZONE_RADIUS, tn.startR + ((now - Number(s.executeAt)) / 1000) * ATTACK_CONFIG.tonerBlast.waveSpeed)
    if (!ring.length) {
      ring = createTonerRing()
      ringSeq = s.seq
    }
    placeTonerRing(ring, ringR)
    // Closer than the wave's start (hugging the printer) counts as caught too.
    if (hitSeq !== s.seq && inside && Math.abs(Math.max(distance, tn.startR) - ringR) < tn.thickness) {
      hitSeq = s.seq
      launchPlayer(ATTACK_CONFIG.tonerBlast.landRadius, 'tonerBlast')
    }
  })
}
