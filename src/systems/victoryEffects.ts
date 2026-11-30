import { Entity, engine, ParticleSystem, PBParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { partyCenter } from './victoryCamera'
import { VICTORY, victoryMs } from './victoryTimeline'

// Particles of the victory sequence: smoke and sparks while the printer melts
// down, then the blow, a geyser of paper and confetti.
// Emitters only exist while they are needed. Peak about 900 of the scene's
// 1,000 live particles; the fight's own emitters are off by then.

const FIRE_PUFF = { src: 'assets/images/fire-puff.png' }
const SPARKS = { src: 'assets/images/cable-spark-sheet.png' }
const UP = Quaternion.fromEulerDegrees(-90, 0, 0)
/** Up, leaning north: away from the camera, so no page flies into it. */
const UP_AND_AWAY = Quaternion.fromEulerDegrees(-74, 0, 0)
const DOWN = Quaternion.fromEulerDegrees(90, 0, 0)
const WHITE = Color4.White()
const CLEAR = Color4.create(1, 1, 1, 0)

/** Over the printer's body, and where the paper comes out. */
const PRINTER_TOP = Vector3.create(ARENA_CENTER.x, ARENA_Y + 4, ARENA_CENTER.z)
/** Just under the lounge floor. */
const CONFETTI_Y = ARENA_Y + 10.5
const CONFETTI_SPAN = 28

/** Over what the local player's camera shows: between the printer and them. Local visuals, so each player gets their own. */
function confettiSpot(): Vector3 {
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  const c = partyCenter(p && isOnArenaLevel(p.y) ? p : undefined)
  return Vector3.create(c.x, CONFETTI_Y, c.z)
}

type Effect = {
  from: number
  /** Emits until here; the last particles live on to `until`. */
  emitUntil: number
  until: number
  position: Vector3 | (() => Vector3)
  rotation: Quaternion
  system: Partial<PBParticleSystem>
}

function confetti(a: Color4, b: Color4, spin: Quaternion): Effect {
  return {
    from: VICTORY.partyAt,
    emitUntil: VICTORY.confettiEndsAt,
    until: VICTORY.confettiEndsAt + 5_000,
    position: confettiSpot,
    rotation: DOWN,
    system: {
      rate: 65,
      maxParticles: 280,
      lifetime: 4.2,
      initialSize: { start: 0.3, end: 0.55 },
      initialVelocitySpeed: { start: 2, end: 3.2 },
      initialColor: { start: a, end: b },
      billboard: false,
      rotationOverTime: spin,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      // Turned to point down: x, depth, height.
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(CONFETTI_SPAN, CONFETTI_SPAN, 1.5) })
    }
  }
}

const EFFECTS: Effect[] = [
  {
    // Black smoke, gone before the last words.
    from: VICTORY.meltdownAt,
    emitUntil: VICTORY.blowAt - 300,
    until: VICTORY.blowAt + 1_500,
    position: PRINTER_TOP,
    rotation: UP,
    system: {
      rate: 45,
      maxParticles: 100,
      lifetime: 1.6,
      texture: FIRE_PUFF,
      initialSize: { start: 1.2, end: 2 },
      sizeOverTime: { start: 0.6, end: 2 },
      initialVelocitySpeed: { start: 1.5, end: 3 },
      initialColor: { start: Color4.create(0.05, 0.05, 0.06, 0.8), end: Color4.create(0.16, 0.16, 0.17, 0.8) },
      colorOverTime: { start: WHITE, end: CLEAR },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(3.5, 2, 0.5) })
    }
  },
  {
    // Short circuits.
    from: VICTORY.meltdownAt,
    emitUntil: VICTORY.calmAt + 600,
    until: VICTORY.calmAt + 2_000,
    position: Vector3.create(PRINTER_TOP.x, PRINTER_TOP.y - 1, PRINTER_TOP.z),
    rotation: UP,
    system: {
      rate: 160,
      maxParticles: 120,
      lifetime: 0.6,
      texture: SPARKS,
      spriteSheet: { tilesX: 4, tilesY: 2, framesPerSecond: 24 },
      initialSize: { start: 0.6, end: 1.3 },
      sizeOverTime: { start: 1, end: 0.3 },
      initialVelocitySpeed: { start: 2, end: 6 },
      gravity: 0.8,
      initialColor: { start: Color4.create(1, 0.75, 0.25, 1), end: Color4.create(0.75, 0.95, 1, 1) },
      colorOverTime: { start: WHITE, end: CLEAR },
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      shape: ParticleSystem.Shape.Cone({ angle: 75, radius: 2 })
    }
  },
  {
    // The blow: one fireball.
    from: VICTORY.blowAt,
    emitUntil: VICTORY.blowAt + 2_000,
    until: VICTORY.blowAt + 2_000,
    position: PRINTER_TOP,
    rotation: UP,
    system: {
      rate: 0,
      loop: false,
      bursts: { values: [{ time: 0, count: 55, cycles: 1, interval: 0.01, probability: 1 }] },
      maxParticles: 55,
      lifetime: 0.9,
      texture: FIRE_PUFF,
      initialSize: { start: 2.5, end: 4.5 },
      sizeOverTime: { start: 0.5, end: 1.6 },
      initialVelocitySpeed: { start: 2, end: 7 },
      initialColor: { start: Color4.create(1, 0.85, 0.35, 1), end: Color4.create(1, 0.45, 0.08, 1) },
      colorOverTime: { start: WHITE, end: Color4.create(1, 0.15, 0.02, 0) },
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      shape: ParticleSystem.Shape.Sphere({ radius: 1.2 })
    }
  },
  {
    // Every page it ever swallowed.
    from: VICTORY.blowAt,
    emitUntil: VICTORY.blowAt + 1_100,
    until: VICTORY.blowAt + 5_000,
    position: PRINTER_TOP,
    rotation: UP_AND_AWAY,
    system: {
      rate: 180,
      maxParticles: 260,
      lifetime: 3.6,
      initialSize: { start: 0.4, end: 0.7 },
      initialVelocitySpeed: { start: 5, end: 11 },
      gravity: 0.5,
      initialColor: { start: WHITE, end: Color4.create(0.85, 0.87, 0.9, 1) },
      billboard: false,
      rotationOverTime: Quaternion.fromEulerDegrees(170, 60, 110),
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      shape: ParticleSystem.Shape.Cone({ angle: 30, radius: 0.8 })
    }
  },
  confetti(Color4.create(1, 0.82, 0.1, 1), Color4.create(1, 0.15, 0.5, 1), Quaternion.fromEulerDegrees(150, 40, 90)),
  confetti(Color4.create(0.1, 0.75, 1, 1), Color4.create(0.3, 0.95, 0.25, 1), Quaternion.fromEulerDegrees(90, 160, 50))
]

export function setupVictoryEffects(): void {
  const live = new Map<Effect, Entity>()
  engine.addSystem(() => {
    const ms = victoryMs()
    if (ms === undefined && live.size === 0) return
    for (const fx of EFFECTS) {
      const wanted = ms !== undefined && ms >= fx.from && ms < fx.until
      const e = live.get(fx)
      if (!wanted) {
        if (e !== undefined) {
          engine.removeEntity(e)
          live.delete(fx)
        }
      } else if (e === undefined) {
        if (ms >= fx.emitUntil) continue // arrived late
        const created = engine.addEntity()
        Transform.create(created, { position: typeof fx.position === 'function' ? fx.position() : fx.position, rotation: fx.rotation })
        ParticleSystem.create(created, { simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD, ...fx.system })
        live.set(fx, created)
      } else if (ms >= fx.emitUntil && ParticleSystem.get(e).active !== false) {
        ParticleSystem.getMutable(e).active = false
      }
    }
  })
}
