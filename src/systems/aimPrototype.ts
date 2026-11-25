import {
  Entity,
  engine,
  InputAction,
  Material,
  MeshRenderer,
  PointerEventsResult,
  PointerEventType,
  PrimaryPointerInfo,
  UiCanvasInformation,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

type Shot = {
  entity: Entity
  start: Vector3
  target: Vector3
  elapsed: number
  duration: number
}

const shots: Shot[] = []
const ARENA_MIN = 0.5
const ARENA_MAX = 47.5
const ARENA_CENTER = Vector3.create(24, 0.1, 24)
const PROJECTILE_SPEED = 9

export interface AimPrototypeCallbacks {
  onFire?: () => boolean
  onImpact?: (target: Vector3) => void
}

function makeMarker(color: Color4, scale: number): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position: ARENA_CENTER, scale: Vector3.create(scale, scale, scale) })
  MeshRenderer.setSphere(entity)
  Material.setPbrMaterial(entity, { albedoColor: color, emissiveColor: color, emissiveIntensity: 0.8 })
  return entity
}

function clampToArena(value: number): number {
  return Math.max(ARENA_MIN, Math.min(ARENA_MAX, value))
}

export function setupAimPrototype(callbacks: AimPrototypeCallbacks = {}): void {
  const reticle = makeMarker(Color4.create(1, 0.85, 0.1, 1), 0.24)
  const printerProxy = makeMarker(Color4.create(0.95, 0.12, 0.04, 1), 1.25)
  Transform.getMutable(printerProxy).position = Vector3.create(ARENA_CENTER.x, 1.3, ARENA_CENTER.z)
  let aimTarget = ARENA_CENTER
  let lastRootTimestampSeen = 0
  let diagnosticElapsed = 0

  engine.addSystem((dt: number) => {
    // Read this component during the system tick so we see the latest input
    // values written by the Explorer, rather than a startup snapshot.
    const pointer = PrimaryPointerInfo.getOrCreateMutable(engine.RootEntity)
    const camera = Transform.getOrNull(engine.CameraEntity)
    const ray = pointer.worldRayDirection
    const screen = pointer.screenCoordinates
    const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)

    // Keep the prototype visibly responsive even if the Explorer does not
    // provide a usable world ray. This is an approximate top-down mapping.
    if (screen && canvas && canvas.width > 0 && canvas.height > 0) {
      const width = ARENA_MAX - ARENA_MIN
      aimTarget = Vector3.create(
        clampToArena(ARENA_MIN + (screen.x / canvas.width) * width),
        0.1,
        clampToArena(ARENA_MAX - (screen.y / canvas.height) * width)
      )
    }

    if (camera && ray && ray.y < -0.001) {
      const distance = -camera.position.y / ray.y
      if (distance > 0) {
        aimTarget = Vector3.create(
          clampToArena(camera.position.x + ray.x * distance),
          0.1,
          clampToArena(camera.position.z + ray.z * distance)
        )
      }
    }
    Transform.getMutable(reticle).position = aimTarget

    // A click on empty ground belongs to RootEntity; entity-less input polling
    // cannot reliably detect that case in an otherwise empty prototype scene.
    let newestTimestamp = lastRootTimestampSeen
    for (const command of PointerEventsResult.get(engine.RootEntity)) {
      if (command.timestamp <= lastRootTimestampSeen) continue
      newestTimestamp = Math.max(newestTimestamp, command.timestamp)
      if (command.state !== PointerEventType.PET_DOWN || command.button !== InputAction.IA_POINTER) continue
      if (callbacks.onFire && !callbacks.onFire()) continue

      const player = Transform.getOrNull(engine.PlayerEntity)
      const start = player
        ? Vector3.create(player.position.x, player.position.y + 1, player.position.z)
        : Vector3.create(24, 1, 24)
      const dx = aimTarget.x - start.x
      const dz = aimTarget.z - start.z
      const duration = Math.max(0.25, Math.sqrt(dx * dx + dz * dz) / PROJECTILE_SPEED)
      const projectile = makeMarker(Color4.create(1, 1, 1, 1), 0.18)
      Transform.getMutable(projectile).position = start
      shots.push({ entity: projectile, start, target: aimTarget, elapsed: 0, duration })
      console.log('Aim prototype: ground click detected; shot target:', aimTarget)
    }
    lastRootTimestampSeen = newestTimestamp

    diagnosticElapsed += dt
    if (diagnosticElapsed >= 2) {
      diagnosticElapsed = 0
      console.log('Aim prototype ray:', {
        cameraAvailable: !!camera,
        cameraY: camera?.position.y,
        rayX: ray?.x,
        rayY: ray?.y,
        rayZ: ray?.z
      })
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i]
      shot.elapsed += dt
      const t = Math.min(shot.elapsed / shot.duration, 1)
      const arc = 4 * 2.2 * t * (1 - t)
      Transform.getMutable(shot.entity).position = Vector3.create(
        shot.start.x + (shot.target.x - shot.start.x) * t,
        shot.start.y + (shot.target.y - shot.start.y) * t + arc,
        shot.start.z + (shot.target.z - shot.start.z) * t
      )

      if (t >= 1) {
        callbacks.onImpact?.(shot.target)
        engine.removeEntity(shot.entity)
        shots.splice(i, 1)
      }
    }
  })
}
