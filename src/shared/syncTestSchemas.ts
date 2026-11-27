import { engine, Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

// Phase 1 item 5: server-authoritative sync test. Components and messages are
// defined at module load (static import) so both server and clients share them.

/** One per scene. Written only by the server. */
export const EncounterSync = engine.defineComponent('pjp:encounterSync', {
  phase: Schemas.String, // idle | active | ended
  endsAt: Schemas.Int64, // server clock, ms
  jam: Schemas.Int, // 0..100
  result: Schemas.String,
  attack: Schemas.String, // current telegraphed attack
  attackAt: Schemas.Int64, // when it fires (server clock)
  attackSeq: Schemas.Int
})

/** One per pickup. Written only by the server. */
export const PickupSync = engine.defineComponent('pjp:pickupSync', {
  pickupId: Schemas.Int,
  available: Schemas.Boolean,
  claimedBy: Schemas.String
})

/** The activation panel. Written only by the server. */
export const PanelSync = engine.defineComponent('pjp:panelSync', {
  active: Schemas.Boolean,
  activatedBy: Schemas.String
})

export const SyncIds = {
  ENCOUNTER: 201,
  PANEL: 220,
  PICKUP_BASE: 210 // 210, 211, 212
}

export const ENCOUNTER_MS = 60_000
export const JAM_PER_HIT = 5
export const HIT_COOLDOWN_MS = 400
export const ATTACK_EVERY_MS = 6_000
export const ATTACK_TELEGRAPH_MS = 1_500
export const CLAIM_RADIUS = 3.5 // server position lags the client slightly; see TDD

export const PICKUP_POSITIONS = [
  { x: 30, z: 24 },
  { x: 18, z: 24 },
  { x: 24, z: 30.5 }
]
export const PANEL_POSITION = { x: 24, z: 17 }
export const PRINTER_POSITION = { x: 24, z: 24 }

// Clients send intent only; the server decides the outcome.
export const room = registerMessages({
  startEncounter: Schemas.Map({ nonce: Schemas.Int }),
  hitPrinter: Schemas.Map({ nonce: Schemas.Int }),
  claimPickup: Schemas.Map({ pickupId: Schemas.Int }),
  activatePanel: Schemas.Map({ nonce: Schemas.Int }),
  // Server -> clients
  syncEvent: Schemas.Map({ kind: Schemas.String, detail: Schemas.String, serverTime: Schemas.Int64 })
})
