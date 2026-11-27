import { engine, Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

// Encounter state shared by server and clients. Defined at module load (static
// import from index.ts). Only the server writes it.

export type EncounterPhase = 'ready' | 'countdown' | 'stage' | 'activation' | 'victory' | 'failure'

export const EncounterState = engine.defineComponent('pjp:encounterState', {
  phase: Schemas.String,
  stage: Schemas.Int, // 1..3
  jam: Schemas.Number, // 0..100
  countdownEndsAt: Schemas.Int64, // server clock ms; 0 when unused
  doomsdayEndsAt: Schemas.Int64, // server clock ms; 0 before the encounter starts
  panelsRequired: Schemas.Int,
  panelsActivated: Schemas.Int,
  startingPlayers: Schemas.Int,
  resultAt: Schemas.Int64 // when victory/failure happened
})

export const ENCOUNTER_SYNC_ID = 300

export const encounterRoom = registerMessages({
  // Client -> server (intent only)
  requestStart: Schemas.Map({ nonce: Schemas.Int }),
  reportHit: Schemas.Map({ nonce: Schemas.Int }),
  activatePanel: Schemas.Map({ panelId: Schemas.Int }),
  // Server -> clients
  encounterEvent: Schemas.Map({ kind: Schemas.String, detail: Schemas.String })
})
