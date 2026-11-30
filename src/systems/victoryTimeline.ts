import { ENCOUNTER_CONFIG } from '../config/encounterConfig'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'

// The victory sequence (owner 2026-11-30), in ms after the final hit: a short
// freeze, the printer's meltdown, it winds down to a pause, the blow, its last words, then the party. Every part reads
// this clock, so all clients stay in step with the server's resultAt.

export const VICTORY = {
  meltdownAt: 500,
  spinAt: 1_500,
  /** The shaking dies down and the head's spin with it, as the motor whines down (owner 2026-11-30). */
  calmAt: 3_000,
  blowAt: 5_500,
  /** The dead screen flickers back for a moment. */
  wordsAt: 6_900,
  /** As the crash of parts in the explosion clip lands. */
  wordsEndAt: 8_650,
  /** Confetti, jingle, emotes, and the camera pulls back. */
  partyAt: 9_000,
  memoAt: 10_000,
  resultsAt: 13_200,
  /** Confetti stops here, so the last of it lands before everyone leaves. */
  confettiEndsAt: ENCOUNTER_CONFIG.victoryShowMs - 4_000
} as const

/** Milliseconds since the final hit, or undefined when there is no victory on. */
export function victoryMs(): number | undefined {
  const e = currentEncounter()
  return e?.phase === 'victory' ? Math.max(0, serverNow() - Number(e.resultAt)) : undefined
}

/** Milliseconds into the winding down before the blow; undefined outside it. */
export function calmMs(): number | undefined {
  const ms = victoryMs()
  return ms === undefined || ms < VICTORY.calmAt || ms >= VICTORY.blowAt ? undefined : ms - VICTORY.calmAt
}

/** 0 to 1 over the meltdown; undefined outside it. */
export function meltdownProgress(): number | undefined {
  const ms = victoryMs()
  if (ms === undefined || ms < VICTORY.meltdownAt || ms >= VICTORY.calmAt) return undefined
  return (ms - VICTORY.meltdownAt) / (VICTORY.calmAt - VICTORY.meltdownAt)
}
