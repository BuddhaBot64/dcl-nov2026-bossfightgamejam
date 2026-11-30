import { Entity, engine, PlayerIdentityData } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { HEALTH_CONFIG } from '../config/encounterConfig'
import { anyBasketLit } from './basketServer'
import { isParticipant } from './participants'
import { statsFor } from './statsServer'
import { encounterRoom, EncounterState, PlayerHealth } from '../shared/encounterSchemas'

// Server-owned player health (GDD §11):
// - clients report what hit them; the server decides whether it counts:
//   only during a stage (no damage in activation), not while knocked out or
//   invulnerable, and not twice from the same source within a second
// - 0 HP -> knocked out for 3 s -> back to 100 HP with 2 s of invulnerability
//   (the client teleports itself to a safe respawn spot when respawnCount changes)
// - everyone is restored when a new encounter starts

const short = (a: string) => a.slice(0, 6)
const key = (a: string) => a.toLowerCase()

function safe<T extends unknown[]>(name: string, fn: (...args: T) => void): (...args: T) => void {
  return (...args: T) => {
    try {
      fn(...args)
    } catch (error) {
      console.log(`[SERVER] health error in ${name}: ${(error as Error)?.stack ?? error}`)
    }
  }
}

function currentPhase(): string {
  for (const [, s] of engine.getEntitiesWith(EncounterState)) return s.phase
  return 'ready'
}

/** For other server modules: is this player knocked out right now? */
export function isKnockedOut(address: string): boolean {
  for (const [, h] of engine.getEntitiesWith(PlayerHealth)) {
    if (h.address === key(address)) return Number(h.knockedOutUntil) > Date.now()
  }
  return false
}

/** For other server modules: can attacks affect this player right now (not knocked out, not invulnerable)? */
export function canBeHit(address: string): boolean {
  for (const [, h] of engine.getEntitiesWith(PlayerHealth)) {
    if (h.address === key(address)) return Number(h.knockedOutUntil) <= Date.now() && Number(h.invulnerableUntil) <= Date.now()
  }
  return false
}

export function setupHealthServer(): void {
  PlayerHealth.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)

  const records = new Map<string, Entity>()
  function record(address: string): Entity {
    const existing = records.get(key(address))
    if (existing && PlayerHealth.getOrNull(existing)) return existing
    const entity = engine.addEntity()
    PlayerHealth.create(entity, { address: key(address), hp: HEALTH_CONFIG.maxHealth, knockedOutUntil: 0, invulnerableUntil: 0, respawnCount: 0 })
    syncEntity(entity, [PlayerHealth.componentId])
    records.set(key(address), entity)
    return entity
  }

  const lastHitBySource = new Map<string, number>()

  encounterRoom.onMessage('reportDamage', safe('reportDamage', (data, context) => {
    if (!context) return
    if (currentPhase() !== 'stage' || !isParticipant(context.from)) return
    const amount = HEALTH_CONFIG.damage[data.source]
    if (amount === undefined || amount <= 0) return
    if (data.source === 'burningBin' && !anyBasketLit()) return
    const now = Date.now()
    const h = PlayerHealth.getMutable(record(context.from))
    if (Number(h.knockedOutUntil) > now || Number(h.invulnerableUntil) > now) return
    const sourceKey = `${key(context.from)}:${data.source}`
    if (now - (lastHitBySource.get(sourceKey) ?? 0) < HEALTH_CONFIG.sameSourceCooldownMs) return
    lastHitBySource.set(sourceKey, now)

    const stats = statsFor(context.from)
    stats.damage += Math.min(h.hp, amount)
    h.hp = Math.max(0, h.hp - amount)
    console.log(`[SERVER] ${short(context.from)} hit by ${data.source}: -${amount} -> ${h.hp} HP`)
    if (h.hp === 0) {
      h.knockedOutUntil = now + HEALTH_CONFIG.knockoutMs
      stats.knockouts += 1
      console.log(`[SERVER] ${short(context.from)} knocked out`)
    }
  }))

  let lastPhase = currentPhase()
  let lastRoster = 0
  engine.addSystem(safe('healthSystem', () => {
    const now = Date.now()
    if (now - lastRoster > 1000) {
      lastRoster = now
      for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) record(identity.address)
    }

    // Knocked-out players come back after the delay.
    for (const [, entity] of records) {
      const h = PlayerHealth.getOrNull(entity)
      if (!h || Number(h.knockedOutUntil) === 0 || now < Number(h.knockedOutUntil)) continue
      const m = PlayerHealth.getMutable(entity)
      m.hp = HEALTH_CONFIG.maxHealth
      m.knockedOutUntil = 0
      m.invulnerableUntil = now + HEALTH_CONFIG.invulnerableMs
      m.respawnCount += 1
      console.log(`[SERVER] ${short(m.address)} respawned (invulnerable ${HEALTH_CONFIG.invulnerableMs} ms)`)
    }

    const phase = currentPhase()
    if (phase !== lastPhase) {
      if (phase === 'countdown') {
        for (const [, entity] of records) {
          const m = PlayerHealth.getMutableOrNull(entity)
          if (!m) continue
          m.hp = HEALTH_CONFIG.maxHealth
          m.knockedOutUntil = 0
          m.invulnerableUntil = 0
        }
        lastHitBySource.clear()
      }
      lastPhase = phase
    }
  }))

  console.log('[SERVER] health ready.')
}
