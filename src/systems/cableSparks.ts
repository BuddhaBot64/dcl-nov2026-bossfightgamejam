import {
  Entity,
  engine,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { SPARK_SPEED } from '../shared/cableTiming'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'
import { CABLE_PATHS, CABLE_RADIUS } from '../config/cablePaths'

// Electrical sparks that run along the panel cables, from each activation panel
// to the printer. One emitter per cable rides the rotating floor (child of the
// floor pivot) and follows the path exported from the Blender cable splines.
// Client only and cosmetic: during an activation it draws what the server timed
// (EncounterState.panelsHeldSince); the server decides when the stage starts.

/** Emitter height above the cable's centre line, so sparks clear its top. */
const SPARK_LIFT = CABLE_RADIUS + 0.03
// Six emitters share the scene's 1,000 particle budget: ~45 alive each.
const SPARK_RATE = 130
const SPARK_LIFETIME = 0.35
const SPARK_MAX_PARTICLES = 80

/** since: server time the electricity left its panel. */
type Run = { distance: number; since: number }
type Cable = {
  points: Vector3[]
  /** Path length up to each point. */
  at: number[]
  length: number
  emitter: Entity
  run?: Run
  /** panelsHeldSince value already shown for this cable (0 = panel not held). */
  heldSince: number
  /** Segment the run is on; only moves forward, so each frame is cheap. */
  segment: number
}

const cables: Cable[] = []

/** Starts / cancels the cable's run when its panel is stepped on / released. */
function followPanel(c: Cable, heldSince: number): void {
  if (heldSince === c.heldSince) return
  c.heldSince = heldSince
  if (heldSince > 0) {
    c.run = { distance: 0, since: heldSince }
    c.segment = 0
    place(c)
  } else if (c.run) {
    setEmitting(c, false)
    c.run = undefined
  }
}

/** Moves the emitter to the run's current distance along the cable. */
function place(c: Cable): void {
  const d = c.run ? c.run.distance : 0
  while (c.segment < c.points.length - 2 && c.at[c.segment + 1] < d) c.segment++
  const i = c.segment
  const span = c.at[i + 1] - c.at[i]
  const t = span > 0 ? Math.min(1, (d - c.at[i]) / span) : 1
  const p = Vector3.lerp(c.points[i], c.points[i + 1], t)
  p.y += SPARK_LIFT
  Transform.getMutable(c.emitter).position = p
}

function setEmitting(c: Cable, on: boolean): void {
  if (ParticleSystem.get(c.emitter).active !== on) ParticleSystem.getMutable(c.emitter).active = on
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
    const emitter = engine.addEntity()
    // The cone shape points along local forward; turn it to spray upwards.
    Transform.create(emitter, {
      parent: floorPivot,
      position: points[0],
      rotation: Quaternion.fromEulerDegrees(-90, 0, 0)
    })
    ParticleSystem.create(emitter, {
      active: false,
      loop: true,
      rate: SPARK_RATE,
      lifetime: SPARK_LIFETIME,
      maxParticles: SPARK_MAX_PARTICLES,
      // World space: sparks stay behind as the emitter races on, making a trail.
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      shape: ParticleSystem.Shape.Cone({ angle: 70, radius: 0.05 }),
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
    cables.push({ points, at, length, emitter, heldSince: 0, segment: 0 })
  }

  engine.addSystem(() => {
    const e = currentEncounter()
    const held = e?.phase === 'activation' ? e.panelsHeldSince : undefined
    cables.forEach((c, i) => followPanel(c, Number(held?.[i] ?? 0)))
    for (const c of cables) {
      const run = c.run
      if (!run) continue
      setEmitting(c, true)
      // Runs follow the server clock, so every client sees the same
      // spark and it arrives as the server starts the stage.
      run.distance = Math.max(run.distance, ((serverNow() - run.since) / 1000) * SPARK_SPEED)
      if (run.distance < c.length) {
        place(c)
        continue
      }
      // Reached the printer: stop emitting; live sparks fade out on their own.
      setEmitting(c, false)
      c.run = undefined
    }
  })
}
