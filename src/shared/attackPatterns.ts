import { ATTACK_CONFIG, TONER_ZONE_RADIUS } from '../config/encounterConfig'

// Deterministic attack patterns. The server only picks a kind and a seed;
// every client expands them the same way, so all players see one pattern.

/** Small seeded random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How long an attack lasts after its telegraph, in ms. */
export function attackDurationMs(kind: string): number {
  if (kind === 'paperSpray') {
    const p = ATTACK_CONFIG.paperSpray
    // Whole milliseconds: these feed Int64 timestamps, which reject fractions.
    return Math.round((p.fans - 1) * p.gapMs + (p.range / p.speed) * 1000)
  }
  if (kind === 'stapleBurst') return ATTACK_CONFIG.stapleBurst.activeMs
  if (kind === 'toner') return ATTACK_CONFIG.toner.durationMs
  return 0
}

/** Toner Blast (purple circle): how long its wave takes to reach the circle, whole ms. */
export function tonerBlastWaveMs(): number {
  return Math.round(((TONER_ZONE_RADIUS - ATTACK_CONFIG.toner.startR) / ATTACK_CONFIG.tonerBlast.waveSpeed) * 1000)
}

/** Paper Spray: centre direction (radians) of each fan; consecutive fans differ (GDD §7.1). */
export function sprayFanAngles(seed: number): number[] {
  const rand = seededRandom(seed)
  const angles: number[] = []
  let a = rand() * Math.PI * 2
  for (let i = 0; i < ATTACK_CONFIG.paperSpray.fans; i++) {
    angles.push(a)
    a += (Math.PI * 2) / 3 + (rand() - 0.5) * 0.8 // swing roughly a third of a turn each burst
  }
  return angles
}

/** Staple Burst: directions (radians) of the staple lines. */
export function stapleLineAngles(seed: number, stage: number): number[] {
  const rand = seededRandom(seed)
  const count = ATTACK_CONFIG.testRing
    ? ATTACK_CONFIG.stapleBurst.ringLines
    : ATTACK_CONFIG.stapleBurst.lines[Math.max(0, Math.min(2, stage - 1))]
  const start = rand() * Math.PI * 2
  return Array.from({ length: count }, (_, i) => start + (i * Math.PI * 2) / count + (rand() - 0.5) * 0.3)
}
