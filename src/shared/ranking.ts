import { AMMO_CONFIG, ARENA_SAFE_RADIUS, ENCOUNTER_CONFIG, jamForHit, PRINTER_HITBOX } from '../config/encounterConfig'
import { FLOOR_ACCELERATION, floorSpeedForStage } from './arenaFloor'
import { SPARK_TRAVEL_MS } from './cableTiming'

// The results screen's rank (owner 2026-11-30). 100 points = the fastest time
// the rules allow, no misses and no damage; losing is always F.

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D' | 'F'

export type Performance = {
  won: boolean
  /** From the start of Stage 1 to the last hit. */
  timeMs: number
  /** Players who started the fight. */
  players: number
  thrown: number
  hits: number
  knockouts: number
  damage: number
}

/** Points for each part; together 100. */
const WEIGHTS = { time: 50, accuracy: 30, damage: 20 }
/** This much damage (three knockouts' worth) leaves no damage points. */
const DAMAGE_FOR_NONE = 300
/** Lowest score for each rank. */
const RANK_FROM: [Rank, number][] = [['S', 90], ['A', 75], ['B', 60], ['C', 45], ['D', 0]]
/** This many knockouts or more: no better than B, whatever the score (owner 2026-11-30). */
const CAP_KNOCKOUTS = 2

/**
 * Fastest possible win in ms: everyone throws as often as the cooldown allows
 * without a miss, never waits for paper, and is already on a panel when it
 * lights. What can't be hurried: the last ball's flight in each stage, the floor
 * stopping, and the electricity. Plain balls; burning ones could shave a little off.
 */
export function fastestPossibleMs(players: number): number {
  const n = Math.max(1, players)
  const perHit = jamForHit(n, 0, false)
  const flight = ((ARENA_SAFE_RADIUS - PRINTER_HITBOX.maxX) / AMMO_CONFIG.projectileSpeed) * 1000
  const panels = Math.min(ENCOUNTER_CONFIG.panelsRequired(n), SPARK_TRAVEL_MS.length)
  const electricity = [...SPARK_TRAVEL_MS].sort((a, b) => a - b)[panels - 1]
  let total = 0
  let jam = 0
  ;[...ENCOUNTER_CONFIG.stageThresholds, 100].forEach((threshold, i) => {
    const hits = Math.max(1, Math.ceil((threshold - jam) / perHit - 1e-9))
    jam += hits * perHit
    total += (Math.ceil(hits / n) - 1) * AMMO_CONFIG.throwCooldownMs + flight
    if (i < ENCOUNTER_CONFIG.stageThresholds.length) total += (floorSpeedForStage(i + 1) / FLOOR_ACCELERATION) * 1000 + electricity
  })
  return Math.round(total)
}

export function accuracy(thrown: number, hits: number): number {
  return thrown > 0 ? Math.min(1, hits / thrown) : 0
}

const unit = (v: number) => Math.max(0, Math.min(1, v))

/** 0-100. Time counts down evenly from the fastest possible to the whole countdown. */
export function scoreFor(p: Performance): number {
  if (!p.won) return 0
  const fastest = fastestPossibleMs(p.players)
  const time = unit((ENCOUNTER_CONFIG.doomsdayMs - p.timeMs) / (ENCOUNTER_CONFIG.doomsdayMs - fastest))
  const clean = unit(1 - p.damage / DAMAGE_FOR_NONE)
  return Math.round(WEIGHTS.time * time + WEIGHTS.accuracy * accuracy(p.thrown, p.hits) + WEIGHTS.damage * clean)
}

export function rankFor(p: Performance): Rank {
  if (!p.won) return 'F'
  return knockoutsCapRank(p) ? 'B' : scoreRank(p)
}

function scoreRank(p: Performance): Rank {
  const score = scoreFor(p)
  return RANK_FROM.find(([, from]) => score >= from)![0]
}

/** Did knockouts cost this player an S or an A? */
export function knockoutsCapRank(p: Performance): boolean {
  if (!p.won || p.knockouts < CAP_KNOCKOUTS) return false
  const rank = scoreRank(p)
  return rank === 'S' || rank === 'A'
}
