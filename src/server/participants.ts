import { engine } from '@dcl/sdk/ecs'
import { EncounterState } from '../shared/encounterSchemas'

/** Is this player on the encounter's participant list? Everyone else is a spectator and can't affect the fight (GDD §13.4). */
export function isParticipant(address: string): boolean {
  const who = address.toLowerCase()
  for (const [, s] of engine.getEntitiesWith(EncounterState)) return s.participants.includes(who)
  return false
}
