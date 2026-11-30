import { engine, PlayerIdentityData } from '@dcl/sdk/ecs'
import { ENCOUNTER_CONFIG } from '../config/encounterConfig'
import { PlayerStats } from '../shared/encounterSchemas'
import { accuracy, fastestPossibleMs, knockoutsCapRank, Performance, rankFor, scoreFor } from '../shared/ranking'
import { hudState as hud } from '../ui/hudState'
import { currentEncounter, isFighting } from './encounterClient'
import { VICTORY } from './victoryTimeline'

// The results screen: comes up after the victory/failure banner, follows the
// player back to the lounge, and goes on a click, after a while, or when the
// next join window opens.

/** After a failure, so the ending and its banner are seen first (a victory waits for VICTORY.resultsAt). */
const FAILURE_SHOW_AFTER_MS = 3_500
const SHOW_FOR_MS = 25_000

const REMARKS = {
  S: 'EMPLOYEE OF THE CENTURY',
  A: 'PROMOTION PENDING',
  B: 'EXCEEDS EXPECTATIONS',
  C: 'MEETS EXPECTATIONS',
  D: 'SEE ME IN MY OFFICE',
  F: 'YOUR DESK HAS BEEN CLEARED'
}

/** m:ss.t */
function clock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  const secs = Math.floor(tenths / 10) % 60
  return `${Math.floor(tenths / 600)}:${secs < 10 ? '0' : ''}${secs}.${tenths % 10}`
}

function myStats() {
  const me = PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
  for (const [, s] of engine.getEntitiesWith(PlayerStats)) if (s.address === me) return s
  return undefined
}

export function closeResults(): void {
  hud.results = null
}

/** The server may still correct the numbers a moment after the end (balls in the air). */
function fill(base: Pick<Performance, 'won' | 'timeMs' | 'players'>): void {
  const s = myStats()
  const p: Performance = { ...base, thrown: s?.thrown ?? 0, hits: s?.hits ?? 0, knockouts: s?.knockouts ?? 0, damage: s?.damage ?? 0 }
  const rank = rankFor(p)
  hud.results = {
    won: p.won,
    rank,
    remark: REMARKS[rank],
    score: `${scoreFor(p)} / 100`,
    time: clock(p.timeMs),
    fastest: clock(fastestPossibleMs(p.players)),
    thrown: `${p.thrown}`,
    hits: `${p.hits}`,
    accuracy: `${Math.floor(accuracy(p.thrown, p.hits) * 100)}%`,
    knockouts: `${p.knockouts}`,
    capped: knockoutsCapRank(p),
    damage: `${p.damage}`
  }
}

export function setupResults(): void {
  let lastPhase = ''
  let result: Pick<Performance, 'won' | 'timeMs' | 'players'> | null = null
  let endedAt = 0
  let shown = false
  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e) return
    const now = Date.now()
    if (e.phase !== lastPhase) {
      const ended = e.phase === 'victory' || e.phase === 'failure'
      // lastPhase '' = just (re)loaded: not in the fight any more.
      if (ended && lastPhase !== '' && isFighting()) {
        const took = Number(e.resultAt) - (Number(e.doomsdayEndsAt) - ENCOUNTER_CONFIG.doomsdayMs)
        result = { won: e.phase === 'victory', timeMs: Math.min(took, ENCOUNTER_CONFIG.doomsdayMs), players: e.startingPlayers }
        endedAt = now
        shown = false
      } else if (e.phase === 'joining' || e.phase === 'countdown') {
        result = null
        closeResults()
      }
      lastPhase = e.phase
    }
    if (!result) return
    const since = now - endedAt
    const showAfter = result.won ? VICTORY.resultsAt : FAILURE_SHOW_AFTER_MS
    if (!shown && since >= showAfter) {
      shown = true
      fill(result)
    } else if (shown && hud.results === null) {
      result = null // closed by the player
    } else if (since >= showAfter + SHOW_FOR_MS) {
      result = null
      closeResults()
    } else if (shown && since < showAfter + 4_000) {
      fill(result)
    }
  })
}
