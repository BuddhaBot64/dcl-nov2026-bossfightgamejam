import { engine } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { ARENA_CENTER, ATTACK_CONFIG } from '../config/encounterConfig'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { currentFloorAngle } from '../shared/arenaFloor'
import { attackDurationMs, tonerBlastWaveMs } from '../shared/attackPatterns'
import { ATTACK_SYNC_ID, AttackState, encounterRoom, EncounterState, TONER_BLAST_SYNC_ID, TonerBlastState } from '../shared/encounterSchemas'
import { canBeHit, isKnockedOut } from './healthServer'
import { isParticipant } from './participants'
import { aimPositions } from './playerPositions'

// Printer attack scheduler (GDD §7): predetermined patterns, of which only
// Staple Burst is aimed at players (owner 2026-11-29); telegraph 1.5 s -> attack; one at a time,
// though Paper Spray's sheets may still be flying when the next one lands. Runs only
// during a stage: activation, victory and failure stop attacks immediately.

function encounter() {
  for (const [, s] of engine.getEntitiesWith(EncounterState)) return s
  return undefined
}

/**
 * Toner Blast (owner request 2026-11-28): any player inside the purple circle
 * sets one off, in every stage, whatever scheduled attack is running. Clients
 * report being inside, because the server's copy of positions lags by up to a
 * second; they repeat it while inside, so a player who stays gets blasted again.
 * Reports during a blast or its cooldown are ignored.
 */
function setupTonerBlast(): void {
  TonerBlastState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)
  const entity = engine.addEntity()
  TonerBlastState.create(entity, { seq: 0, telegraphAt: 0, executeAt: 0, endsAt: 0 })
  syncEntity(entity, [TonerBlastState.componentId], TONER_BLAST_SYNC_ID)

  encounterRoom.onMessage('enterTonerZone', (_data, context) => {
    try {
      if (!context || encounter()?.phase !== 'stage' || !isParticipant(context.from) || !canBeHit(context.from)) return
      const now = Date.now()
      const { tonerBlast } = ATTACK_CONFIG
      if (now < Number(TonerBlastState.get(entity).endsAt) + tonerBlast.cooldownMs) return
      const m = TonerBlastState.getMutable(entity)
      m.seq += 1
      m.telegraphAt = now
      m.executeAt = now + tonerBlast.telegraphMs
      m.endsAt = now + tonerBlast.telegraphMs + tonerBlastWaveMs()
      console.log(`[SERVER] toner blast #${m.seq}: ${context.from.slice(0, 6)} inside the purple circle`)
    } catch (error) {
      console.log(`[SERVER] toner blast error: ${(error as Error)?.stack ?? error}`)
    }
  })
}

/** Arena extent: inside the perimeter wall, on the arena level (matches the participant check). */
const ARENA_RADIUS = 23.5

/**
 * Staple Burst: the direction of the line from the printer through every player
 * still standing in the arena, relative to the turning floor (so the line is
 * carried along with a player who stands still). A player already on another's
 * line shares it.
 */
function stapleTargets(now: number): number[] {
  const { ringLines, mergeWithin } = ATTACK_CONFIG.stapleBurst
  if (ATTACK_CONFIG.testRing) return Array.from({ length: ringLines }, (_, i) => (i * Math.PI * 2) / ringLines)
  const lines: number[] = []
  for (const { address, position, at } of aimPositions(now)) {
    if (!isParticipant(address) || isKnockedOut(address)) continue
    const dx = position.x - ARENA_CENTER.x
    const dz = position.z - ARENA_CENTER.z
    const r = Math.hypot(dx, dz)
    if (r > ARENA_RADIUS || !isOnArenaLevel(position.y)) continue
    const angle = Math.atan2(dz, dx) - currentFloorAngle(at)
    const shared = lines.some((l) => Math.cos(l - angle) > 0 && r * Math.abs(Math.sin(l - angle)) < mergeWithin)
    if (!shared) lines.push(angle)
  }
  return lines
}

export function setupAttackServer(): void {
  AttackState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)
  const entity = engine.addEntity()
  AttackState.create(entity, { seq: 0, kind: '', stage: 1, seed: 0, telegraphAt: 0, executeAt: 0, endsAt: 0, targets: [] })
  syncEntity(entity, [AttackState.componentId], ATTACK_SYNC_ID)

  setupTonerBlast()

  let nextAt = 0
  let sprayNext = true
  let wasInStage = false

  engine.addSystem(() => {
    try {
      const e = encounter()
      const now = Date.now()
      const inStage = e?.phase === 'stage'
      const a = AttackState.get(entity)

      if (!inStage) {
        // Cancel anything pending or in flight.
        if (a.kind !== '') {
          const m = AttackState.getMutable(entity)
          m.kind = ''
          m.endsAt = now
        }
        wasInStage = false
        return
      }
      if (!wasInStage) {
        wasInStage = true
        sprayNext = true
        nextAt = now + ATTACK_CONFIG.firstAttackDelayMs
      }
      if (now < nextAt || (a.kind !== '' && now < Number(a.endsAt))) return

      // Paper Spray at a steady rhythm, and halfway between two of them a
      // random other attack from this stage's pool.
      const stage = Math.max(1, Math.min(3, e!.stage))
      nextAt = now + ATTACK_CONFIG.sprayEveryMs[stage - 1] / 2
      const spray = sprayNext
      sprayNext = !sprayNext
      // Staple Burst needs somebody to aim at.
      const targets = stapleTargets(now)
      const pool = spray ? ['paperSpray'] : ATTACK_CONFIG.pool[stage - 1].filter((k) => k !== 'paperSpray' && (k !== 'stapleBurst' || targets.length > 0))
      if (pool.length === 0) return
      const kind = pool[Math.floor(Math.random() * pool.length)]
      const m = AttackState.getMutable(entity)
      m.seq += 1
      m.kind = kind
      m.stage = stage
      m.targets = kind === 'stapleBurst' ? targets : []
      m.seed = Math.floor(Math.random() * 2_000_000_000)
      m.telegraphAt = now
      m.executeAt = now + ATTACK_CONFIG.telegraphMs
      m.endsAt = Math.round(Number(m.executeAt) + attackDurationMs(kind))
      console.log(`[SERVER] attack #${m.seq} ${kind} (stage ${stage})${kind === 'stapleBurst' ? `, ${targets.length} line(s)` : ''}`)
    } catch (error) {
      console.log(`[SERVER] attack error: ${(error as Error)?.stack ?? error}`)
    }
  })
  console.log('[SERVER] attacks ready.')
}
