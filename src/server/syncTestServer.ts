import { Entity, engine, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import {
  ATTACK_EVERY_MS,
  ATTACK_TELEGRAPH_MS,
  CLAIM_RADIUS,
  ENCOUNTER_MS,
  EncounterSync,
  HIT_COOLDOWN_MS,
  JAM_PER_HIT,
  PANEL_POSITION,
  PanelSync,
  PICKUP_POSITIONS,
  PickupSync,
  room,
  SyncIds
} from '../shared/syncTestSchemas'

const short = (address: string) => address.slice(0, 6)

function broadcast(kind: string, detail: string): void {
  console.log(`[SERVER] ${kind}: ${detail}`)
  room.send('syncEvent', { kind, detail, serverTime: Date.now() })
}

/** Server-verified position of a player, or null if the server has none. */
function playerPosition(address: string): { x: number; z: number } | null {
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address.toLowerCase() !== address.toLowerCase()) continue
    const transform = Transform.getOrNull(entity)
    return transform ? { x: transform.position.x, z: transform.position.z } : null
  }
  return null
}

/** Proximity check. A missing server-side transform is logged, not treated as
 *  "too far" (known SDK risk), and allowed for this test so it can be measured. */
function isNear(address: string, target: { x: number; z: number }, what: string): boolean {
  const pos = playerPosition(address)
  if (!pos) {
    console.log(`[SERVER] WARNING: no server-side position for ${short(address)}; allowing ${what} unverified.`)
    return true
  }
  const distance = Math.hypot(pos.x - target.x, pos.z - target.z)
  if (distance > CLAIM_RADIUS) {
    console.log(`[SERVER] rejected ${what} from ${short(address)}: ${distance.toFixed(1)} m away.`)
    return false
  }
  return true
}

function safe<T extends unknown[]>(name: string, fn: (...args: T) => void): (...args: T) => void {
  return (...args: T) => {
    try {
      fn(...args)
    } catch (error) {
      console.log(`[SERVER] error in ${name}: ${(error as Error)?.stack ?? error}`)
    }
  }
}

export function setupSyncTestServer(): void {
  const serverOnly = (change: { senderAddress: string }) => change.senderAddress === AUTH_SERVER_PEER_ID
  EncounterSync.validateBeforeChange(serverOnly)
  PickupSync.validateBeforeChange(serverOnly)
  PanelSync.validateBeforeChange(serverOnly)

  const encounter = engine.addEntity()
  EncounterSync.create(encounter, { phase: 'idle', endsAt: 0, jam: 0, result: '', attack: '', attackAt: 0, attackSeq: 0 })
  syncEntity(encounter, [EncounterSync.componentId], SyncIds.ENCOUNTER)

  const pickups: Entity[] = PICKUP_POSITIONS.map((_, i) => {
    const entity = engine.addEntity()
    PickupSync.create(entity, { pickupId: i, available: true, claimedBy: '' })
    syncEntity(entity, [PickupSync.componentId], SyncIds.PICKUP_BASE + i)
    return entity
  })

  const panel = engine.addEntity()
  PanelSync.create(panel, { active: false, activatedBy: '' })
  syncEntity(panel, [PanelSync.componentId], SyncIds.PANEL)

  const lastHitAt = new Map<string, number>()
  const jamByPlayer = new Map<string, number>()
  let nextAttackAt = 0
  let endedAt = 0

  function resetAll(): void {
    const state = EncounterSync.getMutable(encounter)
    state.phase = 'idle'
    state.endsAt = 0
    state.jam = 0
    state.result = ''
    state.attack = ''
    state.attackAt = 0
    for (const pickup of pickups) {
      const p = PickupSync.getMutable(pickup)
      p.available = true
      p.claimedBy = ''
    }
    const p = PanelSync.getMutable(panel)
    p.active = false
    p.activatedBy = ''
    lastHitAt.clear()
    jamByPlayer.clear()
    broadcast('reset', 'everything back to initial state')
  }

  room.onMessage('startEncounter', safe('startEncounter', (_data, context) => {
    if (!context) return
    const state = EncounterSync.getMutable(encounter)
    if (state.phase !== 'idle') {
      console.log(`[SERVER] ignored start from ${short(context.from)}: phase is ${state.phase}.`)
      return
    }
    const now = Date.now()
    state.phase = 'active'
    state.endsAt = now + ENCOUNTER_MS
    state.jam = 0
    nextAttackAt = now + 3_000
    broadcast('start', `started by ${short(context.from)}; ends at ${state.endsAt}`)
  }))

  room.onMessage('hitPrinter', safe('hitPrinter', (_data, context) => {
    if (!context) return
    const state = EncounterSync.getMutable(encounter)
    if (state.phase !== 'active') return
    const now = Date.now()
    const last = lastHitAt.get(context.from) ?? 0
    if (now - last < HIT_COOLDOWN_MS) {
      console.log(`[SERVER] rejected hit from ${short(context.from)}: cooldown.`)
      return
    }
    lastHitAt.set(context.from, now)
    state.jam = Math.min(100, state.jam + JAM_PER_HIT)
    jamByPlayer.set(context.from, (jamByPlayer.get(context.from) ?? 0) + JAM_PER_HIT)
    console.log(`[SERVER] hit by ${short(context.from)} -> jam ${state.jam}%`)
    if (state.jam >= 100) {
      state.phase = 'ended'
      state.result = 'victory'
      endedAt = now
      broadcast('end', `victory; contributions ${[...jamByPlayer].map(([a, j]) => `${short(a)}=${j}`).join(', ')}`)
    }
  }))

  room.onMessage('claimPickup', safe('claimPickup', (data, context) => {
    if (!context) return
    const pickup = pickups[data.pickupId]
    if (!pickup) return
    const state = PickupSync.getMutable(pickup)
    if (!state.available) {
      broadcast('claimRejected', `pickup ${data.pickupId} already taken by ${short(state.claimedBy)}; ${short(context.from)} was too late`)
      return
    }
    if (!isNear(context.from, PICKUP_POSITIONS[data.pickupId], `pickup ${data.pickupId}`)) return
    state.available = false
    state.claimedBy = context.from
    broadcast('claim', `pickup ${data.pickupId} -> ${short(context.from)}`)
  }))

  room.onMessage('activatePanel', safe('activatePanel', (_data, context) => {
    if (!context) return
    const state = PanelSync.getMutable(panel)
    if (state.active) return
    if (!isNear(context.from, PANEL_POSITION, 'panel')) return
    state.active = true
    state.activatedBy = context.from
    broadcast('panel', `activated by ${short(context.from)}`)
  }))

  // Track who is connected, so disconnects show in the log.
  let knownPlayers = new Set<string>()
  let lastRosterCheck = 0

  engine.addSystem(safe('syncTestSystem', () => {
    const now = Date.now()

    if (now - lastRosterCheck > 1000) {
      lastRosterCheck = now
      const current = new Set<string>()
      for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) current.add(identity.address)
      for (const a of current) if (!knownPlayers.has(a)) broadcast('join', `${short(a)} (${current.size} present)`)
      for (const a of knownPlayers) if (!current.has(a)) broadcast('leave', `${short(a)} (${current.size} present)`)
      knownPlayers = current
    }

    const state = EncounterSync.get(encounter)
    if (state.phase === 'active') {
      if (now >= state.endsAt) {
        const s = EncounterSync.getMutable(encounter)
        s.phase = 'ended'
        s.result = 'failure'
        endedAt = now
        broadcast('end', `time up at jam ${s.jam}%`)
      } else if (now >= nextAttackAt) {
        const s = EncounterSync.getMutable(encounter)
        s.attackSeq += 1
        s.attack = s.attackSeq % 2 === 1 ? 'PAPER_SPRAY' : 'STAPLE_BURST'
        s.attackAt = now + ATTACK_TELEGRAPH_MS
        nextAttackAt = now + ATTACK_EVERY_MS
        console.log(`[SERVER] telegraph #${s.attackSeq} ${s.attack}, fires at ${s.attackAt}`)
      }
    } else if (state.phase === 'ended' && now - endedAt > 5_000) {
      resetAll()
    }
  }))

  console.log('[SERVER] sync test ready.')
}
