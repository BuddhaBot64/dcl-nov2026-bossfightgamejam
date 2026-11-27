// Encounter tuning. Values marked PROVISIONAL are GDD placeholders to be tuned
// through playtesting; do not treat them as settled design.

export const ENCOUNTER_CONFIG = {
  /** Short "get ready" countdown before Stage 1 (not the Doomsday Countdown). PROVISIONAL */
  startCountdownMs: 3_000,
  /** Doomsday Countdown for the whole encounter. GDD initial target: 5 minutes. PROVISIONAL */
  doomsdayMs: 5 * 60_000,
  /** Jam % added per successful hit. GDD: TBD. PROVISIONAL */
  jamPerHit: 4,
  /** Jam meter thresholds that trigger Activation Phases (GDD §9.1: equal thirds). */
  stageThresholds: [100 / 3, (100 * 2) / 3],
  /** Panels needed per Activation Phase by starting player count (GDD §10.1: 1/2/3). */
  panelsRequired: (startingPlayers: number) => Math.max(1, Math.min(3, startingPlayers)),
  /** How long the victory/failure result stays up before the encounter resets. PROVISIONAL */
  resultShowMs: 8_000,
  /** Minimum gap between one player's accepted hits (server-side guard). */
  hitCooldownMs: 400
} as const

export const ARENA_CENTER = { x: 24, z: 24 }
/** Placeholder activation panel until Phase 3 adds the three bottleneck panels. */
export const PLACEHOLDER_PANEL = { x: 24, z: 15 }
export const PANEL_CLAIM_RADIUS = 3.5
