import {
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
  TriggerArea,
  Transform
} from '@dcl/sdk/ecs'
import { inputSystem, triggerAreaEventsSystem } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

const CENTER_X = 24
const CENTER_Z = 24
const FLOOR_RADIUS = 23
const MARKER_RADII = [6, 12, 18, 21]
const RING_ANGULAR_SPEED = 0.12 // rad/s, owner-approved Stage 2 trial speed
const TWO_PI = Math.PI * 2
const ROTATION_PERIOD_SECONDS = TWO_PI / RING_ANGULAR_SPEED
const FIRE_WALL_COUNT = 3
const FIRE_WALL_RADIUS = 12
const FIRE_WALL_DAMAGE = 50
const TEST_HEALTH_MAX = 100
const DESK_MODEL = 'assets/asset-packs/wooden_office_desk/wooden_office_desk/wooden_office_desk.glb'
const DESK_RADIUS = 9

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

type FireWall = { entity: Entity; trigger: Entity; baseAngle: number }

/** Floor angle from wall-clock time, so every client shows the same phase
 *  regardless of when it loaded the scene. */
export function currentFloorAngle(): number {
  return ((Date.now() / 1000) % ROTATION_PERIOD_SECONDS) * RING_ANGULAR_SPEED
}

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

export function setupRotationPrototype(): void {
  // Stationary physics floor: rotating a collider makes the avatar stutter.
  const floor = engine.addEntity()
  Transform.create(floor, {
    position: Vector3.create(CENTER_X, 0.08, CENTER_Z),
    scale: Vector3.create(FLOOR_RADIUS, 0.18, FLOOR_RADIUS)
  })
  MeshCollider.setCylinder(floor, 1, 1)

  // Everything that rides on the floor is parented to this pivot, so turning
  // the arena is one Transform write per frame however many props it carries.
  const floorPivot = engine.addEntity()
  Transform.create(floorPivot, { position: Vector3.create(CENTER_X, 0, CENTER_Z) })

  const checkerSurface = engine.addEntity()
  Transform.create(checkerSurface, {
    parent: floorPivot,
    position: Vector3.create(0, 0.18, 0),
    scale: Vector3.create(FLOOR_RADIUS, 0.02, FLOOR_RADIUS)
  })
  MeshRenderer.setCylinder(checkerSurface, 1, 1)
  Material.setPbrMaterial(checkerSurface, {
    texture: Material.Texture.Common({ src: 'assets/Images/floor-checkerboard.png' }),
    emissiveTexture: Material.Texture.Common({ src: 'assets/Images/floor-checkerboard.png' }),
    albedoColor: Color4.create(1, 1, 1, 1),
    emissiveColor: Color3.create(0.7, 0.7, 0.7),
    emissiveIntensity: 0.35,
    metallic: 0,
    roughness: 1
  })

  for (const radius of MARKER_RADII) {
    for (let i = 0; i < 4; i++) {
      const angle = (i * TWO_PI) / 4
      const marker = engine.addEntity()
      Transform.create(marker, {
        parent: floorPivot,
        position: Vector3.create(Math.cos(angle) * radius, 0.3, Math.sin(angle) * radius),
        scale: Vector3.create(1.1, 0.22, 1.1)
      })
      MeshRenderer.setBox(marker)
      Material.setPbrMaterial(marker, {
        albedoColor: Color4.create(0.15, 0.9, 0.85, 1),
        emissiveColor: Color4.create(0.05, 0.45, 0.4, 1),
        emissiveIntensity: 0.65
      })
    }
  }

  // Furniture-rotation test: a code-spawned copy of the office desk riding the
  // pivot, between the 6 m and 12 m marker rings. The authored Cover Test Desk
  // is left alone so the cover test keeps working.
  const ridingDesk = engine.addEntity()
  const deskAngle = Math.PI / 4
  Transform.create(ridingDesk, {
    parent: floorPivot,
    position: Vector3.create(Math.cos(deskAngle) * DESK_RADIUS, 0, Math.sin(deskAngle) * DESK_RADIUS),
    rotation: yawFromAngle(deskAngle)
  })
  GltfContainer.create(ridingDesk, {
    src: DESK_MODEL,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS | ColliderLayer.CL_POINTER
  })

  // Fire walls: separate assembly rotating clockwise. Damage triggers only, no
  // physical collider (owner request).
  let testHealth = TEST_HEALTH_MAX
  const fireWalls: FireWall[] = []
  for (let i = 0; i < FIRE_WALL_COUNT; i++) {
    const angle = (i * TWO_PI) / FIRE_WALL_COUNT
    const wall = engine.addEntity()
    Transform.create(wall, { scale: Vector3.create(24, 3, 0.45) })
    MeshRenderer.setBox(wall)
    Material.setPbrMaterial(wall, {
      albedoColor: Color4.create(1, 0.16, 0.04, 1),
      emissiveColor: Color3.create(0.8, 0.06, 0.01),
      emissiveIntensity: 1.5
    })

    const trigger = engine.addEntity()
    Transform.create(trigger, { scale: Vector3.create(24, 3, 0.8) })
    TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
    triggerAreaEventsSystem.onTriggerEnter(trigger, (result) => {
      if (result.trigger?.entity !== engine.PlayerEntity || testHealth <= 0) return
      const previousHealth = testHealth
      testHealth = Math.max(0, testHealth - FIRE_WALL_DAMAGE)
      console.log(`Fire wall test hit: ${FIRE_WALL_DAMAGE} damage (${previousHealth} -> ${testHealth}/${TEST_HEALTH_MAX} HP).`)
    })

    fireWalls.push({ entity: wall, trigger, baseAngle: angle })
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

    for (const wall of fireWalls) {
      const angle = wall.baseAngle - floorAngle
      const position = Vector3.create(
        CENTER_X + Math.cos(angle) * FIRE_WALL_RADIUS,
        1.55,
        CENTER_Z + Math.sin(angle) * FIRE_WALL_RADIUS
      )
      const rotation = yawFromAngle(angle)
      const wallTransform = Transform.getMutable(wall.entity)
      wallTransform.position = position
      wallTransform.rotation = rotation
      const triggerTransform = Transform.getMutable(wall.trigger)
      triggerTransform.position = position
      triggerTransform.rotation = rotation
    }

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!player || dt <= 0) return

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
    const onFloor = radius > 0.3 && radius < FLOOR_RADIUS - 0.5 && player.y < 2.5
    if (!onFloor) {
      Physics.removeForceFromPlayer(carryForceSource)
      heldRadius = undefined
      return
    }

    const worldAngle = Math.atan2(dz, dx)
    const keyHeld = [InputAction.IA_FORWARD, InputAction.IA_BACKWARD, InputAction.IA_LEFT, InputAction.IA_RIGHT]
      .some((action) => inputSystem.isPressed(action))
    // Speed relative to the floor directly under the player.
    const surfaceVX = RING_ANGULAR_SPEED * -dz
    const surfaceVZ = RING_ANGULAR_SPEED * dx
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
      const surfaceSpeed = RING_ANGULAR_SPEED * radius
      forceX = CARRY_DRAG * surfaceSpeed * (-dz / radius)
      forceZ = CARRY_DRAG * surfaceSpeed * (dx / radius)
    } else {
      // Player is standing still: their held spot moves with the floor. Push
      // them toward that spot at the floor's speed there.
      const targetAngle = heldFloorAngle + floorAngle
      const targetX = CENTER_X + Math.cos(targetAngle) * heldRadius
      const targetZ = CENTER_Z + Math.sin(targetAngle) * heldRadius
      const targetSpeed = RING_ANGULAR_SPEED * heldRadius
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
          `speed=${Math.hypot(velocityX, velocityZ).toFixed(2)} target=${(RING_ANGULAR_SPEED * radius).toFixed(2)} ` +
          `floorAngle=${floorAngle.toFixed(3)} t=${Date.now()}`
      )
    }
  })
}
