import { engine, InputAction, InputModifier, PlayerIdentityData, PointerEventType, Transform, inputSystem } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER, HEALTH_CONFIG } from '../config/encounterConfig'
import { encounterRoom, PlayerHealth } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { currentFloorAngle } from './rotationPrototype'
import { currentEncounter } from './encounterClient'

// Client side of player health. The server owns the numbers; this file
// reports hits, freezes the player while knocked out, and moves them to a safe
// spot (a gap between the fire-wall paths) when the server respawns them.

export type HealthView = { hp: number; knockedOutMs: number; invulnerable: boolean }

function myHealth() {
  const me = PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
  if (!me) return undefined
  for (const [, h] of engine.getEntitiesWith(PlayerHealth)) if (h.address === me) return h
  return undefined
}

/** What the HUD should show, or null before the server has a record for us. */
export function healthView(): HealthView | null {
  const h = myHealth()
  if (!h) return null
  const now = serverNow()
  return {
    hp: h.hp,
    knockedOutMs: Math.max(0, Number(h.knockedOutUntil) - now),
    invulnerable: Number(h.invulnerableUntil) > now
  }
}

let pinnedUntilLocal = 0

/** Staple Burst: hold the player in place (they can still aim and throw, GDD §7.2). */
export function pinPlayer(ms: number): void {
  pinnedUntilLocal = Math.max(pinnedUntilLocal, Date.now() + ms)
}

export function isPinned(): boolean {
  return Date.now() < pinnedUntilLocal
}

export function isLocallyKnockedOut(): boolean {
  return (healthView()?.knockedOutMs ?? 0) > 0
}

/** Report that a damage source touched the local player. The server decides. */
export function reportDamage(source: string): void {
  if (!isStateSyncronized() || currentEncounter()?.phase !== 'stage') return
  const view = healthView()
  if (!view || view.knockedOutMs > 0 || view.invulnerable) return
  encounterRoom.send('reportDamage', { source })
}

/** Gap between the fire-wall paths nearest the player (walls at 0/120/240 deg). */
function respawnSpot(): Vector3 {
  const floorAngle = currentFloorAngle()
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  const playerAngle = p ? Math.atan2(p.z - ARENA_CENTER.z, p.x - ARENA_CENTER.x) : 0
  let best = 0
  let bestDiff = Infinity
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 3 + (k * 2 * Math.PI) / 3 - floorAngle
    const diff = Math.abs(Math.atan2(Math.sin(a - playerAngle), Math.cos(a - playerAngle)))
    if (diff < bestDiff) {
      bestDiff = diff
      best = a
    }
  }
  return Vector3.create(
    ARENA_CENTER.x + Math.cos(best) * HEALTH_CONFIG.respawnRadius,
    0.4,
    ARENA_CENTER.z + Math.sin(best) * HEALTH_CONFIG.respawnRadius
  )
}

/** Arena extent: inside the perimeter wall, below the lounge (matches the server's participant check). */
const ARENA_RADIUS = 23.5
const ARENA_MAX_Y = 6

export function setupHealth(): void {
  // TEMP DEBUG (collider check): key 4 fakes a knockout's client side - 3 s freeze, then the respawn teleport.
  let debugRespawnAt = 0
  engine.addSystem(() => {
    if (inputSystem.isTriggered(InputAction.IA_ACTION_6, PointerEventType.PET_DOWN)) {
      pinPlayer(3000)
      debugRespawnAt = Date.now() + 3000
      console.log('[DEBUG] fake knockout')
    }
    if (debugRespawnAt && Date.now() >= debugRespawnAt) {
      debugRespawnAt = 0
      const spot = respawnSpot()
      console.log('[DEBUG] fake respawn at ' + spot.x.toFixed(1) + ', ' + spot.z.toFixed(1))
      void movePlayerTo({ newRelativePosition: spot, cameraTarget: Vector3.create(ARENA_CENTER.x, 1, ARENA_CENTER.z) })
    }
  })
  let frozen = false
  let lastRespawnCount = -1
  let lastHp = -1
  engine.addSystem(() => {
    const h = myHealth()
    if (!h) return

    if (h.hp !== lastHp) {
      if (lastHp >= 0) console.log(`[CLIENT] health ${lastHp} -> ${h.hp}`)
      lastHp = h.hp
    }

    // Knockout, pins and respawns only apply to a player in the arena. Someone
    // who reloaded mid-knockout is in the lounge now and must stay there (seen
    // in the 2-player test 2026-11-28: the respawn teleported them back in).
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    const inArena = !!p && p.y < ARENA_MAX_Y && Math.hypot(p.x - ARENA_CENTER.x, p.z - ARENA_CENTER.z) < ARENA_RADIUS

    // Freeze while knocked out or pinned (gravity and the floor still carry the avatar).
    const shouldFreeze = inArena && (Number(h.knockedOutUntil) > serverNow() || isPinned())
    if (shouldFreeze !== frozen) {
      frozen = shouldFreeze
      if (shouldFreeze) InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
      else InputModifier.deleteFrom(engine.PlayerEntity)
    }

    // Respawn: the server bumped respawnCount -> move to a safe spot.
    if (lastRespawnCount >= 0 && h.respawnCount !== lastRespawnCount && inArena) {
      const spot = respawnSpot()
      console.log(`[CLIENT] respawning at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`)
      void movePlayerTo({ newRelativePosition: spot, cameraTarget: Vector3.create(ARENA_CENTER.x, 1, ARENA_CENTER.z) })
    }
    lastRespawnCount = h.respawnCount
  })
}
