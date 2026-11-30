import { Entity, engine } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { EncounterState, PlayerStats } from '../shared/encounterSchemas'

// What each player did this encounter, for the results screen. Counted where
// the server decides each thing (combat, encounter, health servers); kept after
// the encounter until the next one starts.

const entities = new Map<string, Entity>()

/** This player's numbers, to be changed in place. */
export function statsFor(address: string) {
  const who = address.toLowerCase()
  let entity = entities.get(who)
  if (entity === undefined || !PlayerStats.has(entity)) {
    entity = engine.addEntity()
    PlayerStats.create(entity, { address: who, thrown: 0, hits: 0, knockouts: 0, damage: 0 })
    syncEntity(entity, [PlayerStats.componentId])
    entities.set(who, entity)
  }
  return PlayerStats.getMutable(entity)
}

export function setupStatsServer(): void {
  PlayerStats.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)
  let lastPhase = ''
  engine.addSystem(() => {
    for (const [, s] of engine.getEntitiesWith(EncounterState)) {
      if (s.phase === 'countdown' && lastPhase !== 'countdown') {
        for (const address of s.participants) Object.assign(statsFor(address), { thrown: 0, hits: 0, knockouts: 0, damage: 0 })
      }
      lastPhase = s.phase
    }
  })
  console.log('[SERVER] stats ready.')
}
