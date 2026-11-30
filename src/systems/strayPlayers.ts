import { engine, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER } from '../config/encounterConfig'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { loungeSpot } from './lounge'
import { LOUNGE_FLOOR_Y } from './loungeRoom'

// Anyone in neither the arena nor the lounge (on the street, on a roof, off the
// edge of the scene, still falling) goes back to the lounge, fighters included
// (owner rule 2026-11-30).

/** Inside the perimeter wall: its inner face is at 23.2 m, and outside it a player's centre is at least 23.6 m out. */
const ARENA_RADIUS = 23.5
/** Feet height over ARENA_Y: higher is on top of the invisible ceiling (3.8-4 m). A toner launch peaks at 1.8 m. */
const ARENA_HEIGHT = 3.7
/** The lounge room is x 12-36, z 24-47.5 with an invisible lid at 5 m (loungeRoom.ts) that keeps feet under 3.4 m; a little more sideways, for players pressed against its walls. */
const LOUNGE = { minX: 11.5, maxX: 36.5, minZ: 23.5, maxZ: 48, below: 1, above: 3.8 }
/** Outside for this long counts, so a teleport's own moments don't. */
const OUTSIDE_MS = 500
/** This close to the edge of the scene there is no wait: the Explorer refuses to move a player who has left the scene. */
const EDGE = { min: -16, max: 64, margin: 5 }
/** Time for the move to arrive before it is tried again. */
const RETRY_MS = 1_500

function isInside(p: Vector3): boolean {
  if (isOnArenaLevel(p.y, ARENA_HEIGHT) && Math.hypot(p.x - ARENA_CENTER.x, p.z - ARENA_CENTER.z) < ARENA_RADIUS) return true
  const up = p.y - LOUNGE_FLOOR_Y
  return p.x > LOUNGE.minX && p.x < LOUNGE.maxX && p.z > LOUNGE.minZ && p.z < LOUNGE.maxZ && up > -LOUNGE.below && up < LOUNGE.above
}

export function setupStrayPlayers(): void {
  let outsideSince = 0
  engine.addSystem(() => {
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    const now = Date.now()
    if (!p || isInside(p)) {
      outsideSince = 0
      return
    }
    if (outsideSince === 0) outsideSince = now
    const toEdge = Math.min(p.x - EDGE.min, EDGE.max - p.x, p.z - EDGE.min, EDGE.max - p.z)
    if (now - outsideSince < (toEdge < EDGE.margin ? 0 : OUTSIDE_MS)) return
    console.log(`[CLIENT] outside the arena and lounge at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}): back to the lounge`)
    outsideSince = now + RETRY_MS
    void movePlayerTo({ newRelativePosition: loungeSpot(), cameraTarget: Vector3.create(ARENA_CENTER.x, LOUNGE_FLOOR_Y + 0.5, ARENA_CENTER.z) })
  })
}
