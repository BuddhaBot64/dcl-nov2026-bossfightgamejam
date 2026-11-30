import { engine, MainCamera, PointerLock, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'

const ARENA_CENTER = Vector3.create(24, ARENA_Y + 0.6, 24)
/** Extra pull of the camera aim toward the player at the far south edge (owner request). */
const SOUTH_EXTRA_FOCUS = 0.25

function clampToParcel(value: number): number {
  return Math.max(0.5, Math.min(47.5, value))
}

export function setupCameraPrototype(): void {
  const camera = engine.addEntity()
  const initialPosition = Vector3.create(24, ARENA_Y + 12.6, 20)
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
    const inArena = !player || isOnArenaLevel(player.position.y)
    if (inArena !== arenaCameraActive) {
      arenaCameraActive = inArena
      MainCamera.createOrReplace(engine.CameraEntity, inArena ? { virtualCameraEntity: camera } : {})
    }
    if (!inArena) return
    // Keep the mouse cursor free and visible in the arena: throwing is aimed
    // with it and the camera doesn't follow the mouse. (Clicking in the lounge
    // captures the cursor, which hides it.)
    if (player && PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked) {
      PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
    }
    const dx = player ? player.position.x - ARENA_CENTER.x : 0
    const dz = player ? player.position.z - ARENA_CENTER.z : 0
    const separation = Math.sqrt(dx * dx + dz * dz)
    // The camera can't go south of the scene edge, so near the south edge it
    // would sit almost above the player while looking north and lose them.
    // South of the printer only, aim progressively closer to the player
    // (halfway -> 75% of the way at the edge), tilting the view down.
    const southness = Math.max(0, Math.min(1, -dz / 23))
    const toPlayer = 0.5 + SOUTH_EXTRA_FOCUS * southness
    const focus = player
      ? Vector3.create(
          ARENA_CENTER.x + (player.position.x - ARENA_CENTER.x) * toPlayer,
          ARENA_CENTER.y + (player.position.y - ARENA_CENTER.y) * toPlayer,
          ARENA_CENTER.z + (player.position.z - ARENA_CENTER.z) * toPlayer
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
