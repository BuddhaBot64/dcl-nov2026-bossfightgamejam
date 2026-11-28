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
  panelMask: Schemas.Int, // bit i set = panel i activated in the current Activation Phase
  startingPlayers: Schemas.Int,
  resultAt: Schemas.Int64 // when victory/failure happened
})

export const ENCOUNTER_SYNC_ID = 300

/** One per player, created by the server (auto sync id); match on `address`. */
export const PlayerAmmo = engine.defineComponent('pjp:playerAmmo', {
  address: Schemas.String,
  ammo: Schemas.Int
})

/** One per paper bundle. */
export const PaperBundle = engine.defineComponent('pjp:paperBundle', {
  bundleId: Schemas.Int,
  available: Schemas.Boolean
})
export const BUNDLE_SYNC_BASE = 400 // 400..(400 + ammo dumps - 1); clear of 300/320

/** One per player, created by the server (auto sync id); match on `address`. */
export const PlayerHealth = engine.defineComponent('pjp:playerHealth', {
  address: Schemas.String,
  hp: Schemas.Int,
  knockedOutUntil: Schemas.Int64, // server clock; 0 when not knocked out
  invulnerableUntil: Schemas.Int64, // server clock
  respawnCount: Schemas.Int // increments on each respawn; the client teleports on change
})

/** The printer's current attack. Written only by the server; clients derive
 *  the exact pattern from `seed` so everyone sees the same thing. */
export const AttackState = engine.defineComponent('pjp:attackState', {
  seq: Schemas.Int,
  kind: Schemas.String, // '' | paperSpray | stapleBurst | toner
  stage: Schemas.Int,
  seed: Schemas.Int,
  telegraphAt: Schemas.Int64, // server clock: warning starts
  executeAt: Schemas.Int64, // attack fires (telegraphAt + 1.5 s)
  endsAt: Schemas.Int64 // attack over; recovery follows
})
export const ATTACK_SYNC_ID = 320

export const encounterRoom = registerMessages({
  // Client -> server (intent only)
  requestStart: Schemas.Map({ nonce: Schemas.Int }),
  throwPaper: Schemas.Map({ throwId: Schemas.Int }),
  reportHit: Schemas.Map({ throwId: Schemas.Int }),
  claimBundle: Schemas.Map({ bundleId: Schemas.Int }),
  reportDamage: Schemas.Map({ source: Schemas.String }),
  activatePanel: Schemas.Map({ panelId: Schemas.Int }),
  // Server -> clients
  encounterEvent: Schemas.Map({ kind: Schemas.String, detail: Schemas.String })
})
