import { ENCOUNTER_CONFIG } from '../config/encounterConfig'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'

// The victory sequence (owner 2026-11-30), in ms after the final hit: a short
// freeze, the printer's meltdown, the blow, then the party. Every part reads
// this clock, so all clients stay in step with the server's resultAt.

export const VICTORY = {
  meltdownAt: 500,
  spinAt: 1_500,
  blowAt: 3_000,
  jingleAt: 3_500,
  memoAt: 5_000,
  resultsAt: 9_000,
  /** Confetti stops here, so the last of it lands before everyone leaves. */
  confettiEndsAt: ENCOUNTER_CONFIG.victoryShowMs - 4_000
} as const

/** Milliseconds since the final hit, or undefined when there is no victory on. */
export function victoryMs(): number | undefined {
  const e = currentEncounter()
  return e?.phase === 'victory' ? Math.max(0, serverNow() - Number(e.resultAt)) : undefined
}

/** 0 to 1 over the meltdown; undefined outside it. */
export function meltdownProgress(): number | undefined {
  const ms = victoryMs()
  if (ms === undefined || ms < VICTORY.meltdownAt || ms >= VICTORY.blowAt) return undefined
  return (ms - VICTORY.meltdownAt) / (VICTORY.blowAt - VICTORY.meltdownAt)
}
