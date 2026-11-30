import { engine, InputModifier, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER, HEALTH_CONFIG } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { encounterRoom, PlayerHealth } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { currentFloorAngle } from './rotationPrototype'
import { currentEncounter, isFighting } from './encounterClient'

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

/** Unlock early, e.g. when a knockback has run out. */
export function unpinPlayer(): void {
  pinnedUntilLocal = 0
}

export function isPinned(): boolean {
  return Date.now() < pinnedUntilLocal
}

export function isLocallyKnockedOut(): boolean {
  return (healthView()?.knockedOutMs ?? 0) > 0
}

/** Report that a damage source touched the local player. The server decides. */
export function reportDamage(source: string): void {
  if (!isStateSyncronized() || currentEncounter()?.phase !== 'stage' || !isFighting()) return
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
    ARENA_Y + 0.4,
    ARENA_CENTER.z + Math.sin(best) * HEALTH_CONFIG.respawnRadius
  )
}

/** Arena extent: inside the perimeter wall, on the arena level (matches the server's participant check). */
const ARENA_RADIUS = 23.5

type InputLock = 'none' | 'noJump' | 'frozen'
let inputLock: InputLock = 'none'

/** The only place that writes the player's InputModifier, so the locks can't clobber each other. */
function setInputLock(lock: InputLock): void {
  if (lock === inputLock) return
  inputLock = lock
  if (lock === 'none') {
    InputModifier.deleteFrom(engine.PlayerEntity)
    return
  }
  InputModifier.createOrReplace(engine.PlayerEntity, {
    mode: InputModifier.Mode.Standard(
      lock === 'frozen' ? { disableAll: true } : { disableJump: true, disableDoubleJump: true, disableGliding: true }
    )
  })
}

export function setupHealth(): void {
  let lastRespawnCount = -1
  let lastHp = -1
  engine.addSystem(() => {
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    // No jumping on the arena level (GDD 4.1). Height alone decides it, so it
    // also holds right up against the perimeter wall and before the server has
    // a health record for us.
    const onArenaLevel = !!p && isOnArenaLevel(p.y)

    const h = myHealth()
    if (!h) {
      setInputLock(onArenaLevel ? 'noJump' : 'none')
      return
    }

    if (h.hp !== lastHp) {
      if (lastHp >= 0) console.log(`[CLIENT] health ${lastHp} -> ${h.hp}`)
      lastHp = h.hp
    }

    // Knockout, pins and respawns only apply to a player in the arena. Someone
    // who reloaded mid-knockout is in the lounge now and must stay there (seen
    // in the 2-player test 2026-11-28: the respawn teleported them back in).
    const inArena = onArenaLevel && Math.hypot(p.x - ARENA_CENTER.x, p.z - ARENA_CENTER.z) < ARENA_RADIUS

    // Freeze while knocked out or pinned (gravity and the floor still carry the avatar).
    const shouldFreeze = inArena && (Number(h.knockedOutUntil) > serverNow() || isPinned())
    setInputLock(shouldFreeze ? 'frozen' : onArenaLevel ? 'noJump' : 'none')

    // Respawn: the server bumped respawnCount -> move to a safe spot.
    if (lastRespawnCount >= 0 && h.respawnCount !== lastRespawnCount && inArena) {
      const spot = respawnSpot()
      console.log(`[CLIENT] respawning at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`)
      void movePlayerTo({ newRelativePosition: spot, cameraTarget: Vector3.create(ARENA_CENTER.x, ARENA_Y + 1, ARENA_CENTER.z) })
    }
    lastRespawnCount = h.respawnCount
  })
}
