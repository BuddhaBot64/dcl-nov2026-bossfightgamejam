import { engine, Entity } from '@dcl/sdk/ecs'
import { EncounterState } from './encounterSchemas'

// Rotating floor and fire-wall timing, shared by clients and the server. The
// server writes each assembly's angle and speed into EncounterState whenever
// the phase changes (Stage 1 still, Stage 2 slow, Stage 3 faster, stopped during
// activation and results); everyone extrapolates from that, so every peer
// agrees on where floor-mounted pieces and the walls are.

export const ARENA_CENTER_X = 24
export const ARENA_CENTER_Z = 24
const TWO_PI = Math.PI * 2

let stateEntity: Entity | undefined
function state() {
  if (stateEntity === undefined || !EncounterState.has(stateEntity)) {
    stateEntity = undefined
    for (const [entity] of engine.getEntitiesWith(EncounterState)) {
      stateEntity = entity
      break
    }
  }
  return stateEntity === undefined ? undefined : EncounterState.get(stateEntity)
}

function extrapolate(angle0: number, speed: number, since: number, now: number): number {
  if (speed === 0) return angle0
  return angle0 + (speed * (now - since)) / 1000
}

/** Floor angle in radians; positive = anticlockwise seen from above. */
export function currentFloorAngle(now = Date.now()): number {
  const s = state()
  return s ? extrapolate(s.floorAngle0, s.floorSpeed, Number(s.motionSince), now) : 0
}

/** Floor angular speed now, rad/s (anticlockwise positive). */
export function currentFloorSpeed(): number {
  return state()?.floorSpeed ?? 0
}

/** Fire-wall assembly angle in radians, same sign convention (the walls turn clockwise, so it decreases). */
export function currentWallAngle(now = Date.now()): number {
  const s = state()
  return s ? extrapolate(s.wallAngle0, s.wallSpeed, Number(s.motionSince), now) : 0
}

/** Fire walls exist from Stage 2 and stay (stopped) through the following activation (GDD §8, §9). */
export function fireWallsActive(): boolean {
  const s = state()
  return !!s && s.stage >= 2 && (s.phase === 'stage' || s.phase === 'activation')
}

/** Wraps an angle into [0, 2π) so stored angles never grow large. */
export function wrapAngle(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI
}

/** World x/z of a point given in floor-pivot-local coordinates. */
export function floorToWorld(local: { x: number; z: number }, angle = currentFloorAngle()): { x: number; z: number } {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: ARENA_CENTER_X + local.x * c - local.z * s, z: ARENA_CENTER_Z + local.x * s + local.z * c }
}

/** How far the server's copy of a player position may trail the real one. */
const POSITION_LAG_SECONDS = 1

/**
 * Distance from a world position to a floor-mounted spot. The server's copy of
 * a player position lags, and the floor keeps turning meanwhile, so the spot is
 * also checked where it was POSITION_LAG_SECONDS ago and the nearer one counts.
 */
export function distanceToFloorSpot(pos: { x: number; z: number }, spot: { x: number; z: number }): number {
  const now = Date.now()
  let best = Infinity
  for (const angle of [currentFloorAngle(now), currentFloorAngle(now - POSITION_LAG_SECONDS * 1000)]) {
    const w = floorToWorld(spot, angle)
    best = Math.min(best, Math.hypot(pos.x - w.x, pos.z - w.z))
  }
  return best
}
