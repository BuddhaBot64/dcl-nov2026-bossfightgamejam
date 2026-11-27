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

export const AMMO_CONFIG = {
  /** GDD §6.2: carry at most five paper balls. */
  maxAmmo: 5,
  /** GDD §5.3: each bundle gives three. */
  ammoPerBundle: 3,
  /** Paper each participant starts with. GDD: not specified. PROVISIONAL */
  startingAmmo: 3,
  /** Firing cooldown. GDD §6.3: TBD. PROVISIONAL */
  throwCooldownMs: 400,
  /** A reported hit must match a server-approved throw this recent. */
  throwHitWindowMs: 6_000,
  /** Paper-ball flight speed (m/s along the ground) and arc height (m). */
  projectileSpeed: 9,
  arcHeight: 2.2
} as const

/** Predefined paper-bundle spots (GDD §5.3). Static until Phase 3 puts them on the rotating floor. */
export const BUNDLE_POSITIONS = [
  { x: 33, z: 24 },
  { x: 15, z: 24 },
  { x: 24, z: 33 },
  { x: 24, z: 15.5 },
  { x: 31, z: 31 },
  { x: 17, z: 17 }
]
export const BUNDLE_CLAIM_RADIUS = 3.5

/** Printer hit box in the printer's own space (from the body + head models), metres. */
export const PRINTER_HITBOX = { minX: -2.7, maxX: 1.3, minY: 0, maxY: 3.8, minZ: -1.2, maxZ: 1.3 }
export const PRINTER_ENTITY_NAME = 'Arena_Boss_Printer'
export const PRINTER_HEAD_ENTITY_NAME = 'Arena_Boss_PrinterHead'
/** Placeholder start button until the lobby starts the encounter (Phase 4). */
export const START_BUTTON = { x: 24, z: 10 }

export const ARENA_CENTER = { x: 24, z: 24 }
/** Placeholder activation panel until Phase 3 adds the three bottleneck panels. */
export const PLACEHOLDER_PANEL = { x: 24, z: 15 }
export const PANEL_CLAIM_RADIUS = 3.5
