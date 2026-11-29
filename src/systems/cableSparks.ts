import {
  Entity,
  engine,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { longestTravelMs, SPARK_SPEED } from '../shared/cableTiming'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'
import { ARENA_FLOOR_Y, ARENA_PANELS } from '../config/arenaLayout'
import { CABLE_PATHS, CABLE_RADIUS } from '../config/cablePaths'
import { PANEL_CLAIM_RADIUS } from '../config/encounterConfig'

// Electrical sparks that run along the panel cables. While panels are lit, charge
// after charge runs from the printer to each lit panel, so players can find it
// (owner 2026-11-29). Once all are held it runs back, from the panels to the
// printer. One emitter per cable rides the rotating floor (child of the
// floor pivot) and follows the path exported from the Blender cable splines.
// Client only and cosmetic: during an activation it draws what the server timed
// (EncounterState.panelsLitAt and activationDoneAt), so every client sees the
// same; the server decides when the stage starts.

/** Emitter height above the cable's centre line, so sparks clear its top. */
const SPARK_LIFT = CABLE_RADIUS + 0.03
// Six of these and six on the panels share the scene's 1,000 particles: ~45 and ~35 alive each.
const SPARK_RATE = 130
const SPARK_LIFETIME = 0.35
const SPARK_MAX_PARTICLES = 80

/** Charge from the printer to a lit panel, m/s: quicker than the way back, so the panel is found sooner. PROVISIONAL */
const CHARGE_SPEED = 13
/** Pause between one charge arriving and the next leaving the printer, seconds. */
const CHARGE_GAP_S = 0.2
/** Once the first charge arrives, the panel crackles until the charging ends. */
const PANEL_RATE = 100
const PANEL_MAX_PARTICLES = 50
const PANEL_SPARK_HEIGHT = 0.15
/** A jump longer than this (a new charge) moves the emitter unlit for a frame, so no sparks are left in between. */
const JUMP_M = 4

type Cable = {
  points: Vector3[]
  /** Path length up to each point. */
  at: number[]
  length: number
  emitter: Entity
  /** Crackles on the panel itself while it is being charged. */
  panelEmitter: Entity
  /** Distance from the panel where the emitter was last placed. */
  distance: number
  segment: number
}

const cables: Cable[] = []

/** Moves the emitter to this distance along the cable, measured from the panel. */
function place(c: Cable, d: number): void {
  c.distance = d
  while (c.segment < c.points.length - 2 && c.at[c.segment + 1] < d) c.segment++
  while (c.segment > 0 && c.at[c.segment] > d) c.segment--
  const i = c.segment
  const span = c.at[i + 1] - c.at[i]
  const t = span > 0 ? Math.min(1, (d - c.at[i]) / span) : 1
  const p = Vector3.lerp(c.points[i], c.points[i + 1], t)
  p.y += SPARK_LIFT
  Transform.getMutable(c.emitter).position = p
}

function setEmitting(e: Entity, on: boolean): void {
  if (ParticleSystem.get(e).active !== on) ParticleSystem.getMutable(e).active = on
}

/** Sparks at this distance from the panel, or none. */
function showSpark(c: Cable, d: number | undefined): void {
  if (d === undefined) {
    // Live sparks fade out on their own.
    setEmitting(c.emitter, false)
    return
  }
  const jumped = Math.abs(d - c.distance) > JUMP_M
  place(c, d)
  setEmitting(c.emitter, !jumped)
}

/** Printer -> panel, over and over, from when the panel lit. */
function chargeDistance(c: Cable, elapsedS: number): number | undefined {
  const run = c.length / CHARGE_SPEED
  const t = elapsedS % (run + CHARGE_GAP_S)
  return t < run ? c.length - t * CHARGE_SPEED : undefined
}

export function setupCableSparks(floorPivot: Entity): void {
  for (const flat of CABLE_PATHS) {
    const points: Vector3[] = []
    const at: number[] = []
    let length = 0
    for (let k = 0; k < flat.length; k += 3) {
      const p = Vector3.create(flat[k], flat[k + 1], flat[k + 2])
      if (points.length) length += Vector3.distance(points[points.length - 1], p)
      points.push(p)
      at.push(length)
    }
    const panel = ARENA_PANELS[cables.length]
    cables.push({
      points,
      at,
      length,
      emitter: sparkEmitter(floorPivot, points[0], SPARK_RATE, SPARK_MAX_PARTICLES, 0.05),
      panelEmitter: sparkEmitter(
        floorPivot,
        Vector3.create(panel.x, ARENA_FLOOR_Y + PANEL_SPARK_HEIGHT, panel.z),
        PANEL_RATE,
        PANEL_MAX_PARTICLES,
        PANEL_CLAIM_RADIUS * 0.6
      ),
      distance: 0,
      segment: 0
    })
  }

  engine.addSystem(() => {
    const e = currentEncounter()
    const active = e?.phase === 'activation' ? e : undefined
    const now = serverNow()
    const doneAt = Number(active?.activationDoneAt ?? 0)
    const litAt = Number(active?.panelsLitAt ?? 0)
    // Every lit panel held: the electricity leaves them all together, and the
    // last to arrive (the longest cable) does so as the server starts the stage.
    const surgeAt = doneAt > 0 ? doneAt - longestTravelMs(active?.panelsMask ?? 0) : 0
    cables.forEach((c, i) => {
      const bit = 1 << i
      let spark: number | undefined
      let crackle = false
      if (active && doneAt > 0) {
        const d = (Math.max(0, now - surgeAt) / 1000) * SPARK_SPEED
        if (active.panelsMask & bit && d < c.length) spark = d
      } else if (active && litAt > 0 && active.panelsLitMask & bit) {
        // Held panels too: the charging goes on until every lit panel is held.
        const elapsedS = Math.max(0, now - litAt) / 1000
        spark = chargeDistance(c, elapsedS)
        crackle = elapsedS >= c.length / CHARGE_SPEED
      }
      showSpark(c, spark)
      setEmitting(c.panelEmitter, crackle)
    })
  })
}

function sparkEmitter(parent: Entity, position: Vector3, rate: number, maxParticles: number, radius: number): Entity {
  const emitter = engine.addEntity()
  // The cone shape points along local forward; turn it to spray upwards.
  Transform.create(emitter, {
    parent,
    position,
    rotation: Quaternion.fromEulerDegrees(-90, 0, 0)
  })
  ParticleSystem.create(emitter, {
    active: false,
    loop: true,
    rate,
    lifetime: SPARK_LIFETIME,
    maxParticles,
    // World space: sparks stay behind as the emitter races on, making a trail.
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Cone({ angle: 70, radius }),
    initialVelocitySpeed: { start: 0.3, end: 1.8 },
    gravity: 0.6,
    // Jagged little arcs, flickering between frames.
    texture: { src: 'assets/images/cable-spark-sheet.png' },
    spriteSheet: { tilesX: 4, tilesY: 2, framesPerSecond: 24 },
    initialSize: { start: 0.25, end: 0.7 },
    sizeOverTime: { start: 1, end: 0.3 },
    initialColor: { start: Color4.create(0.2, 0.65, 1, 1), end: Color4.create(0.75, 0.95, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.2, 0.45, 1, 0) },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    billboard: true
  })
  return emitter
}
