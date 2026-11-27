import { engine, MainCamera, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

const ARENA_CENTER = Vector3.create(24, 0.6, 24)

function clampToParcel(value: number): number {
  return Math.max(0.5, Math.min(47.5, value))
}

export function setupCameraPrototype(): void {
  const camera = engine.addEntity()
  const initialPosition = Vector3.create(24, 12.6, 20)
  Transform.create(camera, {
    position: initialPosition,
    rotation: Quaternion.fromLookAt(initialPosition, ARENA_CENTER)
  })
  VirtualCamera.create(camera, {
    defaultTransition: { transitionMode: VirtualCamera.Transition.Time(1) },
    fov: 55
  })
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })

  let arenaCameraActive = true
  engine.addSystem(() => {
    const player = Transform.getOrNull(engine.PlayerEntity)
    // Use the angled arena camera only on the arena floor; the lounge above
    // keeps the normal player camera.
    const inArena = !player || player.position.y < 6
    if (inArena !== arenaCameraActive) {
      arenaCameraActive = inArena
      MainCamera.createOrReplace(engine.CameraEntity, inArena ? { virtualCameraEntity: camera } : {})
    }
    if (!inArena) return
    const dx = player ? player.position.x - ARENA_CENTER.x : 0
    const dz = player ? player.position.z - ARENA_CENTER.z : 0
    const separation = Math.sqrt(dx * dx + dz * dz)
    const focus = player
      ? Vector3.create(
          (player.position.x + ARENA_CENTER.x) / 2,
          (player.position.y + ARENA_CENTER.y) / 2,
          (player.position.z + ARENA_CENTER.z) / 2
        )
      : ARENA_CENTER
    const zoomOffset = 5 + separation * 0.25
    const position = Vector3.create(
      clampToParcel(focus.x),
      focus.y + 14 + separation * 0.25,
      clampToParcel(focus.z - zoomOffset)
    )
    const cameraTransform = Transform.getMutable(camera)
    cameraTransform.position = position
    cameraTransform.rotation = Quaternion.fromLookAt(position, focus)
  })
}
