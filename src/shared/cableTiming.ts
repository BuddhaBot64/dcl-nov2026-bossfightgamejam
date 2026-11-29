import { CABLE_PATHS } from '../config/cablePaths'

// How long electricity takes to run along each panel's cable to the printer.
// Shared: the server times the end of an activation with it, clients draw it.

/** Speed along the cable, m/s (the cables are 16-25 m long). PROVISIONAL */
export const SPARK_SPEED = 9

function pathLength(flat: number[]): number {
  let length = 0
  for (let k = 3; k < flat.length; k += 3) {
    length += Math.hypot(flat[k] - flat[k - 3], flat[k + 1] - flat[k - 2], flat[k + 2] - flat[k - 1])
  }
  return length
}

/** Per panel (same order as ARENA_PANELS), whole ms. */
export const SPARK_TRAVEL_MS: number[] = CABLE_PATHS.map((p) => Math.round((pathLength(p) / SPARK_SPEED) * 1000))

/** Longest of these panels' travel times (bit i = panel i). */
export function longestTravelMs(panelsMask: number): number {
  return Math.max(0, ...SPARK_TRAVEL_MS.filter((_, i) => panelsMask & (1 << i)))
}
