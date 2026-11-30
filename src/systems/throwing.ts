import {
  Entity,
  engine,
  InputAction,
  MainCamera,
  Material,
  MeshRenderer,
  PlayerIdentityData,
  PointerEventsResult,
  PointerEventType,
  PrimaryPointerInfo,
  Transform,
  UiCanvasInformation
} from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { AMMO_CONFIG, BURNING_CONFIG, PRINTER_ENTITY_NAME, PRINTER_HITBOX } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { encounterRoom, PlayerAmmo } from '../shared/encounterSchemas'
import { playPaperHit, playPaperPickup, playPaperThrow } from './audio'
import { passesBurningBasket } from './baskets'
import { currentEncounter, isFighting } from './encounterClient'
import { placeBallTrail } from './fireEffects'
import { isLocallyKnockedOut } from './health'

// Mouse-aimed paper-ball throwing (GDD §6.2-6.4), built on the Phase 1 aim
// prototype. Ammo is the server's: the client predicts it for responsiveness,
// asks the server to approve each throw, and reports a hit only when its ball
// passes through the printer's hit box. The server matches hits to approved
// throws, so a hit can never cost nothing.

const ARENA_MIN = 0.5
const ARENA_MAX = 47.5
/** Where throws aimed at the floor land. */
const AIM_Y = ARENA_Y + 0.1
const DEBUG_THROWS = false // log misses and aim origin
const DEBUG_AIM_AT_PRINTER = false // test only: preview tools cannot move the cursor

/** Size of a burning ball (a plain one is 0.22 m). */
const BURNING_BALL = 0.36

type Shot = { id: number; entity: Entity; start: Vector3; target: Vector3; elapsed: number; duration: number; burning: boolean }

let predictedAmmo = 0
let syncedAmmo = -1

/** Ammo to show on the HUD: the server's value adjusted for throws still in transit. */
export function displayedAmmo(): number | null {
  return syncedAmmo < 0 ? null : Math.max(0, predictedAmmo)
}

function myAmmoRecord(): number | null {
  const me = PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
  if (!me) return null
  for (const [, a] of engine.getEntitiesWith(PlayerAmmo)) if (a.address === me) return a.ammo
  return null
}

function clamp(v: number): number {
  return Math.max(ARENA_MIN, Math.min(ARENA_MAX, v))
}

function insidePrinter(printer: Entity | null, p: Vector3): boolean {
  if (!printer) return false
  const t = Transform.getOrNull(printer)
  if (!t) return false
  // Into the printer's own space: undo its position, yaw (it only ever turns
  // about Y) and uniform scale, so the hit box grows with the printer
  // (DCL yaw: local +Z turns toward world +X).
  const yaw = 2 * Math.atan2(t.rotation.y, t.rotation.w)
  const dx = (p.x - t.position.x) / t.scale.x
  const dz = (p.z - t.position.z) / t.scale.x
  const local = {
    x: dx * Math.cos(yaw) - dz * Math.sin(yaw),
    y: (p.y - t.position.y) / t.scale.x,
    z: dx * Math.sin(yaw) + dz * Math.cos(yaw)
  }
  const b = PRINTER_HITBOX
  return local.x >= b.minX && local.x <= b.maxX && local.y >= b.minY && local.y <= b.maxY && local.z >= b.minZ && local.z <= b.maxZ
}

function ball(color: Color4, scale: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { scale: Vector3.create(scale, scale, scale) })
  MeshRenderer.setSphere(e)
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: 0.6 })
  return e
}

export function setupThrowing(): void {
  const reticle = ball(Color4.create(1, 0.85, 0.1, 1), 0.3)
  Transform.getMutable(reticle).scale = Vector3.create(0.6, 0.05, 0.6) // flat ring-ish disc
  MeshRenderer.setCylinder(reticle, 1, 1)

  const shots: Shot[] = []
  let aim = Vector3.create(24, AIM_Y, 24)
  let lastRootTimestamp = 0
  let lastThrowAt = 0
  let nextThrowId = 1
  let printer: Entity | null = null
  let lastAimLog = 0

  engine.addSystem((dt: number) => {
    if (!printer) printer = engine.getEntityOrNullByName(PRINTER_ENTITY_NAME)

    // Server ammo, with local prediction between updates.
    const server = myAmmoRecord()
    if (server !== null && server !== syncedAmmo) {
      const p = currentEncounter()?.phase
      if (syncedAmmo >= 0 && server > syncedAmmo && isFighting() && (p === 'stage' || p === 'activation')) playPaperPickup()
      syncedAmmo = server
      predictedAmmo = server
    }

    // Aim: cursor ray onto the floor plane (fallback: screen mapping).
    const pointer = PrimaryPointerInfo.getOrNull(engine.RootEntity)
    // The cursor ray starts at the camera actually rendering: the arena's
    // virtual camera when one is active, not the player's default camera.
    const virtualCam = MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity
    const camera = (virtualCam ? Transform.getOrNull(virtualCam as Entity) : null) ?? Transform.getOrNull(engine.CameraEntity)
    if (DEBUG_THROWS && pointer && camera && Date.now() - lastAimLog > 3000) {
      lastAimLog = Date.now()
      const real = Transform.getOrNull(engine.CameraEntity)?.position
      console.log(`[CLIENT] aim: ray origin (${camera.position.x.toFixed(1)},${camera.position.y.toFixed(1)},${camera.position.z.toFixed(1)}) player-camera (${real?.x.toFixed(1)},${real?.y.toFixed(1)},${real?.z.toFixed(1)}) aim (${aim.x.toFixed(1)},${aim.z.toFixed(1)})`)
    }
    const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
    const ray = pointer?.worldRayDirection
    const screen = pointer?.screenCoordinates
    if (screen && canvas && canvas.width > 0 && canvas.height > 0) {
      const w = ARENA_MAX - ARENA_MIN
      aim = Vector3.create(clamp(ARENA_MIN + (screen.x / canvas.width) * w), AIM_Y, clamp(ARENA_MAX - (screen.y / canvas.height) * w))
    }
    if (camera && ray && ray.y < -0.001) {
      const d = (ARENA_Y - camera.position.y) / ray.y
      if (d > 0) aim = Vector3.create(clamp(camera.position.x + ray.x * d), AIM_Y, clamp(camera.position.z + ray.z * d))
    }
    const player = Transform.getOrNull(engine.PlayerEntity)
    const inArena = !!player && isOnArenaLevel(player.position.y)
    const phase = currentEncounter()?.phase
    const armed = inArena && phase === 'stage' && isFighting() && !isLocallyKnockedOut()
    const r = Transform.getMutable(reticle)
    r.position = aim
    r.scale = armed ? Vector3.create(0.6, 0.05, 0.6) : Vector3.create(0, 0, 0)

    // Clicks on empty ground arrive on the root entity.
    let newest = lastRootTimestamp
    const now = Date.now()
    for (const cmd of PointerEventsResult.get(engine.RootEntity)) {
      if (cmd.timestamp <= lastRootTimestamp) continue
      newest = Math.max(newest, cmd.timestamp)
      if (cmd.state !== PointerEventType.PET_DOWN || cmd.button !== InputAction.IA_POINTER) continue
      if (!armed || !player || !isStateSyncronized()) continue
      if (now - lastThrowAt < AMMO_CONFIG.throwCooldownMs || predictedAmmo <= 0) continue
      lastThrowAt = now
      predictedAmmo -= 1
      playPaperThrow()
      const id = nextThrowId++
      encounterRoom.send('throwPaper', { throwId: id })
      const start = Vector3.create(player.position.x, player.position.y + 1.2, player.position.z)
      // Aim where the click actually landed (the cursor position is reported a
      // frame late); fall back to the reticle if the click hit nothing.
      const clicked = cmd.hit?.position
      const printerPos = printer ? Transform.getOrNull(printer)?.position : undefined
      const target = DEBUG_AIM_AT_PRINTER && printerPos
        ? Vector3.create(printerPos.x, AIM_Y, printerPos.z)
        : clicked && (cmd.hit?.length ?? 0) > 0
        ? Vector3.create(clamp(clicked.x), Math.max(AIM_Y, clicked.y), clamp(clicked.z))
        : aim
      const flat = Math.hypot(target.x - start.x, target.z - start.z)
      const duration = Math.max(0.25, flat / AMMO_CONFIG.projectileSpeed)
      const entity = ball(Color4.create(1, 1, 1, 1), 0.22)
      Transform.getMutable(entity).position = start
      shots.push({ id, entity, start, target, elapsed: 0, duration, burning: false })
    }
    lastRootTimestamp = newest

    // Fly the balls; a ball inside the printer's box is a hit, otherwise it
    // disappears when it lands (GDD §6.2).
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]
      s.elapsed += dt
      const t = Math.min(s.elapsed / s.duration, 1)
      const pos = Vector3.create(
        s.start.x + (s.target.x - s.start.x) * t,
        s.start.y + (s.target.y - s.start.y) * t + 4 * AMMO_CONFIG.arcHeight * t * (1 - t),
        s.start.z + (s.target.z - s.start.z) * t
      )
      const ball = Transform.getMutable(s.entity)
      if (!s.burning && passesBurningBasket(ball.position, pos, BURNING_CONFIG.igniteRadius)) {
        s.burning = true
        ball.scale = Vector3.create(BURNING_BALL, BURNING_BALL, BURNING_BALL)
        Material.setPbrMaterial(s.entity, {
          albedoColor: Color4.create(1, 0.35, 0.05, 1),
          emissiveColor: Color4.create(1, 0.4, 0.05, 1),
          emissiveIntensity: 2
        })
        console.log(`[CLIENT] paper ball ${s.id} caught fire`)
      }
      ball.position = pos
      const hit = insidePrinter(printer, pos)
      if (hit) {
        playPaperHit()
        encounterRoom.send('reportHit', { throwId: s.id, burning: s.burning })
        console.log(`[CLIENT] paper ball ${s.id} hit the printer${s.burning ? ' (burning)' : ''}`)
      }
      if (!hit && t >= 1 && DEBUG_THROWS) {
        const pt = printer ? Transform.getOrNull(printer)?.position : undefined
        console.log(
          `[CLIENT] ball ${s.id} missed: from (${s.start.x.toFixed(1)},${s.start.z.toFixed(1)}) to (${s.target.x.toFixed(1)},${s.target.z.toFixed(1)}); ` +
            `printer ${printer ? `at (${pt?.x.toFixed(1)},${pt?.z.toFixed(1)})` : 'NOT FOUND'}`
        )
      }
      if (hit || t >= 1) {
        engine.removeEntity(s.entity)
        shots.splice(i, 1)
      }
    }
    const lastBurning = [...shots].reverse().find((s) => s.burning)
    placeBallTrail(lastBurning && Transform.get(lastBurning.entity).position)
  })
}
