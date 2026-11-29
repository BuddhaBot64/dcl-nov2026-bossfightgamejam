import { ATTACK_CONFIG, TONER_ZONE_RADIUS } from '../config/encounterConfig'

// Deterministic attack patterns. The server only picks a kind and a seed
// (and the lines Staple Burst is aimed along); every client expands them the
// same way, so all players see one pattern.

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
  // Whole milliseconds: these feed Int64 timestamps, which reject fractions.
  if (kind === 'paperSpray') return ATTACK_CONFIG.paperSpray.scheduledMs // the sheets fly on after it
  if (kind === 'stapleBurst') {
    const { perLine, stepMs, lingerMs } = ATTACK_CONFIG.stapleBurst
    return (perLine - 1) * stepMs + lingerMs
  }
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

/** Paper Spray: every sheet's direction (radians) and launch time (ms after the attack starts). */
export function spraySheets(seed: number, stage: number): { angle: number; delayMs: number }[] {
  const p = ATTACK_CONFIG.paperSpray
  const ring = ATTACK_CONFIG.testRing
  const count = ring ? p.ringPerFan : p.perFan
  const width = ring ? Math.PI * 2 : (p.spreadDeg * Math.PI) / 180
  const step = ring ? width / count : width / (count - 1)
  const arcs = p.arcs[Math.max(0, Math.min(2, stage - 1))]
  const sheets: { angle: number; delayMs: number }[] = []
  sprayFanAngles(seed).forEach((centre, fan) => {
    for (let arc = 0; arc < arcs; arc++) {
      // Every other arc is turned by half a spacing, so its sheets are in the gaps of the one before.
      const turn = arcs > 1 ? (arc % 2 === 0 ? -0.25 : 0.25) * step : 0
      for (let i = 0; i < count; i++) {
        sheets.push({ angle: centre + i * step - width / 2 + turn, delayMs: fan * p.gapMs + arc * p.arcGapMs })
      }
    }
  })
  return sheets
}

/** Staple Burst: the staples of one line: distance from the arena centre, and how long after the first one each is fired and lands. */
export function stapleLine(): { r: number; delayMs: number }[] {
  const { perLine, minR, maxR, stepMs } = ATTACK_CONFIG.stapleBurst
  return Array.from({ length: perLine }, (_, i) => ({ r: minR + ((maxR - minR) * i) / (perLine - 1), delayMs: i * stepMs }))
}
