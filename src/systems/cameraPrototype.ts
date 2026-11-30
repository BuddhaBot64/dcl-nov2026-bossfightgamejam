import { engine, MainCamera, PointerLock, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { ARENA_PANELS } from '../config/arenaLayout'
import { PANEL_CLAIM_RADIUS } from '../config/encounterConfig'
import { floorToWorld } from '../shared/arenaFloor'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { hudState } from '../ui/hudState'
import { currentEncounter } from './encounterClient'
import { victoryShot } from './victoryCamera'
import { victoryMs } from './victoryTimeline'

const ARENA_CENTER = Vector3.create(24, ARENA_Y + 0.6, 24)
/** Extra pull of the camera aim toward the player at the far south edge (owner request). */
const SOUTH_EXTRA_FOCUS = 0.25

const FOV_DEG = 55
/**
 * A memo covers the top middle of the screen, so while one is up the camera
 * slides north (same angle and zoom) until the player's lit panel, or without
 * one the player, is below it (owner request 2026-11-30). Screen heights: 1 = top edge, -1 = bottom edge.
 */
const MEMO_MAX_SCREEN_Y = { desktop: 0.2, mobile: 0.1 } // the memo takes more of a phone's screen
/** The player is never pushed lower than this, so a far panel can stay out of view until they get closer. */
const PLAYER_MIN_SCREEN_Y = -0.6
/** How quickly the slide follows, per second. */
const SLIDE_RATE = 3

/** World z of the lit panel the local player is heading for: the nearest that nobody else holds. */
function targetPanelZ(player: Vector3): number | undefined {
  const e = currentEncounter()
  if (e?.phase !== 'activation' || Number(e.panelsLitAt) === 0) return undefined
  let bestScore = Infinity
  let bestZ: number | undefined
  for (let i = 0; i < ARENA_PANELS.length; i++) {
    const bit = 1 << i
    if (!(e.panelsLitMask & bit)) continue
    const w = floorToWorld(ARENA_PANELS[i])
    const d = Math.hypot(w.x - player.x, w.z - player.z)
    // Panels held by someone else only count when there is nothing else.
    const score = e.panelsMask & bit && d > PANEL_CLAIM_RADIUS ? d + 1000 : d
    if (score < bestScore) {
      bestScore = score
      bestZ = w.z
    }
  }
  return bestZ
}

/** How far north of the camera a point `height` below it is, if it shows at this screen height. */
function distanceAtScreenY(height: number, pitch: number, screenY: number): number {
  return height / Math.tan(pitch - Math.atan(screenY * Math.tan((FOV_DEG * Math.PI) / 360)))
}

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
    fov: FOV_DEG
  })
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })

  let arenaCameraActive = true
  let slide = 0 // metres north of the normal position
  engine.addSystem((dt) => {
    const player = Transform.getOrNull(engine.PlayerEntity)
    // Use the angled arena camera only on the arena floor; the lounge above
    // keeps the normal player camera.
    const inArena = !player || isOnArenaLevel(player.position.y)
    if (inArena !== arenaCameraActive) {
      arenaCameraActive = inArena
      MainCamera.createOrReplace(engine.CameraEntity, inArena ? { virtualCameraEntity: camera } : {})
    }
    if (!inArena) {
      slide = 0
      return
    }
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
    const won = victoryMs()
    if (won !== undefined) {
      slide = 0
      const shot = victoryShot(won, { position, lookAt: focus }, player?.position)
      const t = Transform.getMutable(camera)
      t.position = shot.position
      t.rotation = Quaternion.fromLookAt(shot.position, shot.lookAt)
      return
    }
    const memoUp = !hudState.bannerHidden && !hudState.bannerCompact
    const targetZ = player && memoUp ? (targetPanelZ(player.position) ?? player.position.z) : undefined
    let wanted = 0
    if (player && targetZ !== undefined) {
      const pitch = Math.atan2(position.y - focus.y, focus.z - position.z)
      const maxY = isMobile() ? MEMO_MAX_SCREEN_Y.mobile : MEMO_MAX_SCREEN_Y.desktop
      const forTarget = targetZ - position.z - distanceAtScreenY(position.y - ARENA_Y, pitch, maxY)
      const forPlayer = player.position.z - position.z - distanceAtScreenY(position.y - player.position.y, pitch, PLAYER_MIN_SCREEN_Y)
      wanted = Math.max(0, Math.min(forTarget, forPlayer))
    }
    slide += (wanted - slide) * (1 - Math.exp(-SLIDE_RATE * dt))
    const rotation = Quaternion.fromLookAt(position, focus)
    position.z = clampToParcel(position.z + slide)
    const cameraTransform = Transform.getMutable(camera)
    cameraTransform.position = position
    cameraTransform.rotation = rotation
  })
}
