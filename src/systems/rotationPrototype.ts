import {
  Animator,
  Entity,
  engine,
  ColliderLayer,
  GltfContainer,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  Physics,
  PlayerIdentityData,
  TextureWrapMode,
  TriggerArea,
  Transform
} from '@dcl/sdk/ecs'
import { inputSystem, triggerAreaEventsSystem } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { ARENA_FLOOR_Y } from '../config/arenaLayout'
import { setupArenaEnvironment } from './arenaEnvironment'
import { setupBaskets } from './baskets'
import { setupCableSparks } from './cableSparks'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { currentFloorAngle, currentFloorSpeed, FIRE_WALL_COUNT, FIRE_WALL_RISE_MS, fireWallAngle, fireWallsWanted } from '../shared/arenaFloor'

export { currentFloorAngle }

const CENTER_X = 24
const CENTER_Z = 24
const FLOOR_RADIUS = 23
/** The solid floor reaches under the perimeter wall and is thick, so nobody can slip out at the edge and fall to the street. */
const PHYSICS_FLOOR_RADIUS = 24
const PHYSICS_FLOOR_TOP = 0.17
const PHYSICS_FLOOR_THICKNESS = 1
const TWO_PI = Math.PI * 2
const FIRE_WALL_RADIUS = 12 // centre of the 24 m damage box
/** Row of cartoon flames (blender/fire_wall.py): origin at the arena centre, running along local -x, clip Burn. */
const FIRE_WALL_MODEL = 'assets/models/arena/fire_wall.glb'

// Floor-carry controller. The avatar's response to a continuous force is
// roughly "speed = force / CARRY_DRAG"; CARRY_DRAG comes from the earlier hand
// tuning (13.3 force gave ~2.16 m/s). The feedback gains correct whatever that
// estimate gets wrong, so no value needs re-tuning when ring speed changes.
const CARRY_DRAG = 6.15
const HOLD_POSITION_GAIN = 4 // force per metre of error from the held floor spot
const HOLD_VELOCITY_GAIN = 3 // force per m/s of speed error
const MAX_CARRY_FORCE = 30
// Further than this from the held spot means something moved the player on
// purpose (teleport, respawn, knockback, a shove): adopt the new position as
// the held spot instead of dragging them back.
const HOLD_RESET_DISTANCE = 1.5
// Moving across the floor faster than this counts as the player walking, even
// if no WASD press is visible (gamepad, mobile joystick). The hold correction
// is capped well below it so the controller can't trigger this by itself.
const SELF_MOVE_SPEED = 1.0
const MAX_HOLD_CORRECTION_SPEED = 0.5
const VELOCITY_SMOOTHING = 0.35
const DEBUG_CARRY_LOG = false // set true to log carry accuracy once a second
const DEBUG_SYNC_LOG = false // two-player floor-position comparison, see setupSyncDiagnostic
const DEBUG_LOG_SECONDS = 1

type FireWall = { entity: Entity; trigger: Entity; index: number }

function yawFromAngle(angle: number): Quaternion {
  // Positive angle = anticlockwise as seen from above (x right, z up the screen).
  return Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)
}

/** Two-player check: once a second, log every player's position relative to
 *  the turning floor (radius, floor angle). Run in two clients and compare what
 *  each client reports for the same address. */
function setupSyncDiagnostic(): void {
  let elapsed = 0
  engine.addSystem((dt: number) => {
    elapsed += dt
    if (elapsed < 1) return
    elapsed = 0
    const floorAngle = currentFloorAngle()
    const parts: string[] = []
    for (const [entity, identity, transform] of engine.getEntitiesWith(PlayerIdentityData, Transform)) {
      const dx = transform.position.x - CENTER_X
      const dz = transform.position.z - CENTER_Z
      let phi = Math.atan2(dz, dx) - floorAngle
      phi = Math.atan2(Math.sin(phi), Math.cos(phi))
      const who = entity === engine.PlayerEntity ? 'self' : 'remote'
      parts.push(`${who}:${identity.address.slice(0, 6)} r=${Math.hypot(dx, dz).toFixed(2)} phi=${phi.toFixed(4)}`)
    }
    console.log(`SyncDiag t=${Date.now()} ${parts.join(' | ')}`)
  })
}

export function setupRotationPrototype(onFireWallContact?: () => void): void {
  // Stationary physics floor: rotating a collider makes the avatar stutter.
  const floor = engine.addEntity()
  Transform.create(floor, {
    position: Vector3.create(CENTER_X, ARENA_Y + PHYSICS_FLOOR_TOP - PHYSICS_FLOOR_THICKNESS / 2, CENTER_Z),
    scale: Vector3.create(PHYSICS_FLOOR_RADIUS, PHYSICS_FLOOR_THICKNESS, PHYSICS_FLOOR_RADIUS)
  })
  MeshCollider.setCylinder(floor, 1, 1)

  // Everything that rides on the floor is parented to this pivot, so turning
  // the arena is one Transform write per frame however many props it carries.
  const floorPivot = engine.addEntity()
  Transform.create(floorPivot, { position: Vector3.create(CENTER_X, ARENA_Y, CENTER_Z) })

  const checkerSurface = engine.addEntity()
  Transform.create(checkerSurface, {
    parent: floorPivot,
    position: Vector3.create(0, 0.18, 0),
    scale: Vector3.create(FLOOR_RADIUS, 0.02, FLOOR_RADIUS)
  })
  MeshRenderer.setCylinder(checkerSurface, 1, 1)
  Material.setPbrMaterial(checkerSurface, {
    // Office carpet tiles (1 m each, 2x2 per texture repeat). Emissive textures
    // ignore tiling, so the slight glow is a flat colour instead.
    texture: Material.Texture.Common({
      src: 'assets/images/floor-carpet.png',
      wrapMode: TextureWrapMode.TWM_REPEAT,
      tiling: Vector2.create(FLOOR_RADIUS, FLOOR_RADIUS)
    }),
    albedoColor: Color4.create(1, 1, 1, 1),
    emissiveColor: Color3.create(0.28, 0.28, 0.28),
    emissiveIntensity: 0.35,
    metallic: 0,
    roughness: 1
  })

  // Office maze rides the pivot; so do the perimeter wall and its invisible ceiling.
  setupArenaEnvironment(floorPivot)
  setupCableSparks(floorPivot)
  setupBaskets(floorPivot)

  // Fire walls: separate assembly rotating clockwise. Damage triggers only, no
  // physical collider (owner request).
  const fireWalls: FireWall[] = []
  // 0 = sunk below the floor (Stage 1, activation, results, resets), 1 = fully up and dangerous.
  // They rise out of the floor when Stage 2/3 starts or resumes, so nobody is hit by a wall
  // popping up on top of them without warning.
  let wallRise = 0
  for (let i = 0; i < FIRE_WALL_COUNT; i++) {
    const wall = engine.addEntity()
    Transform.create(wall, { position: Vector3.create(CENTER_X, -20, CENTER_Z) })
    GltfContainer.create(wall, { src: FIRE_WALL_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    Animator.create(wall, { states: [{ clip: 'Burn', playing: true, loop: true, weight: 1, speed: 1 }] })

    const trigger = engine.addEntity()
    Transform.create(trigger, { position: Vector3.create(CENTER_X, -20, CENTER_Z), scale: Vector3.create(24, 3, 0.8) })
    TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
    // Damage itself is decided by the server (health module, 50 HP per GDD).
    triggerAreaEventsSystem.onTriggerEnter(trigger, (result) => {
      if (wallRise >= 1 && result.trigger?.entity === engine.PlayerEntity) onFireWallContact?.()
    })

    fireWalls.push({ entity: wall, trigger, index: i })
  }

  if (DEBUG_SYNC_LOG) setupSyncDiagnostic()

  const carryForceSource = engine.addEntity()
  let previousPosition: Vector3 | undefined
  let velocityX = 0
  let velocityZ = 0
  // The player's held spot, in floor coordinates (radius + angle relative to
  // the floor), so the spot itself turns with the floor.
  let heldRadius: number | undefined
  let heldFloorAngle = 0
  let debugElapsed = 0

  engine.addSystem((dt: number) => {
    const floorAngle = currentFloorAngle()
    Transform.getMutable(floorPivot).rotation = yawFromAngle(floorAngle)

    const wallsWanted = fireWallsWanted()
    const previousRise = wallRise
    wallRise = Math.min(1, Math.max(0, wallRise + (wallsWanted ? 1 : -1) * ((dt * 1000) / FIRE_WALL_RISE_MS)))
    const moving = wallRise > 0 || previousRise > 0
    for (const wall of fireWalls) {
      if (!moving) break
      const angle = fireWallAngle(wall.index, floorAngle)
      const x = CENTER_X + Math.cos(angle) * FIRE_WALL_RADIUS
      const z = CENTER_Z + Math.sin(angle) * FIRE_WALL_RADIUS
      const rotation = yawFromAngle(angle)
      // Rising: the flames grow out of the floor, flaring a little past full height on the way.
      // Out: parked far below so no part can show.
      const wallTransform = Transform.getMutable(wall.entity)
      wallTransform.position = Vector3.create(CENTER_X, wallRise > 0 ? ARENA_Y + ARENA_FLOOR_Y : -20, CENTER_Z)
      wallTransform.scale = Vector3.create(1, Math.max(0.01, wallRise + 0.25 * Math.sin(Math.PI * wallRise * wallRise)), 1)
      wallTransform.rotation = yawFromAngle(angle + Math.PI)
      // The damage trigger stays far below the floor until the wall is fully up.
      const triggerTransform = Transform.getMutable(wall.trigger)
      triggerTransform.position = Vector3.create(x, wallRise >= 1 ? ARENA_Y + 1.55 : -20, z)
      triggerTransform.rotation = rotation
    }

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!player || dt <= 0) return
    // Floor speed changes while it slows for an activation and speeds back up.
    const floorSpeed = currentFloorSpeed()
    if (Math.abs(floorSpeed) < 1e-4) {
      // Floor is stopped: nothing to carry.
      Physics.removeForceFromPlayer(carryForceSource)
      heldRadius = undefined
      previousPosition = undefined
      return
    }

    // Smoothed measured velocity of the avatar.
    if (previousPosition) {
      const rawX = (player.x - previousPosition.x) / dt
      const rawZ = (player.z - previousPosition.z) / dt
      velocityX += (rawX - velocityX) * VELOCITY_SMOOTHING
      velocityZ += (rawZ - velocityZ) * VELOCITY_SMOOTHING
    }
    previousPosition = Vector3.create(player.x, player.y, player.z)

    const dx = player.x - CENTER_X
    const dz = player.z - CENTER_Z
    const radius = Math.hypot(dx, dz)
    const onFloor = radius > 0.3 && radius < FLOOR_RADIUS - 0.5 && isOnArenaLevel(player.y, 2.5)
    if (!onFloor) {
      Physics.removeForceFromPlayer(carryForceSource)
      heldRadius = undefined
      return
    }

    const worldAngle = Math.atan2(dz, dx)
    const keyHeld = [InputAction.IA_FORWARD, InputAction.IA_BACKWARD, InputAction.IA_LEFT, InputAction.IA_RIGHT]
      .some((action) => inputSystem.isPressed(action))
    // Speed relative to the floor directly under the player.
    const surfaceVX = floorSpeed * -dz
    const surfaceVZ = floorSpeed * dx
    const speedOverFloor = Math.hypot(velocityX - surfaceVX, velocityZ - surfaceVZ)
    const isSteering = keyHeld || speedOverFloor > SELF_MOVE_SPEED

    if (heldRadius !== undefined && !isSteering) {
      const heldAngle = heldFloorAngle + floorAngle
      const offX = CENTER_X + Math.cos(heldAngle) * heldRadius - player.x
      const offZ = CENTER_Z + Math.sin(heldAngle) * heldRadius - player.z
      if (Math.hypot(offX, offZ) > HOLD_RESET_DISTANCE) heldRadius = undefined
    }

    let forceX: number
    let forceZ: number
    let holdError = 0
    if (isSteering || heldRadius === undefined) {
      // Player is walking: remember where they are on the floor, and only add
      // the floor's own motion so their walking is relative to the floor.
      heldRadius = radius
      heldFloorAngle = worldAngle - floorAngle
      const surfaceSpeed = floorSpeed * radius
      forceX = CARRY_DRAG * surfaceSpeed * (-dz / radius)
      forceZ = CARRY_DRAG * surfaceSpeed * (dx / radius)
    } else {
      // Player is standing still: their held spot moves with the floor. Push
      // them toward that spot at the floor's speed there.
      const targetAngle = heldFloorAngle + floorAngle
      const targetX = CENTER_X + Math.cos(targetAngle) * heldRadius
      const targetZ = CENTER_Z + Math.sin(targetAngle) * heldRadius
      const targetSpeed = floorSpeed * heldRadius
      const targetVX = targetSpeed * -Math.sin(targetAngle)
      const targetVZ = targetSpeed * Math.cos(targetAngle)
      let errorX = targetX - player.x
      let errorZ = targetZ - player.z
      holdError = Math.hypot(errorX, errorZ)
      // Cap the pull-back so correcting an offset never looks like walking.
      const maxError = (MAX_HOLD_CORRECTION_SPEED * CARRY_DRAG) / HOLD_POSITION_GAIN
      if (holdError > maxError) {
        errorX *= maxError / holdError
        errorZ *= maxError / holdError
      }
      forceX = CARRY_DRAG * targetVX + HOLD_POSITION_GAIN * errorX + HOLD_VELOCITY_GAIN * (targetVX - velocityX)
      forceZ = CARRY_DRAG * targetVZ + HOLD_POSITION_GAIN * errorZ + HOLD_VELOCITY_GAIN * (targetVZ - velocityZ)
    }

    const magnitude = Math.hypot(forceX, forceZ)
    if (magnitude > MAX_CARRY_FORCE) {
      forceX *= MAX_CARRY_FORCE / magnitude
      forceZ *= MAX_CARRY_FORCE / magnitude
    }
    Physics.applyForceToPlayer(carryForceSource, Vector3.create(forceX, 0, forceZ))

    if (!DEBUG_CARRY_LOG) return
    debugElapsed += dt
    if (debugElapsed >= DEBUG_LOG_SECONDS) {
      debugElapsed = 0
      console.log(
        `Carry: r=${radius.toFixed(2)} steering=${isSteering} key=${keyHeld} overFloor=${speedOverFloor.toFixed(2)} holdError=${holdError.toFixed(2)}m ` +
          `speed=${Math.hypot(velocityX, velocityZ).toFixed(2)} target=${(floorSpeed * radius).toFixed(2)} ` +
          `floorAngle=${floorAngle.toFixed(3)} t=${Date.now()}`
      )
    }
  })
}
