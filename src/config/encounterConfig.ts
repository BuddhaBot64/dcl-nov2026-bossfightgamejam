// Encounter tuning. Values marked PROVISIONAL are GDD placeholders to be tuned
// through playtesting; do not treat them as settled design.

export const ENCOUNTER_CONFIG = {
  /** Join window in the lounge: starts when the first player joins at the participation station. Owner-approved 2026-11-28. */
  joinCountdownMs: 10_000,
  /** Short "get ready" countdown in the arena, after the deploy and before Stage 1 (not the Involuntary Redundancy countdown). PROVISIONAL */
  startCountdownMs: 3_000,
  /** Involuntary Redundancy countdown for the whole encounter. GDD initial target: 5 minutes. PROVISIONAL */
  doomsdayMs: 5 * 60_000,
  /** Jam % a normal hit adds with one player and no failed activation; see jamForHit(). Owner decision 2026-11-29. */
  jamPerHit: 1.75,
  /** Each extra player in the arena raises the hits needed by this share of the solo hits. Owner decision 2026-11-29. */
  extraPlayerHits: 0.75,
  /** A participant still counts for that this long after the server last saw them in the arena (positions lag). */
  playerLeftGraceMs: 3_000,
  /** Added to jamPerHit (before player scaling) per failed activation in a row, up to max; gone once one succeeds. Owner decision 2026-11-29. */
  failedActivationBonus: 1,
  failedActivationBonusMax: 3,
  /** Jam meter thresholds that trigger Activation Phases (GDD §9.1: equal thirds). */
  stageThresholds: [100 / 3, (100 * 2) / 3],
  /** Panels lit (and needed) per Activation Phase: one per starting player.
   *  Owner decision 2026-11-28 (GDD §10.1 said 1/2/3); capped by the panels on the floor. */
  panelsRequired: (startingPlayers: number) => Math.max(1, startingPlayers),
  /** Activation fails this long after the panels light; jam reverts to the start of the stage just played. Owner decision 2026-11-29 (was 14 s). */
  activationTimeoutMs: 9_000,
  /** The battle stops (full reset) once the arena has had no players for this long. Owner rule 2026-11-28. */
  emptyArenaGraceMs: 3_000,
  /** Stage 3: the floor (and so the fire walls) reverses direction at random moments.
   *  Owner request 2026-11-28. The gap is measured from the end of the previous reversal; one reversal
   *  is a single ramp from full speed one way to full speed the other at reversalAccel rad/s²
   *  (normal stops/starts use 0.04). Owner 2026-11-28: twice as fast as the first try (0.12), so 0.24 takes
   *  0.16 rad/s to 0 in ~0.67 s and back up in ~0.67 s. The printer screen shows FLOOR REVERSING from
   *  warningMs before the reversal until the floor is back to full speed. */
  stage3Reversal: { minGapMs: 6_000, maxGapMs: 12_000, reversalAccel: 0.24, warningMs: 1_500 },
  /** How long the failure result stays up before the encounter resets. PROVISIONAL */
  resultShowMs: 8_000,
  /** The same for a victory, whose sequence (systems/victoryTimeline.ts) is longer. Owner-approved 2026-11-30. */
  victoryShowMs: 15_000,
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
  /** The server accepts throws this close together: messages can arrive bunched up, and a refused throw loses its hit. Owner-approved 2026-11-30. */
  serverThrowCooldownMs: 300,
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
  /** A burning hit adds this many times what a normal hit would. Owner decision 2026-11-29. */
  jamMultiplier: 1.5,
  /** Seen from above, a ball whose centre passes this close to a burning basket's centre lights: rim 0.27 m + ball
   *  0.11 m, and some forgiveness. At any height (owner 2026-11-29: no precision needed). Less than the 0.57 m a player stands
   *  from a basket they are pressed against, so throwing away from one doesn't light the ball. */
  igniteRadius: 0.55,
  /** How long the printer shows flames after a burning hit. PROVISIONAL */
  printerBurnMs: 2_500
} as const

/** Jam % one hit adds, for the players in the arena now and the activations failed in a row (GDD §6.4). */
export function jamForHit(players: number, failedActivations: number, burning: boolean): number {
  const c = ENCOUNTER_CONFIG
  const bonus = Math.min(c.failedActivationBonusMax, failedActivations * c.failedActivationBonus)
  const scale = 1 + c.extraPlayerHits * (Math.max(1, players) - 1)
  return ((c.jamPerHit + bonus) * (burning ? BURNING_CONFIG.jamMultiplier : 1)) / scale
}

/** Ring walls of the maze (blender/arena_environment.py RING_A, RING_B, RING_C). */
export const RING_WALLS = [11.5, 15.5, 18] as const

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
  /** GDD §11.2; owner decision 2026-11-29. tonerBlast = the purple circle: being launched is the punishment. */
  damage: { fireWall: 50, paperSpray: 15, stapleBurst: 10, toner: 5, tonerBlast: 0, burningBin: 15 } as Record<string, number>,
  /** Respawn spots sit in the gaps between the three fire-wall paths, this far from the centre. */
  respawnRadius: ARENA_SAFE_RADIUS
} as const

/** A player who loses health blinks translucent -> opaque (owner 2026-11-29: three times). All blinks together fit inside
 *  sameSourceCooldownMs. Times PROVISIONAL; opacity is in blender/blink_figure.py. */
export const HIT_BLINK_CONFIG = { blinks: 3, translucentMs: 150, opaqueMs: 150 } as const

export const ATTACK_CONFIG = {
  /** GDD §7: every attack is telegraphed on the printer's screen for 1.5 s. */
  telegraphMs: 1_500,
  /** Paper Spray comes this often, warning to warning, per stage (owner 2026-11-29: about every 8-9 s); one other attack
   *  from the stage's pool starts halfway between two of them. */
  sprayEveryMs: [9_000, 8_500, 8_000] as number[],
  /** First attack this long after a stage starts. */
  firstAttackDelayMs: 3_000,
  /** Attacks available per stage (Toner Blast from Stage 2, GDD §7.3). */
  pool: [['paperSpray', 'stapleBurst'], ['paperSpray', 'stapleBurst', 'toner'], ['paperSpray', 'stapleBurst', 'toner']] as string[][],
  /** TEST MODE (owner request 2026-11-27): every attack comes out of the printer as a full ring. Set false to restore the designed patterns. */
  testRing: false,
  /** Paper Spray (owner 2026-11-29): slow sheets that pass through everything, no cover. Three bursts in different
   *  directions, gapMs apart; each burst is arcs[stage - 1] arcs, arcGapMs apart, every other one turned by half a sheet
   *  spacing. Sheets are 10 degrees apart: 1.8 m at the purple circle, so with hitRadius on both sides 0.8 m is clear there
   *  (2.5 m at r 20), and 2.5 m between one arc and the next. scheduledMs is the attack's length for the scheduler: up to
   *  the last sheet leaving in Stage 3. The sheets fly on for 4 s, so the last ones are still crossing the outer arena when
   *  the attack in between lands (sprayEveryMs). Values PROVISIONAL. */
  paperSpray: { fans: 3, arcs: [1, 2, 3] as number[], arcGapMs: 500, perFan: 7, spreadDeg: 60, ringPerFan: 36, speed: 5, gapMs: 700, scheduledMs: 2_400, range: 23, hitRadius: 0.5, projectileY: 1 },
  /** Staple Burst (owner 2026-11-29): mortar shots aimed at the players. One line of perLine staples per player, from the
   *  printer (minR) to the edge (maxR) through where they stand as the warning starts, riding the floor. Staples leave
   *  stepMs apart from the start of the warning, rise to apexY and land stepMs apart from executeAt, nearest first; each
   *  hits within hitRadius of its crosshair as it lands. Crosshairs are 2.05 m apart and overlap, so there is no gap to
   *  stand in on the line: 0.8 m (between two) to 1.3 m sideways gets clear of it. Players within mergeWithin of a line
   *  share it. lingerMs: how long the landed staples stay up. Values PROVISIONAL. */
  stapleBurst: { perLine: 10, minR: 3.6, maxR: 22.05, hitRadius: 1.3, stepMs: 100, apexY: 6.2, mergeWithin: 0.4, ringLines: 12, pinMs: 2_000, lingerMs: 600 },
  /** Single expanding ring (GDD §7.3). It stops at the third ring wall and weakens on the way (owner 2026-11-29): players
   *  it reaches are launched through the maze walls to tonerLandRadius(): from anywhere inside the first ring wall to
   *  landNear, just short of the third; from the second ring wall only to landFar, just past the third. Same speed as
   *  before (8.3 m/s). */
  toner: { startR: 2.5, endR: 17.8, durationMs: 1_850, thickness: 0.9, landNear: 17.3, landFar: 18.9 },
  /** Toner Blast set off by a player inside the purple circle, in any stage, on top of the scheduled attacks (owner
   *  request 2026-11-29). The wave ends at the circle; players it reaches are launched through the air (physics
   *  impulse, launchUp upward and as hard outward as needed to come down at landRadius, between the second and third
   *  ring walls at 15.5 and 18), through the maze walls, controls off until they land. Keep the arc under the invisible ceiling (3.8 m). Values PROVISIONAL. */
  tonerBlast: { telegraphMs: 400, waveSpeed: 8.3, cooldownMs: 1_000, landRadius: 16.75, launchUp: 7.5 }
}

/** Where a player the scheduled toner wave hits at radius r comes down: 14.8 m further out at the printer (r 2.5), 5.8 at
 *  the first ring wall, 3.4 at the second, 1.9 at the third. */
export function tonerLandRadius(r: number): number {
  const { landNear, landFar } = ATTACK_CONFIG.toner
  const [first, second] = RING_WALLS
  return landNear + (Math.max(0, r - first) / (second - first)) * (landFar - landNear)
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
