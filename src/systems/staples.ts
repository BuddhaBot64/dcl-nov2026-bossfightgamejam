import { Entity, engine, GltfContainer, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, ATTACK_CONFIG } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { currentFloorAngle } from '../shared/arenaFloor'
import { stapleLine } from '../shared/attackPatterns'
import { AttackState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { yawToward } from './attackShapes'
import { healthView, isPinned, pinPlayer, reportDamage } from './health'
import { isLaunched } from './tonerBlast'

// Staple Burst (owner request 2026-11-29): the printer fires staples up like
// mortar shots. Each comes down on its own red crosshair, along a line from the
// printer to the edge of the arena through every player it aimed at (the server
// picks the lines, see attackServer.ts). A staple hurts whoever is in its
// crosshair at the moment it lands, and only then. Everything rides the floor:
// a player who stands still is carried along with their crosshair.

const MODEL = 'assets/models/arena/staple.glb' // tools/gen-staple.js, like the crosshair
const CROSSHAIR_TEXTURE = 'assets/images/staple-crosshair.png'
const MUZZLE_Y = 3.6 // top of the printer
const MUZZLE_R = 0.5
const MARKER_Y = 0.24
const LANDED_Y = 0.05 // prongs sunk into the floor
/** A landing noticed this late (tab hidden) hits nobody. */
const LATE_MS = 300
const FLASH_MS = 200
/** Crosshair pulse: period, and in the last moments before its staple lands. */
const PULSE_MS = 400
const PULSE_FAST_MS = 150
const PULSE_FAST_FROM_MS = 450

type Look = 'dim' | 'bright' | 'flash'
type Staple = { model: Entity; marker: Entity; angle: number; r: number; launchAt: number; landAt: number; landed: boolean; look: Look | '' }

const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)

function setLook(s: Staple, look: Look): void {
  if (s.look === look) return
  s.look = look
  const texture = Material.Texture.Common({ src: CROSSHAIR_TEXTURE })
  Material.setPbrMaterial(s.marker, {
    texture,
    emissiveTexture: texture,
    albedoColor: look === 'flash' ? Color4.White() : Color4.create(1, 0.1, 0.1, 1),
    emissiveColor: look === 'flash' ? Color3.create(1, 0.9, 0.7) : Color3.create(1, 0.05, 0.02),
    emissiveIntensity: look === 'dim' ? 1.2 : 4,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    metallic: 0,
    roughness: 1,
    castShadows: false
  })
}

export function setupStaples(): void {
  const cfg = ATTACK_CONFIG.stapleBurst
  // Turns with the floor; staples and crosshairs are placed in its space.
  const root = engine.addEntity()
  Transform.create(root, { position: Vector3.create(ARENA_CENTER.x, ARENA_Y, ARENA_CENTER.z) })

  const pool: Staple[] = []
  let used = 0 // pool[0..used) belong to the current attack
  let endsAt = 0
  let lastId = ''

  function grow(): void {
    const model = engine.addEntity()
    Transform.create(model, { parent: root, scale: Vector3.Zero() })
    GltfContainer.create(model, { src: MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    const marker = engine.addEntity()
    Transform.create(marker, { parent: root, rotation: FLAT, scale: Vector3.Zero() })
    MeshRenderer.setPlane(marker)
    const s: Staple = { model, marker, angle: 0, r: 0, launchAt: 0, landAt: 0, landed: false, look: '' }
    setLook(s, 'dim')
    pool.push(s)
  }
  // One line's worth up front, so the first attack doesn't wait for the model.
  for (let i = 0; i < cfg.perLine; i++) grow()

  function clear(): void {
    for (let i = 0; i < used; i++) {
      Transform.getMutable(pool[i].model).scale = Vector3.Zero()
      Transform.getMutable(pool[i].marker).scale = Vector3.Zero()
    }
    used = 0
  }

  function land(s: Staple, now: number, floorAngle: number): void {
    s.landed = true
    const t = Transform.getMutable(s.model)
    t.scale = Vector3.One()
    t.position = Vector3.create(Math.cos(s.angle) * s.r, LANDED_Y, Math.sin(s.angle) * s.r)
    setLook(s, 'flash')
    if (now - s.landAt > LATE_MS) return

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const health = healthView()
    if (!player || !isOnArenaLevel(player.y, 3) || !health || health.knockedOutMs > 0 || health.invulnerable) return
    if (isPinned() || isLaunched()) return // one staple pins; the next ones don't add to it
    const a = s.angle + floorAngle
    const off = Math.hypot(ARENA_CENTER.x + Math.cos(a) * s.r - player.x, ARENA_CENTER.z + Math.sin(a) * s.r - player.z)
    if (off > cfg.hitRadius) return
    reportDamage('stapleBurst')
    pinPlayer(cfg.pinMs)
    console.log(`[CLIENT] hit by staple at r ${s.r.toFixed(1)} (${off.toFixed(2)} m from its centre, ${Math.round(now - s.landAt)} ms after landing): pinned`)
  }

  engine.addSystem(() => {
    const state = [...engine.getEntitiesWith(AttackState)][0]?.[1]
    const now = serverNow()
    const id = state ? `${state.seq}:${state.seed}` : ''
    // The server blanks the attack when the stage ends: everything in flight goes.
    if (used > 0 && (!state || state.kind !== 'stapleBurst' || id !== lastId || now > endsAt)) clear()

    if (state && state.kind === 'stapleBurst' && id !== lastId) {
      lastId = id
      endsAt = Number(state.endsAt)
      if (now < endsAt) {
        for (const angle of state.targets) {
          for (const step of stapleLine()) {
            if (used === pool.length) grow()
            const s = pool[used++]
            s.angle = angle
            s.r = step.r
            s.launchAt = Number(state.telegraphAt) + step.delayMs
            s.landAt = Number(state.executeAt) + step.delayMs
            s.landed = false
            setLook(s, 'dim')
            Transform.getMutable(s.marker).position = Vector3.create(Math.cos(angle) * step.r, MARKER_Y, Math.sin(angle) * step.r)
          }
        }
      }
    }
    if (used === 0) return

    const floorAngle = currentFloorAngle(now)
    Transform.getMutable(root).rotation = yawToward(floorAngle)

    for (let i = 0; i < used; i++) {
      const s = pool[i]
      if (!s.landed && now >= s.landAt) land(s, now, floorAngle)
      const marker = Transform.getMutable(s.marker)
      const size = cfg.hitRadius * 2

      if (s.landed) {
        const left = Math.max(0, 1 - (now - s.landAt) / FLASH_MS) // flash closing on the staple
        marker.scale = Vector3.create(size * left, size * left, 1)
        continue
      }

      // Crosshair: up from the start of the warning, pulsing faster as its staple comes down.
      const left = s.landAt - now
      const wave = Math.sin((left / (left < PULSE_FAST_FROM_MS ? PULSE_FAST_MS : PULSE_MS)) * Math.PI * 2)
      setLook(s, wave > 0 ? 'bright' : 'dim')
      const scale = size * (0.9 + 0.1 * wave)
      marker.scale = Vector3.create(scale, scale, 1)

      // Staple: one arc from the printer, up to apexY and down on the crosshair, prongs first.
      if (now < s.launchAt) continue
      const t = (now - s.launchAt) / (s.landAt - s.launchAt)
      const up = Math.sqrt(cfg.apexY - MUZZLE_Y)
      const k = up + Math.sqrt(cfg.apexY - LANDED_Y) // y = apex - (k t - up)^2
      const y = cfg.apexY - (k * t - up) ** 2
      const vy = -2 * k * (k * t - up)
      const vr = s.r - MUZZLE_R
      const r = MUZZLE_R + vr * t
      const model = Transform.getMutable(s.model)
      model.scale = Vector3.One()
      model.position = Vector3.create(Math.cos(s.angle) * r, y, Math.sin(s.angle) * r)
      model.rotation = Quaternion.multiply(yawToward(s.angle), Quaternion.fromEulerDegrees(0, 0, (Math.atan2(vr, -vy) * 180) / Math.PI))
    }
  })
}
