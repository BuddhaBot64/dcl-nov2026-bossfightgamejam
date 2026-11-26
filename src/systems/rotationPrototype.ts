import {
  Entity,
  engine,
  ColliderLayer,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  Physics,
  TriggerArea,
  Transform
} from '@dcl/sdk/ecs'
import { inputSystem, triggerAreaEventsSystem } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

const CENTER_X = 24
const CENTER_Z = 24
const MARKER_RADIUS = 18
const MARKER_RADII = [6, 12, MARKER_RADIUS, 21]
const RING_ANGULAR_SPEED = 0.12
const REFERENCE_RING_SPEED = 0.18
const REFERENCE_CARRY_FORCE = 20.25
const CARRY_FORCE_TRIM = -0.2
const CARRY_FORCE = REFERENCE_CARRY_FORCE * (RING_ANGULAR_SPEED / REFERENCE_RING_SPEED) + CARRY_FORCE_TRIM
const TWO_PI = Math.PI * 2
const FIRE_WALL_COUNT = 3
const FIRE_WALL_DAMAGE = 50
const TEST_HEALTH_MAX = 100

type FireWall = { entity: Entity; trigger: Entity; baseAngle: number }

export function setupRotationPrototype(onPlayerDamage?: (amount: number) => void): void {
  const floor = engine.addEntity()
  Transform.create(floor, {
    position: Vector3.create(CENTER_X, 0.08, CENTER_Z),
    scale: Vector3.create(23, 0.18, 23)
  })
  MeshCollider.setCylinder(floor, 1, 1)

  // Keep the physics surface fixed, and rotate only this thin visual layer so
  // the checkerboard follows the marker ring without moving the collider.
  const checkerSurface = engine.addEntity()
  Transform.create(checkerSurface, {
    position: Vector3.create(CENTER_X, 0.18, CENTER_Z),
    scale: Vector3.create(23, 0.02, 23)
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

  // Four cyan markers at each test radius show how linear carry varies inward
  // and outward as the floor turns counter-clockwise.
  const floorMarkers: { entity: Entity; startAngle: number; radius: number }[] = []
  for (const radius of MARKER_RADII) {
    for (let i = 0; i < 4; i++) {
      const marker = engine.addEntity()
      Transform.create(marker, {
        position: Vector3.create(CENTER_X + radius, 0.3, CENTER_Z),
        scale: Vector3.create(1.1, 0.22, 1.1)
      })
      MeshRenderer.setBox(marker)
      Material.setPbrMaterial(marker, {
        albedoColor: Color4.create(0.15, 0.9, 0.85, 1),
        emissiveColor: Color4.create(0.05, 0.45, 0.4, 1),
        emissiveIntensity: 0.65
      })
      floorMarkers.push({ entity: marker, startAngle: (i * TWO_PI) / 4, radius })
    }
  }

  let elapsed = 0
  let testHealth = TEST_HEALTH_MAX
  const fireWalls: FireWall[] = []
  for (let i = 0; i < FIRE_WALL_COUNT; i++) {
    const angle = (i * TWO_PI) / FIRE_WALL_COUNT
    const radius = 12
    const position = Vector3.create(
      CENTER_X + Math.cos(angle) * radius,
      1.55,
      CENTER_Z + Math.sin(angle) * radius
    )
    const rotation = Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)

    const wall = engine.addEntity()
    Transform.create(wall, {
      position,
      rotation,
      scale: Vector3.create(24, 3, 0.45)
    })
    MeshRenderer.setBox(wall)
    Material.setPbrMaterial(wall, {
      albedoColor: Color4.create(1, 0.16, 0.04, 1),
      emissiveColor: Color3.create(0.8, 0.06, 0.01),
      emissiveIntensity: 1.5
    })

    // Keep damage sensing separate from the physical wall collider. It only
    // reacts to the local player and records the confirmed 50 HP test hit.
    const trigger = engine.addEntity()
    Transform.create(trigger, {
      position,
      rotation,
      scale: Vector3.create(24, 3, 0.8)
    })
    TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
    triggerAreaEventsSystem.onTriggerEnter(trigger, (result) => {
      if (result.trigger?.entity !== engine.PlayerEntity || testHealth <= 0) return
      const previousHealth = testHealth
      testHealth = Math.max(0, testHealth - FIRE_WALL_DAMAGE)
      onPlayerDamage?.(FIRE_WALL_DAMAGE)
      console.log(`Fire wall test hit: ${FIRE_WALL_DAMAGE} damage (${previousHealth} -> ${testHealth}/${TEST_HEALTH_MAX} HP).`)
    })

    fireWalls.push({ entity: wall, trigger, baseAngle: angle })
  }
  console.log(`Fire wall test ready: ${FIRE_WALL_COUNT} rotating walls; ${TEST_HEALTH_MAX} HP; ${FIRE_WALL_DAMAGE} damage per contact.`)

  // Keep the collision surface stationary. Rotating a collider carries the
  // avatar inconsistently, so simulate the rotating floor as a conveyor force.
  const carryForceSource = engine.addEntity()
  let previousRadius: number | undefined
  let heldRadius: number | undefined
  engine.addSystem((dt: number) => {
    elapsed += dt
    const floorAngle = elapsed * RING_ANGULAR_SPEED
    Transform.getMutable(checkerSurface).rotation = Quaternion.fromEulerDegrees(
      0,
      (-floorAngle * 180) / Math.PI,
      0
    )

    for (const marker of floorMarkers) {
      const angle = marker.startAngle + floorAngle
      Transform.getMutable(marker.entity).position = Vector3.create(
        CENTER_X + Math.cos(angle) * marker.radius,
        0.3,
        CENTER_Z + Math.sin(angle) * marker.radius
      )
    }

    // Fire walls rotate clockwise, opposite to the floor markers.
    for (const wall of fireWalls) {
      const angle = wall.baseAngle - floorAngle
      const radius = 12
      const position = Vector3.create(
        CENTER_X + Math.cos(angle) * radius,
        1.55,
        CENTER_Z + Math.sin(angle) * radius
      )
      const rotation = Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)
      const wallTransform = Transform.getMutable(wall.entity)
      wallTransform.position = position
      wallTransform.rotation = rotation
      const triggerTransform = Transform.getMutable(wall.trigger)
      triggerTransform.position = position
      triggerTransform.rotation = rotation
    }

    // Apply a smooth tangential force only while the local player is over the
    // platform. This avoids updating the collider transform each frame.
    const playerPosition = Transform.getOrNull(engine.PlayerEntity)?.position
    if (playerPosition) {
      const dx = playerPosition.x - CENTER_X
      const dz = playerPosition.z - CENTER_Z
      const radius = Math.hypot(dx, dz)
      if (radius > 0.1 && radius < 22 && playerPosition.y < 2.5) {
        const isSteering = [
          InputAction.IA_FORWARD,
          InputAction.IA_BACKWARD,
          InputAction.IA_LEFT,
          InputAction.IA_RIGHT
        ].some((action) => inputSystem.isPressed(action))
        if (isSteering || heldRadius === undefined) heldRadius = radius

        const radialVelocity = previousRadius === undefined || dt <= 0
          ? 0
          : (radius - previousRadius) / dt
        // While the player steers, follow their chosen radius. Once they
        // release movement, damp drift around that exact radius; never snap
        // them toward one of the visual marker bands.
        const radialCorrection = isSteering
          ? 0
          : Math.max(-12, Math.min(12, ((heldRadius ?? radius) - radius) * 3 - radialVelocity * 2.5))
        const outwardX = dx / radius
        const outwardZ = dz / radius
        const tangentX = -outwardZ
        const tangentZ = outwardX
        // A rotating surface's linear speed is proportional to radius. Scale
        // carry the same way so players nearer the center don't get the full
        // marker-ring force and spin around too quickly.
        const tangentialCarry = CARRY_FORCE * (radius / MARKER_RADIUS)
        Physics.applyForceToPlayer(
          carryForceSource,
          Vector3.create(
            tangentX * tangentialCarry + outwardX * radialCorrection,
            0,
            tangentZ * tangentialCarry + outwardZ * radialCorrection
          )
        )
        previousRadius = radius
      } else {
        Physics.removeForceFromPlayer(carryForceSource)
        previousRadius = undefined
        heldRadius = undefined
      }
    }
  })
}
