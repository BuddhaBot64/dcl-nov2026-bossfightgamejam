import { Entity, engine, ParticleSystem, PBParticleSystem, Transform, TransformType } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

// Particle emitters that only exist while they are needed. A phone should have
// at most 8 in the scene and may refuse one with more than 10 (published
// limits; no phone to test on), and idle ones may well count.

export type Emitter = {
  /** Emit or not. Turned off, the live particles fade out before the emitter goes. */
  set(on: boolean): void
  /** Move it (used as soon as it exists). */
  place(position: Vector3): void
}

export function createEmitter(transform: Partial<TransformType>, system: Partial<PBParticleSystem>): Emitter {
  const lingerS = (system.lifetime ?? 5) + 0.2
  let entity: Entity | undefined
  let position = transform.position
  let emitting = false
  let offFor = 0

  engine.addSystem((dt: number) => {
    if (entity === undefined || emitting) return
    offFor += dt
    if (offFor < lingerS) return
    engine.removeEntity(entity)
    entity = undefined
  })

  return {
    set(on) {
      if (on === emitting) return
      emitting = on
      offFor = 0
      if (entity !== undefined) {
        ParticleSystem.getMutable(entity).active = on
      } else if (on) {
        entity = engine.addEntity()
        Transform.create(entity, { ...transform, position })
        ParticleSystem.create(entity, { ...system, active: true })
      }
    },
    place(p) {
      position = p
      if (entity !== undefined) Transform.getMutable(entity).position = p
    }
  }
}
