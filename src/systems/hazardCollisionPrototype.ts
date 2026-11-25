import {
  ColliderLayer,
  Entity,
  engine,
  GltfContainer,
  Material,
  MeshRenderer,
  Raycast,
  RaycastQueryType,
  RaycastResult,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

type AttackKind = 'Paper spray' | 'Staples' | 'Toner'

type TestShot = {
  kind: AttackKind
  start: Vector3
  destination: Vector3
  projectile?: Entity
  rayEntity?: Entity
  elapsed: number
  duration: number
  waitingForRay: boolean
  blockedByCover: boolean
}

const PRINTER_ORIGIN = Vector3.create(24, 0.55, 24)
const FULL_DESTINATION = Vector3.create(24, 0.55, 38)
const DESK_SOURCE = 'assets/asset-packs/wooden_office_desk/'
const TEST_ORDER: AttackKind[] = ['Paper spray', 'Staples', 'Toner']
const SHOT_INTERVAL = 4.5
const SHOT_SPEED = 8

function distance(a: Vector3, b: Vector3): number {
  const x = b.x - a.x
  const y = b.y - a.y
  const z = b.z - a.z
  return Math.sqrt(x * x + y * y + z * z)
}

function createProjectile(kind: AttackKind, position: Vector3): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, {
    position,
    scale: kind === 'Toner'
      ? Vector3.create(0.42, 0.42, 0.42)
      : kind === 'Staples'
        ? Vector3.create(0.32, 0.12, 0.12)
        : Vector3.create(0.22, 0.22, 0.22)
  })

  if (kind === 'Staples') MeshRenderer.setBox(entity)
  else MeshRenderer.setSphere(entity)

  const color = kind === 'Paper spray'
    ? Color4.create(0.96, 0.96, 1, 1)
    : kind === 'Staples'
      ? Color4.create(1, 0.72, 0.12, 1)
      : Color4.create(0.55, 0.18, 0.9, 1)

  Material.setPbrMaterial(entity, {
    albedoColor: color,
    emissiveColor: color,
    emissiveIntensity: 0.8
  })
  return entity
}

export function setupHazardCollisionPrototype(): void {
  let coverEntity: Entity | undefined
  for (const [entity, gltf] of engine.getEntitiesWith(GltfContainer)) {
    if (gltf.src.includes(DESK_SOURCE)) {
      coverEntity = entity
      break
    }
  }

  if (coverEntity === undefined) {
    console.warn('Cover test: Wooden Office Desk was not found; add it in Creator Hub first.')
    return
  }

  let elapsed = 0
  let nextShotAt = 1
  let nextKind = 0
  const shots: TestShot[] = []

  engine.addSystem((dt: number) => {
    elapsed += dt

    if (elapsed >= nextShotAt) {
      const kind = TEST_ORDER[nextKind]
      nextKind = (nextKind + 1) % TEST_ORDER.length
      nextShotAt = elapsed + SHOT_INTERVAL

      const shot: TestShot = {
        kind,
        start: PRINTER_ORIGIN,
        destination: FULL_DESTINATION,
        elapsed: 0,
        duration: distance(PRINTER_ORIGIN, FULL_DESTINATION) / SHOT_SPEED,
        waitingForRay: kind === 'Paper spray',
        blockedByCover: false
      }

      if (shot.waitingForRay) {
        const rayEntity = engine.addEntity()
        Transform.create(rayEntity, { position: PRINTER_ORIGIN })
        Raycast.create(rayEntity, {
          direction: { $case: 'globalTarget', globalTarget: FULL_DESTINATION },
          maxDistance: distance(PRINTER_ORIGIN, FULL_DESTINATION),
          queryType: RaycastQueryType.RQT_QUERY_ALL,
          collisionMask: ColliderLayer.CL_PHYSICS,
          continuous: false
        })
        shot.rayEntity = rayEntity
      } else {
        shot.projectile = createProjectile(kind, PRINTER_ORIGIN)
        console.log(`Cover test: ${kind} launched; it ignores furniture cover.`)
      }

      shots.push(shot)
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i]

      if (shot.waitingForRay && shot.rayEntity !== undefined) {
        const result = RaycastResult.getOrNull(shot.rayEntity)
        if (!result) continue

        const coverHits = result.hits
          .filter(hit => hit.entityId === coverEntity && hit.position !== undefined)
          .sort((a, b) => a.length - b.length)

        if (coverHits.length > 0 && coverHits[0].position) {
          shot.destination = coverHits[0].position
          shot.blockedByCover = true
          console.log('Cover test: Paper spray BLOCKED by the desk.')
        } else {
          console.warn('Cover test: Paper spray had no desk collision; it will continue.')
        }

        engine.removeEntity(shot.rayEntity)
        shot.rayEntity = undefined
        shot.waitingForRay = false
        shot.duration = Math.max(0.15, distance(shot.start, shot.destination) / SHOT_SPEED)
        shot.projectile = createProjectile(shot.kind, shot.start)
      }

      if (shot.waitingForRay || shot.projectile === undefined) continue

      shot.elapsed += dt
      const t = Math.min(shot.elapsed / shot.duration, 1)
      Transform.getMutable(shot.projectile).position = Vector3.create(
        shot.start.x + (shot.destination.x - shot.start.x) * t,
        shot.start.y + (shot.destination.y - shot.start.y) * t,
        shot.start.z + (shot.destination.z - shot.start.z) * t
      )

      if (t >= 1) {
        if (shot.kind !== 'Paper spray') {
          console.log(`Cover test: ${shot.kind} passed through the desk.`)
        }
        engine.removeEntity(shot.projectile)
        shots.splice(i, 1)
      }
    }
  })
}
