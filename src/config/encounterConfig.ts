// Encounter tuning. Values marked PROVISIONAL are GDD placeholders to be tuned
// through playtesting; do not treat them as settled design.

export const ENCOUNTER_CONFIG = {
  /** Join window in the lounge: starts when the first player joins at the terminal. Owner-approved 2026-11-28. */
  joinCountdownMs: 10_000,
  /** Short "get ready" countdown in the arena, after the deploy and before Stage 1 (not the Involuntary Redundancy countdown). PROVISIONAL */
  startCountdownMs: 3_000,
  /** Involuntary Redundancy countdown for the whole encounter. GDD initial target: 5 minutes. PROVISIONAL */
  doomsdayMs: 5 * 60_000,
  /** Jam % added per successful hit. GDD: TBD. PROVISIONAL */
  jamPerHit: 4,
  /** Jam meter thresholds that trigger Activation Phases (GDD §9.1: equal thirds). */
  stageThresholds: [100 / 3, (100 * 2) / 3],
  /** Panels lit (and needed) per Activation Phase: one per starting player.
   *  Owner decision 2026-11-28 (GDD §10.1 said 1/2/3); capped by the panels on the floor. */
  panelsRequired: (startingPlayers: number) => Math.max(1, startingPlayers),
  /** Lit panels move to new random ones this often. Owner decision 2026-11-28. */
  panelShuffleMs: 7_000,
  /** Activation fails this long after the panels light; jam reverts to the start of the stage just played. Owner decision 2026-11-28. */
  activationTimeoutMs: 14_000,
  /** The battle stops (full reset) once the arena has had no players for this long. Owner rule 2026-11-28. */
  emptyArenaGraceMs: 3_000,
  /** Stage 3: the floor (and so the fire walls) reverses direction at random moments.
   *  Owner request 2026-11-28. The gap is measured from the end of the previous reversal; one reversal
   *  is a single ramp from full speed one way to full speed the other at reversalAccel rad/s²
   *  (normal stops/starts use 0.04). Owner 2026-11-28: twice as fast as the first try (0.12), so 0.24 takes
   *  0.16 rad/s to 0 in ~0.67 s and back up in ~0.67 s. The printer screen shows FLOOR REVERSING from
   *  warningMs before the reversal until the floor is back to full speed. */
  stage3Reversal: { minGapMs: 6_000, maxGapMs: 12_000, reversalAccel: 0.24, warningMs: 1_500 },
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

/** Burning paper balls (GDD §6.4): a ball thrown over a burning waste basket catches fire. */
export const BURNING_CONFIG = {
  /** Jam % for a burning hit (a normal hit is ENCOUNTER_CONFIG.jamPerHit). GDD: TBD. PROVISIONAL */
  jamPerHit: 6,
  /** Seen from above, a ball whose centre passes this close to a burning basket's centre lights: rim 0.27 m + ball
   *  0.11 m, and some forgiveness. At any height (owner 2026-11-29: no precision needed). Less than the 0.57 m a player stands
   *  from a basket they are pressed against, so throwing away from one doesn't light the ball. */
  igniteRadius: 0.55,
  /** How long the printer shows flames after a burning hit. PROVISIONAL */
  printerBurnMs: 2_500
} as const

/** Purple circle around the printer (owner markup Notes/layout.png; not drawn in the scene): a player inside it
 *  sets off a Toner Blast. All ammo dumps and panels lie outside it. */
export const TONER_ZONE_RADIUS = 10.4
/** Deploy / respawn ring: between the purple circle and the first wall ring (r 11.5). */
export const ARENA_SAFE_RADIUS = 10.95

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
  respawnRadius: ARENA_SAFE_RADIUS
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
  testRing: false,
  // projectileY must stay below desk height (desk collider top 0.89 m) or furniture can't block the spray.
  paperSpray: { fans: 3, perFan: 9, spreadDeg: 50, ringPerFan: 36, speed: 11, gapMs: 700, range: 23, hitRadius: 0.7, projectileY: 0.6 },
  /** Staple lines radiate from the printer; floor markers show during the telegraph (GDD §7.2). */
  stapleBurst: { lines: [4, 5, 6] as number[], ringLines: 12, halfWidth: 0.75, minR: 3, maxR: 22, pinMs: 2_000, activeMs: 600 },
  /** Single expanding ring (GDD §7.3). */
  toner: { startR: 2.5, endR: 24, durationMs: 2_600, thickness: 0.9, knockback: 30 }, // knockback: owner-tuned (was 9)
  /** Toner Blast set off by a player inside the purple circle, in any stage, on top of the scheduled attacks (owner
   *  request 2026-11-29). The wave ends at the circle; players it reaches are launched through the air (physics
   *  impulse, launchUp upward and as hard outward as needed to come down at landRadius, between the second and third
   *  ring walls at 15.5 and 18), through the maze walls, controls off until they land. Keep the arc under the invisible ceiling (3.8 m). Values PROVISIONAL. */
  tonerBlast: { telegraphMs: 400, waveSpeed: 8.3, cooldownMs: 1_000, landRadius: 16.75, launchUp: 7.5 }
}

// Paper-bundle (ammo dump) and activation-panel spots ride the rotating floor:
// see ARENA_AMMO_DUMPS / ARENA_PANELS in arenaLayout.ts (generated by Blender).
export const BUNDLE_CLAIM_RADIUS = 3.5

/** Printer hit box in the printer's own space (from the body + head models), metres before its Transform scale. */
export const PRINTER_HITBOX = { minX: -2.7, maxX: 1.3, minY: 0, maxY: 3.8, minZ: -1.2, maxZ: 1.3 }
export const PRINTER_ENTITY_NAME = 'Arena_Boss_Printer'
export const PRINTER_HEAD_ENTITY_NAME = 'Arena_Boss_PrinterHead'

export const ARENA_CENTER = { x: 24, z: 24 }
/** The panel is 1.8 m square: the server accepts a claim within its half-diagonal plus a little. The floor is stopped while panels are lit. */
export const PANEL_CLAIM_RADIUS = 1.5
