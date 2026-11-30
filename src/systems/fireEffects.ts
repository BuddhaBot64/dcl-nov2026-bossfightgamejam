import { Entity, engine, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, BURNING_CONFIG } from '../config/encounterConfig'
import { ARENA_Y } from '../shared/arenaHeight'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'

// Fire for burning paper balls (GDD §6.4): a trail behind the local player's
// burning ball, and flames on the printer for everyone when one hits it.
// Two emitters only: with the six cable emitters that is the eight a mobile
// scene should have. Live particles stay within the scene's 1,000.

const TEXTURE = { src: 'assets/images/fire-puff.png' }
const UP = Quaternion.fromEulerDegrees(-90, 0, 0)
const OFF = Vector3.create(ARENA_CENTER.x, -10, ARENA_CENTER.z)

let trail: Entity | undefined
let printerFire: Entity | undefined

function emitter(max: number, rate: number, lifetime: number, size: [number, number], speed: [number, number], box: Vector3): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: OFF, rotation: UP })
  ParticleSystem.create(e, {
    active: false,
    rate,
    maxParticles: max,
    lifetime,
    texture: TEXTURE,
    initialSize: { start: size[0], end: size[1] },
    sizeOverTime: { start: 1, end: 0.15 },
    initialVelocitySpeed: { start: speed[0], end: speed[1] },
    initialColor: { start: Color4.create(1, 0.85, 0.3, 1), end: Color4.create(1, 0.45, 0.08, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 0.15, 0.02, 0) },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: box })
  })
  return e
}

function setActive(e: Entity, on: boolean): void {
  if (ParticleSystem.get(e).active !== on) ParticleSystem.getMutable(e).active = on
}

/** Where the newest burning ball is, or undefined when there is none. */
export function placeBallTrail(position: Vector3 | undefined): void {
  if (trail === undefined) return
  if (position) Transform.getMutable(trail).position = position
  setActive(trail, position !== undefined)
}

export function setupFireEffects(): void {
  trail = emitter(120, 110, 0.5, [0.3, 0.5], [0.2, 0.7], Vector3.create(0.1, 0.1, 0.1))
  // Over the printer body, flames clear of its faces (box is turned with the emitter: x, depth, height).
  printerFire = emitter(220, 170, 1.2, [1.1, 2.0], [1.2, 2.6], Vector3.create(5.2, 4.2, 1.2))
  Transform.getMutable(printerFire).position = Vector3.create(ARENA_CENTER.x, ARENA_Y + 3.2, ARENA_CENTER.z)
  engine.addSystem(() => {
    const since = serverNow() - Number(currentEncounter()?.burnedAt ?? 0)
    setActive(printerFire!, since >= 0 && since < BURNING_CONFIG.printerBurnMs)
  })
}
