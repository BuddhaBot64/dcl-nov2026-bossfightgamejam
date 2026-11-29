import { engine, Entity } from '@dcl/sdk/ecs'
import { EncounterState } from './encounterSchemas'
import { serverNow } from './serverHeartbeat'

// Rotating floor timing, shared by clients and the server. The server anchors
// the floor's motion in EncounterState (angle + speed at a moment, a target
// speed, and a constant acceleration toward it) whenever the target changes;
// every peer extrapolates from that on the server clock, so everyone agrees on
// where floor-mounted pieces are, including while the floor slows down or
// speeds up around an activation phase.

export const ARENA_CENTER_X = 24
export const ARENA_CENTER_Z = 24
/** TEST ONLY: hold the floor (and fire walls) still so panels stay put for photos. Must be false in normal play. */
const DEBUG_FLOOR_HALTED = false
/**
 * Floor speed per stage, rad/s anticlockwise (GDD §8.4 / §9): Stage 1 still,
 * Stage 2 slow (0.12, the owner-approved trial speed), Stage 3 faster (0.16, PROVISIONAL).
 * The fire walls follow the floor, so they turn at the same rate the other way.
 */
export const STAGE_FLOOR_SPEEDS: number[] = DEBUG_FLOOR_HALTED ? [0, 0, 0] : [0, 0.12, 0.16]
export function floorSpeedForStage(stage: number): number {
  return STAGE_FLOOR_SPEEDS[Math.min(Math.max(stage, 1), STAGE_FLOOR_SPEEDS.length) - 1]
}
/** Fire walls exist from Stage 2 on (GDD §8.1); Stage 1 has none. */
const FIRE_WALLS_FROM_STAGE = 2
/** How quickly the floor slows to a stop / gets back up to speed, rad/s². PROVISIONAL (0.12 rad/s in 3 s). */
export const FLOOR_ACCELERATION = 0.04
const TWO_PI = Math.PI * 2

/** accel: rad/s² used for this ramp (normal stops/starts use FLOOR_ACCELERATION, Stage 3 reversals are faster). */
export type FloorMotion = { angle0: number; speed0: number; target: number; accel: number; since: number }

let stateEntity: Entity | undefined
function motion(): FloorMotion | undefined {
  if (stateEntity === undefined || !EncounterState.has(stateEntity)) {
    stateEntity = undefined
    for (const [entity] of engine.getEntitiesWith(EncounterState)) {
      stateEntity = entity
      break
    }
  }
  if (stateEntity === undefined) return undefined
  const s = EncounterState.get(stateEntity)
  return { angle0: s.floorAngle0, speed0: s.floorSpeed0, target: s.floorTarget, accel: s.floorAccel || FLOOR_ACCELERATION, since: Number(s.floorSince) }
}

/**
 * Should the fire walls be up? Only while a stage is being played: they hide
 * under the arena during activation (owner request 2026-11-28), and for results
 * and resets. This matches the server, which only counts damage during a stage.
 */
export function fireWallsWanted(): boolean {
  if (motion() === undefined || stateEntity === undefined) return false
  const s = EncounterState.get(stateEntity)
  return s.phase === 'stage' && s.stage >= FIRE_WALLS_FROM_STAGE
}

/** Fire walls rise out of the floor over this long when Stage 2/3 starts or resumes, and sink for activation, results and resets. PROVISIONAL */
export const FIRE_WALL_RISE_MS = 1_500
export const FIRE_WALL_COUNT = 3

/** World angle (radians) of fire wall i: the walls turn against the floor. */
export function fireWallAngle(i: number, floorAngle: number): number {
  return (i * TWO_PI) / FIRE_WALL_COUNT - floorAngle
}

/** Signed angle (radians) from a floor-mounted piece at floor-local `localAngle` to its nearest fire wall. */
export function fireWallPhase(localAngle: number, floorAngle: number): number {
  const gap = TWO_PI / FIRE_WALL_COUNT
  const a = fireWallAngle(0, floorAngle) - (localAngle + floorAngle)
  return a - gap * Math.round(a / gap)
}

/** Seconds the floor needs to go from its anchored speed to its target. */
function rampSeconds(m: FloorMotion): number {
  return Math.abs(m.target - m.speed0) / m.accel
}

/** Floor angle (radians, anticlockwise positive) and speed at server time `now`. */
export function floorStateAt(m: FloorMotion, now: number): { angle: number; speed: number } {
  const t = Math.max(0, (now - m.since) / 1000)
  const ramp = rampSeconds(m)
  const accel = m.target >= m.speed0 ? m.accel : -m.accel
  if (t < ramp) return { angle: m.angle0 + m.speed0 * t + 0.5 * accel * t * t, speed: m.speed0 + accel * t }
  const rampAngle = m.speed0 * ramp + 0.5 * accel * ramp * ramp
  return { angle: m.angle0 + rampAngle + m.target * (t - ramp), speed: m.target }
}

/** Server time at which the floor reaches its target speed. */
export function floorSettlesAt(m: FloorMotion): number {
  return m.since + Math.ceil(rampSeconds(m) * 1000)
}

/** The motion to store when the floor should now head for `target` (at `accel`), starting from where it is. A target of the opposite sign is one continuous ramp: slow down, stop, speed up the other way. */
export function reanchorFloor(current: FloorMotion | undefined, target: number, now: number, accel = FLOOR_ACCELERATION): FloorMotion {
  const { angle, speed } = current ? floorStateAt(current, now) : { angle: 0, speed: 0 }
  return { angle0: ((angle % TWO_PI) + TWO_PI) % TWO_PI, speed0: speed, target, accel, since: now }
}

/** True while the floor is in a Stage 3 reversal ramp (faster than a normal stop/start). */
export function floorReversingNow(now = serverNow()): boolean {
  const m = motion()
  return !!m && m.accel > FLOOR_ACCELERATION && now < floorSettlesAt(m)
}

/** Floor angle in radians; positive = anticlockwise seen from above. */
export function currentFloorAngle(now = serverNow()): number {
  const m = motion()
  return m ? floorStateAt(m, now).angle : 0
}

/** Floor angular speed now, rad/s (anticlockwise positive). */
export function currentFloorSpeed(): number {
  const m = motion()
  return m ? floorStateAt(m, serverNow()).speed : 0
}

/** World x/z of a point given in floor-pivot-local coordinates. */
export function floorToWorld(local: { x: number; z: number }, angle = currentFloorAngle()): { x: number; z: number } {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: ARENA_CENTER_X + local.x * c - local.z * s, z: ARENA_CENTER_Z + local.x * s + local.z * c }
}

/** How far the server's copy of a player position may trail the real one. */
const POSITION_LAG_MS = 1000

/**
 * Distance from a world position to a floor-mounted spot. The server's copy of
 * a player position lags, and the floor keeps turning meanwhile, so the spot is
 * also checked where it was POSITION_LAG_MS ago and the nearer one counts.
 */
export function distanceToFloorSpot(pos: { x: number; z: number }, spot: { x: number; z: number }): number {
  const now = serverNow()
  let best = Infinity
  for (const angle of [currentFloorAngle(now), currentFloorAngle(now - POSITION_LAG_MS)]) {
    const w = floorToWorld(spot, angle)
    best = Math.min(best, Math.hypot(pos.x - w.x, pos.z - w.z))
  }
  return best
}
