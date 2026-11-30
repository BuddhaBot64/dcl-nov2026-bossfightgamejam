import { engine, Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

// Encounter state shared by server and clients. Defined at module load (static
// import from index.ts). Only the server writes it.

export type EncounterPhase = 'ready' | 'joining' | 'countdown' | 'stage' | 'activation' | 'victory' | 'failure'

export const EncounterState = engine.defineComponent('pjp:encounterState', {
  phase: Schemas.String,
  stage: Schemas.Int, // 1..3
  jam: Schemas.Number, // 0..100
  participants: Schemas.Array(Schemas.String), // lower-case addresses; open while 'joining', locked from 'countdown' on
  countdownEndsAt: Schemas.Int64, // end of the join window ('joining') or of the get-ready ('countdown'), server clock ms; 0 when unused
  doomsdayEndsAt: Schemas.Int64, // server clock ms; 0 before the encounter starts
  panelsRequired: Schemas.Int,
  panelsActivated: Schemas.Int,
  panelsMask: Schemas.Int, // bit i set = ARENA_PANELS[i] activated this activation
  panelsLitMask: Schemas.Int, // bit i set = ARENA_PANELS[i] lit now (only lit panels count)
  panelsLitAt: Schemas.Int64, // when the floor stopped and the panels lit; 0 while slowing down
  panelsHeldSince: Schemas.Array(Schemas.Int64), // per ARENA_PANELS entry: when the lit panel was stepped on; 0 = not held
  activationDoneAt: Schemas.Int64, // every lit panel was held at once (its electricity left then): the last electricity reaches the printer (and the next stage starts) at this time; 0 = not yet
  activationEndsAt: Schemas.Int64, // activation times out here (jam reverts); 0 until lit
  activationFailedAt: Schemas.Int64, // last activation timeout, for the HUD message
  startingPlayers: Schemas.Int,
  burnedAt: Schemas.Int64, // last hit by a burning paper ball (server clock), 0 = none; drives the flames on the printer
  resultAt: Schemas.Int64, // when victory/failure happened
  // Floor motion (see shared/arenaFloor.ts): angle and speed at floorSince,
  // then constant acceleration (floorAccel) toward floorTarget. All Int64s are whole ms.
  floorAngle0: Schemas.Number,
  floorSpeed0: Schemas.Number,
  floorTarget: Schemas.Number,
  floorAccel: Schemas.Number, // rad/s² for this ramp (0 = FLOOR_ACCELERATION); Stage 3 reversals ramp faster
  floorSince: Schemas.Int64,
  floorReverseAt: Schemas.Int64 // Stage 3: next scheduled direction change (server time), 0 = none; drives the printer-screen warning
})

export const ENCOUNTER_SYNC_ID = 300

/** One per player, created by the server (auto sync id); match on `address`. */
export const PlayerAmmo = engine.defineComponent('pjp:playerAmmo', {
  address: Schemas.String,
  ammo: Schemas.Int
})

/** One per participant, created by the server (auto sync id); match on `address`. This encounter's numbers for the results screen. */
export const PlayerStats = engine.defineComponent('pjp:playerStats', {
  address: Schemas.String,
  thrown: Schemas.Int,
  hits: Schemas.Int,
  knockouts: Schemas.Int,
  damage: Schemas.Int
})

/** One per paper bundle. */
export const PaperBundle = engine.defineComponent('pjp:paperBundle', {
  bundleId: Schemas.Int,
  available: Schemas.Boolean
})
export const BUNDLE_SYNC_BASE = 340 // 340..358, one per ARENA_AMMO_DUMPS entry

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
  endsAt: Schemas.Int64, // attack over; recovery follows
  targets: Schemas.Array(Schemas.Number) // stapleBurst: direction of each line (radians, relative to the turning floor)
})
export const ATTACK_SYNC_ID = 320

/** Toner Blast set off by a player inside the purple circle; independent of AttackState. Written only by the server. */
export const TonerBlastState = engine.defineComponent('pjp:tonerBlast', {
  seq: Schemas.Int,
  telegraphAt: Schemas.Int64, // server clock: warning starts
  executeAt: Schemas.Int64, // wave leaves the printer
  endsAt: Schemas.Int64 // wave reaches the circle; 0 = none yet
})
export const TONER_BLAST_SYNC_ID = 321

/** Waste baskets. Written only by the server. */
export const BasketState = engine.defineComponent('pjp:basketState', {
  litAt: Schemas.Array(Schemas.Int64) // per ARENA_BASKETS entry: server clock ms when a fire wall lit it; 0 = unlit
})
export const BASKET_SYNC_ID = 322

export const encounterRoom = registerMessages({
  // Client -> server (intent only)
  setParticipation: Schemas.Map({ join: Schemas.Boolean }),
  leaveBattle: Schemas.Map({}), // a participant who reloaded or reconnected mid-encounter; they are a spectator from then on
  throwPaper: Schemas.Map({ throwId: Schemas.Int }),
  reportHit: Schemas.Map({ throwId: Schemas.Int, burning: Schemas.Boolean }),
  claimBundle: Schemas.Map({ bundleId: Schemas.Int }),
  reportDamage: Schemas.Map({ source: Schemas.String }),
  activatePanel: Schemas.Map({ panelId: Schemas.Int }), // unused since 2026-11-28: the server detects players on panels
  reportPosition: Schemas.Map({ x: Schemas.Number, y: Schemas.Number, z: Schemas.Number }), // fallback when the server has no fresh player Transform (server/playerPositions.ts)
  enterTonerZone: Schemas.Map({}), // local player is inside the purple circle (repeated while inside)
  // Server -> clients
  encounterEvent: Schemas.Map({ kind: Schemas.String, detail: Schemas.String })
})
