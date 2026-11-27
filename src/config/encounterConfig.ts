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
  /** A taken bundle reappears after this long. Owner decision 2026-11-27 (GDD said no respawn). */
  bundleRespawnMs: 10_000,
  /** Paper-ball flight speed (m/s along the ground) and arc height (m). */
  projectileSpeed: 9,
  arcHeight: 2.2
} as const

export const HEALTH_CONFIG = {
  /** GDD §11.1 */
  maxHealth: 100,
  /** GDD §11.3: wait three seconds, then respawn with two seconds of invulnerability. */
  knockoutMs: 3_000,
  invulnerableMs: 2_000,
  /** The same damage source can't hit the same player again within this window. */
  sameSourceCooldownMs: 1_000,
  /** GDD §11.2. Fire wall is confirmed; the rest are PROVISIONAL. */
  damage: { fireWall: 50, paperSpray: 10, stapleBurst: 3, toner: 0, burningBin: 10 } as Record<string, number>,
  /** Respawn spots sit in the gaps between the three fire-wall paths, this far from the centre. */
  respawnRadius: 10
} as const

export const ATTACK_CONFIG = {
  /** GDD §7: every attack is telegraphed on the printer's screen for 1.5 s. */
  telegraphMs: 1_500,
  /** Pause after an attack before the next telegraph, per stage. PROVISIONAL (Stage 3 = more frequent, GDD §9.6). */
  recoveryMs: [3_500, 2_800, 1_800] as number[],
  /** First attack this long after a stage starts. */
  firstAttackDelayMs: 3_000,
  /** Attacks available per stage (Toner Blast from Stage 2, GDD §7.3). */
  pool: [['paperSpray', 'stapleBurst'], ['paperSpray', 'stapleBurst', 'toner'], ['paperSpray', 'stapleBurst', 'toner']] as string[][],
  /** TEST MODE (owner request 2026-11-27): every attack comes out of the printer as a full ring. Set false to restore the designed patterns. */
  testRing: true,
  // projectileY must stay below desk height (desk collider top 0.89 m) or furniture can't block the spray.
  paperSpray: { fans: 3, perFan: 9, spreadDeg: 50, ringPerFan: 36, speed: 11, gapMs: 700, range: 23, hitRadius: 0.7, projectileY: 0.6 },
  /** Staple lines radiate from the printer; floor markers show during the telegraph (GDD §7.2). */
  stapleBurst: { lines: [4, 5, 6] as number[], ringLines: 12, halfWidth: 0.75, minR: 3, maxR: 22, pinMs: 2_000, activeMs: 600 },
  /** Single expanding ring (GDD §7.3). */
  toner: { startR: 2.5, endR: 24, durationMs: 2_600, thickness: 0.9, knockback: 25 } // knockback: owner asked for stronger (was 9)
}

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
