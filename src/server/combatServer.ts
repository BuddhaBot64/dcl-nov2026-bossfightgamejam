import { Entity, engine, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { AMMO_CONFIG, BUNDLE_CLAIM_RADIUS } from '../config/encounterConfig'
import { AMMO_DUMPS } from '../config/arenaLayout'
import { floorToWorld } from '../shared/floor'
import { isKnockedOut } from './healthServer'
import { BUNDLE_SYNC_BASE, encounterRoom, EncounterState, PaperBundle, PlayerAmmo } from '../shared/encounterSchemas'

// Server-side ammunition and paper bundles (GDD §5.3, §6.2):
// - every player has a server-owned ammo count (cap 5)
// - a throw is approved only in a stage, with ammo, outside the cooldown
// - a reported hit must match an approved, unused, recent throw (one hit each)
// - bundles give +3 (capped), single-claim, proximity-checked, no respawn
// Ammo and bundles reset when a new encounter starts.

const short = (a: string) => a.slice(0, 6)
const key = (a: string) => a.toLowerCase()

function safe<T extends unknown[]>(name: string, fn: (...args: T) => void): (...args: T) => void {
  return (...args: T) => {
    try {
      fn(...args)
    } catch (error) {
      console.log(`[SERVER] combat error in ${name}: ${(error as Error)?.stack ?? error}`)
    }
  }
}

function serverPosition(address: string): { x: number; z: number } | null {
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (key(identity.address) !== key(address)) continue
    const t = Transform.getOrNull(entity)
    return t ? { x: t.position.x, z: t.position.z } : null
  }
  return null
}

function currentPhase(): string {
  for (const [, s] of engine.getEntitiesWith(EncounterState)) return s.phase
  return 'ready'
}

export function setupCombatServer(): { consumeThrowForHit: (address: string, throwId: number) => boolean } {
  const serverOnly = (change: { senderAddress: string }) => change.senderAddress === AUTH_SERVER_PEER_ID
  PlayerAmmo.validateBeforeChange(serverOnly)
  PaperBundle.validateBeforeChange(serverOnly)

  // Per-player ammo entities, matched by address (never by sync id).
  const ammoEntities = new Map<string, Entity>()
  function ammoEntity(address: string): Entity {
    const existing = ammoEntities.get(key(address))
    if (existing && PlayerAmmo.getOrNull(existing)) return existing
    const entity = engine.addEntity()
    PlayerAmmo.create(entity, { address: key(address), ammo: AMMO_CONFIG.startingAmmo })
    syncEntity(entity, [PlayerAmmo.componentId])
    ammoEntities.set(key(address), entity)
    return entity
  }

  const bundles: Entity[] = AMMO_DUMPS.map((_, i) => {
    const entity = engine.addEntity()
    PaperBundle.create(entity, { bundleId: i, available: true })
    syncEntity(entity, [PaperBundle.componentId], BUNDLE_SYNC_BASE + i)
    return entity
  })

  // Approved throws not yet matched to a hit: address -> throwId -> approvedAt
  const approvedThrows = new Map<string, Map<number, number>>()
  // Taken bundles and when they come back.
  const bundleRespawnAt = new Map<number, number>()
  const lastThrowAt = new Map<string, number>()

  function resetForNewEncounter(): void {
    for (const [, entity] of ammoEntities) {
      const a = PlayerAmmo.getMutableOrNull(entity)
      if (a) a.ammo = AMMO_CONFIG.startingAmmo
    }
    for (const b of bundles) PaperBundle.getMutable(b).available = true
    bundleRespawnAt.clear()
    approvedThrows.clear()
    lastThrowAt.clear()
    console.log('[SERVER] combat reset: ammo and paper bundles restored.')
  }

  encounterRoom.onMessage('throwPaper', safe('throwPaper', (data, context) => {
    if (!context) return
    if (currentPhase() !== 'stage') return
    if (isKnockedOut(context.from)) return // knocked-out players can't throw
    const now = Date.now()
    const who = key(context.from)
    if (now - (lastThrowAt.get(who) ?? 0) < AMMO_CONFIG.throwCooldownMs) return
    const ammo = PlayerAmmo.getMutable(ammoEntity(who))
    if (ammo.ammo <= 0) return
    ammo.ammo -= 1
    lastThrowAt.set(who, now)
    let mine = approvedThrows.get(who)
    if (!mine) approvedThrows.set(who, (mine = new Map()))
    mine.set(data.throwId, now)
  }))

  encounterRoom.onMessage('claimBundle', safe('claimBundle', (data, context) => {
    if (!context) return
    const phase = currentPhase()
    if (phase !== 'stage' && phase !== 'activation') return
    const bundle = bundles[data.bundleId]
    if (!bundle || !PaperBundle.get(bundle).available) return
    const ammo = PlayerAmmo.getMutable(ammoEntity(context.from))
    if (ammo.ammo >= AMMO_CONFIG.maxAmmo) return // full: leave it for someone else
    const pos = serverPosition(context.from)
    const target = floorToWorld(AMMO_DUMPS[data.bundleId]) // bundles ride the floor
    if (pos && Math.hypot(pos.x - target.x, pos.z - target.z) > BUNDLE_CLAIM_RADIUS) return // client retries
    PaperBundle.getMutable(bundle).available = false
    bundleRespawnAt.set(data.bundleId, Date.now() + AMMO_CONFIG.bundleRespawnMs)
    ammo.ammo = Math.min(AMMO_CONFIG.maxAmmo, ammo.ammo + AMMO_CONFIG.ammoPerBundle)
    console.log(`[SERVER] bundle ${data.bundleId} -> ${short(context.from)} (ammo ${ammo.ammo})`)
  }))

  // Give every present player an ammo record; reset when an encounter starts.
  let lastPhase = currentPhase()
  let lastRoster = 0
  engine.addSystem(safe('combatSystem', () => {
    const now = Date.now()
    if (now - lastRoster > 1000) {
      lastRoster = now
      for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) ammoEntity(identity.address)
      // Forget approved throws that never produced a hit.
      for (const [, mine] of approvedThrows) for (const [id, at] of mine) if (now - at > AMMO_CONFIG.throwHitWindowMs) mine.delete(id)
    }
    const phase = currentPhase()
    for (const [id, at] of bundleRespawnAt) {
      if (now < at) continue
      bundleRespawnAt.delete(id)
      PaperBundle.getMutable(bundles[id]).available = true
    }
    if (phase !== lastPhase) {
      if (phase === 'countdown') resetForNewEncounter()
      lastPhase = phase
    }
  }))

  console.log('[SERVER] combat ready.')

  return {
    consumeThrowForHit(address: string, throwId: number): boolean {
      const mine = approvedThrows.get(key(address))
      const at = mine?.get(throwId)
      if (at === undefined || Date.now() - at > AMMO_CONFIG.throwHitWindowMs) return false
      mine!.delete(throwId)
      return true
    }
  }
}
