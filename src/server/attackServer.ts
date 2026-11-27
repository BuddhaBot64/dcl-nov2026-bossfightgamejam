import { engine } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { ATTACK_CONFIG } from '../config/encounterConfig'
import { attackDurationMs } from '../shared/attackPatterns'
import { ATTACK_SYNC_ID, AttackState, EncounterState } from '../shared/encounterSchemas'

// Printer attack scheduler (GDD §7): predetermined patterns, never aimed at a
// player; telegraph 1.5 s -> attack -> recovery; never overlapping. Runs only
// during a stage: activation, victory and failure stop attacks immediately.

function encounter() {
  for (const [, s] of engine.getEntitiesWith(EncounterState)) return s
  return undefined
}

export function setupAttackServer(): void {
  AttackState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)
  const entity = engine.addEntity()
  AttackState.create(entity, { seq: 0, kind: '', stage: 1, seed: 0, telegraphAt: 0, executeAt: 0, endsAt: 0 })
  syncEntity(entity, [AttackState.componentId], ATTACK_SYNC_ID)

  let nextAt = 0
  let lastKind = ''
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
        nextAt = now + ATTACK_CONFIG.firstAttackDelayMs
      }
      if (now < nextAt || (a.kind !== '' && now < Number(a.endsAt))) return

      // Pick the next attack: random from this stage's pool, avoiding an
      // immediate repeat so patterns stay varied.
      const stage = Math.max(1, Math.min(3, e!.stage))
      const pool = ATTACK_CONFIG.pool[stage - 1].filter((k) => k !== lastKind)
      const kind = pool[Math.floor(Math.random() * pool.length)]
      lastKind = kind
      const m = AttackState.getMutable(entity)
      m.seq += 1
      m.kind = kind
      m.stage = stage
      m.seed = Math.floor(Math.random() * 2_000_000_000)
      m.telegraphAt = now
      m.executeAt = now + ATTACK_CONFIG.telegraphMs
      m.endsAt = Math.round(Number(m.executeAt) + attackDurationMs(kind))
      nextAt = Number(m.endsAt) + ATTACK_CONFIG.recoveryMs[stage - 1]
      console.log(`[SERVER] attack #${m.seq} ${kind} (stage ${stage})`)
    } catch (error) {
      console.log(`[SERVER] attack error: ${(error as Error)?.stack ?? error}`)
    }
  })
  console.log('[SERVER] attacks ready.')
}
