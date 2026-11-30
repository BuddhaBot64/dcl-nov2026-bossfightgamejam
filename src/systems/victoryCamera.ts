import { Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER } from '../config/encounterConfig'
import { ARENA_Y } from '../shared/arenaHeight'
import { VICTORY } from './victoryTimeline'

// The battle camera during the victory sequence: a push in on the printer
// (from the usual south side, so nothing swings round), jolts with the final
// hit and the blow, then a pull back wide for the party.

type Shot = { position: Vector3; lookAt: Vector3 }

const PUSH_IN = { from: 250, to: 1_500 }
const PULL_BACK = { from: VICTORY.wordsEndAt + 50, to: VICTORY.wordsEndAt + 2_000 }
/** Close on the printer's head; creeps nearer until the blow. */
const CLOSE_LOOK = Vector3.create(ARENA_CENTER.x, ARENA_Y + 4.4, ARENA_CENTER.z)
const CLOSE_OFFSET = Vector3.create(0, 5.6, -8)
const CREEP = { start: 1.15, end: 0.82 }
/** Wide: over a point this share of the way from the printer to the player, so both are in it. */
const WIDE_SHARE = 0.45
/** More for a player north of the printer, who would be behind the memo. */
const WIDE_SHARE_NORTH = 0.85
const WIDE_OFFSET = Vector3.create(0, 16, -10)

function smooth(ms: number, { from, to }: { from: number; to: number }): number {
  const t = Math.max(0, Math.min(1, (ms - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Shake strength in metres. */
function shakeAt(ms: number): number {
  const decay = (at: number, size: number, forMs: number) => (ms < at || ms > at + forMs ? 0 : size * (1 - (ms - at) / forMs) ** 2)
  const rumble = ms > VICTORY.meltdownAt && ms < VICTORY.calmAt ? 0.07 * ((ms - VICTORY.meltdownAt) / (VICTORY.calmAt - VICTORY.meltdownAt)) : decay(VICTORY.calmAt, 0.07, 1_100)
  return rumble + decay(0, 0.3, 400) + decay(VICTORY.blowAt, 0.6, 800)
}

/** The floor under the middle of the wide shot. */
export function partyCenter(player: Vector3 | undefined): Vector3 {
  const dx = (player?.x ?? ARENA_CENTER.x) - ARENA_CENTER.x
  const dz = (player?.z ?? ARENA_CENTER.z) - ARENA_CENTER.z
  return Vector3.create(ARENA_CENTER.x + dx * WIDE_SHARE, ARENA_Y, ARENA_CENTER.z + dz * (dz > 0 ? WIDE_SHARE_NORTH : WIDE_SHARE))
}

/** `usual` is where the battle camera would be. */
export function victoryShot(ms: number, usual: Shot, player: Vector3 | undefined): Shot {
  const creep = CREEP.start + (CREEP.end - CREEP.start) * Math.min(1, ms / VICTORY.blowAt)
  const close = Vector3.add(CLOSE_LOOK, Vector3.scale(CLOSE_OFFSET, creep))
  const wideLook = partyCenter(player)
  const pushed = smooth(ms, PUSH_IN)
  const back = smooth(ms, PULL_BACK)
  const position = Vector3.lerp(Vector3.lerp(usual.position, close, pushed), Vector3.add(wideLook, WIDE_OFFSET), back)
  const lookAt = Vector3.lerp(Vector3.lerp(usual.lookAt, CLOSE_LOOK, pushed), wideLook, back)
  const s = shakeAt(ms)
  const jolt = Vector3.create(Math.sin(ms * 0.061) * s, Math.sin(ms * 0.083 + 1) * s, Math.sin(ms * 0.047 + 2) * s * 0.5)
  return { position: Vector3.add(position, jolt), lookAt: Vector3.add(lookAt, Vector3.scale(jolt, 0.5)) }
}
