import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { stapleLine } from '../shared/attackPatterns'
import { AttackState, BasketState, TonerBlastState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter, isFighting } from './encounterClient'
import { healthView } from './health'
import { calmMs, meltdownProgress, VICTORY, victoryMs } from './victoryTimeline'

// Sound and music (GDD §15). Clips are cut from assets/SFX by tools/build-audio.mjs.
// Everything plays `global` (no distance falloff): the arena is seen from a
// camera high above it. Players in the lounge hear the fight more quietly.

const DIR = 'assets/Audio/'
/** Level of the fight's sounds for someone in the lounge. */
const LOUNGE_LEVEL = 0.35
/** A cue more than this late (tab hidden, just loaded) is skipped. */
const LATE_MS = 400
/** One track for the whole fight; it speeds up (and rises a little) per stage. PROVISIONAL */
const MUSIC_PITCH = [1, 1.06, 1.12]
/** Haywire loop in Stage 3 (Stage 2 = 1). PROVISIONAL */
const HAYWIRE_FAST = 1.15
/** Music level while the activation sound is playing. */
const MUSIC_DUCK = 0.5
/** Zaps follow each other this closely while the electricity runs to the printer. */
const ZAP_GAP_MS = 600
/** victory-explosion.ogg: the motor's whine running down, then the blast this far in. */
const EXPLOSION_LEAD_MS = 2_600
/** The haywire loop runs down over this long once the shaking does. */
const HAYWIRE_FADE_MS = 1_000
/** The haywire loop climbs to this speed, and this much louder, during the victory meltdown. */
const HAYWIRE_MELTDOWN = 1.7
const HAYWIRE_MELTDOWN_LEVEL = 1.6
/** Involuntary Redundancy countdown: the beeps play as each of these is reached (seconds left). */
const HURRY_AT = [30, 20, 10, 6, 4, 2]
const OOFS = 10

type Clip = { file: string; volume: number; voices: Entity[]; next: number }

function clip(file: string, volume: number, voices: number): Clip {
  const entities: Entity[] = []
  for (let i = 0; i < voices; i++) {
    const e = engine.addEntity()
    Transform.create(e) // the Explorer ignores an AudioSource without a Transform
    AudioSource.create(e, { audioClipUrl: DIR + file, playing: false, loop: false, volume, global: true })
    entities.push(e)
  }
  return { file, volume, voices: entities, next: 0 }
}

function listenerLevel(): number {
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  return p && isOnArenaLevel(p.y) ? 1 : LOUNGE_LEVEL
}

/** Play a clip on its next voice, with a little pitch variation so repeats don't sound mechanical. */
function play(c: Clip, level = 1, pitch = 1, spread = 0.06): void {
  const e = c.voices[c.next]
  c.next = (c.next + 1) % c.voices.length
  const a = AudioSource.getMutable(e)
  a.volume = c.volume * level
  a.pitch = pitch * (1 + (Math.random() * 2 - 1) * spread)
  AudioSource.playSound(e, DIR + c.file)
}

/** A looping clip that follows a wanted level and pitch; 0 stops it. Written only on change. */
function looper(file: string, volume: number): (level: number, pitch?: number) => void {
  const e = clip(file, volume, 1).voices[0]
  AudioSource.getMutable(e).loop = true
  let last = 0
  let lastPitch = 1
  return (level, pitch = 1) => {
    if (level === last && (pitch === lastPitch || level === 0)) return
    if (level === 0) AudioSource.stopSound(e)
    else {
      const a = AudioSource.getMutable(e)
      a.volume = volume * level
      a.pitch = pitch
      if (last === 0) AudioSource.playSound(e, DIR + file)
    }
    last = level
    lastPitch = pitch
  }
}

let paper: Clip | null = null
let paperHit: Clip | null = null
let button: Clip | null = null

/** The local player pressed the participation station. */
export function playButton(): void {
  if (button) play(button, 1, 1, 0)
}

/** The local player's paper ball hit the printer. */
export function playPaperHit(): void {
  if (paperHit) play(paperHit)
}

/** The local player picked up a paper bundle. */
export function playPaperPickup(): void {
  if (paper) play(paper)
}

/** The local player threw a paper ball. */
export function playPaperThrow(): void {
  if (paper) play(paper, 0.5, 1.3)
}

export function setupAudio(): void {
  paper = clip('paper-crumple.mp3', 0.8, 3)
  const stapleFire = clip('staple-fire.wav', 0.8, 6)
  const stapleLand = clip('staple-land.wav', 1, 6)
  // One per stage: the printer breaking as each attack phase ends.
  const slams = [1, 2, 3].map((n) => clip(`printer-break-${n}.mp3`, 1, 1))
  button = clip('button.ogg', 0.8, 1)
  const windDown = clip('wind-down.ogg', 0.7, 1)
  const paperEject = clip('paper-eject.ogg', 0.6, 2)
  paperHit = clip('paper-hit.ogg', 1, 3)
  const warning = clip('warning.ogg', 0.5, 2)
  const tonerBlast = clip('toner-blast.ogg', 0.9, 2)
  const ignite = clip('ignite.ogg', 0.6, 3)
  const burningHit = clip('ignite.ogg', 1, 2)
  const ding = clip('ding.ogg', 0.8, 3)
  const zap = clip('zap.ogg', 0.7, 2)
  const countdown = clip('countdown.ogg', 0.8, 1)
  const hurry = clip('hurry.ogg', 0.5, 1)
  const explosion = clip('victory-explosion.ogg', 1, 1)
  const victory = clip('victory.ogg', 0.9, 1)
  const failure = clip('failure.ogg', 0.9, 1)
  const oofs = Array.from({ length: OOFS }, (_, n) => clip(`oof-${n + 1}.ogg`, 0.8, 1))
  const activation = looper('activation-loop.wav', 0.6)
  const fireWalls = looper('fire-walls.ogg', 0.3)
  const running = looper('printer-running.ogg', 0.25)
  const haywire = looper('printer-haywire.ogg', 0.32) // as loud as printer-running (the clip is 2 dB quieter)
  const music = looper('music-battle.ogg', 0.25)

  let lastPhase = ''
  let lastAttack = ''
  let queue: { at: number; clip: Clip }[] = []
  let lastBlast = -1
  let lastBurned = 0
  let lastLit: number[] = []
  let lastHeld: number[] = []
  let nextZap = 0
  let blowDue = false
  let wordsDue = false
  let whineDue = false
  let jingleDue = false
  let lastSeconds = Infinity
  let lastHp = -1
  let lastOof = -1

  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e) return
    const now = serverNow()
    const level = listenerLevel()
    const stageIndex = Math.max(0, Math.min(2, e.stage - 1))
    const inStage = e.phase === 'stage'
    const first = lastPhase === '' // just loaded: don't replay what already happened

    if (e.phase !== lastPhase) {
      if (lastPhase === 'stage' && (e.phase === 'activation' || e.phase === 'victory')) {
        // The final hit gets a smaller crash; the printer's own comes with the blow.
        const slam = slams[e.phase === 'victory' ? 0 : stageIndex]
        play(slam, level, 1, 0)
        if (e.phase === 'activation') play(windDown, level, 1, 0)
        console.log(`[CLIENT] sound: ${slam.file}`)
      }
      if (!first && e.phase === 'countdown') play(countdown, level, 1, 0)
      blowDue = wordsDue = whineDue = jingleDue = !first && e.phase === 'victory'
      if (!first && e.phase === 'failure') play(failure, level, 1, 0)
      lastPhase = e.phase
    }
    const wonFor = victoryMs() ?? 0
    const meltdown = meltdownProgress()
    const calm = calmMs()
    if (whineDue && wonFor >= VICTORY.blowAt - EXPLOSION_LEAD_MS) {
      whineDue = false
      // Too late to be in step with the blow (tab hidden): leave it out.
      if (wonFor < VICTORY.blowAt - EXPLOSION_LEAD_MS + LATE_MS) play(explosion, level, 1, 0)
    }
    if (blowDue && wonFor >= VICTORY.blowAt) {
      blowDue = false
      play(slams[2], level, 1, 0)
      play(paperEject, level, 0.9, 0)
    }
    if (wordsDue && wonFor >= VICTORY.wordsAt) {
      wordsDue = false
      play(ding, level, 0.8, 0)
    }
    if (jingleDue && wonFor >= VICTORY.partyAt) {
      jingleDue = false
      play(victory, level, 1, 0)
    }

    // Loops. The activation sound runs until the panels are all held (power surge) or the activation ends.
    const activating = e.phase === 'activation' && Number(e.activationDoneAt) === 0
    activation(activating ? level : 0)
    fireWalls(inStage && e.stage >= 2 ? level : 0)
    running(inStage ? level : 0)
    if (meltdown !== undefined) haywire(level * HAYWIRE_MELTDOWN_LEVEL, HAYWIRE_FAST + (HAYWIRE_MELTDOWN - HAYWIRE_FAST) * (Math.floor(meltdown * 10) / 10))
    else if (calm !== undefined && calm < HAYWIRE_FADE_MS) {
      const left = 1 - Math.floor((calm / HAYWIRE_FADE_MS) * 10) / 10
      haywire(level * HAYWIRE_MELTDOWN_LEVEL * left, 0.6 + (HAYWIRE_MELTDOWN - 0.6) * left)
    } else haywire(inStage && e.stage >= 2 ? level : 0, e.stage >= 3 ? HAYWIRE_FAST : 1)
    music(inStage || e.phase === 'activation' ? level * (activating ? MUSIC_DUCK : 1) : 0, MUSIC_PITCH[stageIndex])

    // Panels: a ding as one is stepped on, zaps while the electricity runs to the printer.
    const held = e.panelsHeldSince.map(Number)
    if (!first && held.some((t, n) => t > 0 && !(lastHeld[n] > 0))) play(ding, level, 1, 0)
    lastHeld = held
    if (((e.phase === 'activation' && now < Number(e.activationDoneAt)) || meltdown !== undefined) && now >= nextZap) {
      nextZap = now + ZAP_GAP_MS
      play(zap, level)
    }

    // Involuntary Redundancy running out.
    const seconds = inStage || e.phase === 'activation' ? Math.ceil((Number(e.doomsdayEndsAt) - now) / 1000) : Infinity
    if (seconds > 0 && lastSeconds !== Infinity && HURRY_AT.some((t) => seconds <= t && lastSeconds > t)) play(hurry, level, 1, 0)
    lastSeconds = seconds

    // Fire: a basket catching, a burning ball hitting the printer.
    const lit = ([...engine.getEntitiesWith(BasketState)][0]?.[1].litAt ?? []).map(Number)
    if (lit.some((t, n) => t > 0 && !(lastLit[n] > 0) && now - t < LATE_MS * 2)) play(ignite, level)
    lastLit = lit
    const burned = Number(e.burnedAt)
    if (burned > lastBurned && now - burned < LATE_MS * 2) play(burningHit, level, 0.8)
    lastBurned = burned

    // The local player is hurt: never the same grunt twice in a row.
    const hp = healthView()?.hp ?? -1
    if (lastHp > 0 && hp >= 0 && hp < lastHp && isFighting()) {
      const n = lastOof < 0
        ? Math.floor(Math.random() * OOFS)
        : (lastOof + 1 + Math.floor(Math.random() * (OOFS - 1))) % OOFS
      lastOof = n
      play(oofs[n], 1, 1, 0.03)
      console.log(`[CLIENT] sound: ${oofs[n].file}`)
    }
    lastHp = hp

    // Toner Blast from the purple circle.
    if (!inStage) queue = []
    const blast = [...engine.getEntitiesWith(TonerBlastState)][0]?.[1]
    if (blast && blast.seq !== lastBlast) {
      lastBlast = blast.seq
      if (inStage && Number(blast.endsAt) > now) queue.push({ at: Number(blast.executeAt), clip: tonerBlast })
    }

    // Scheduled attacks: a beep with the warning; the toner wave's blast.
    // Staple Burst: one shot per staple going up and one hit per staple coming
    // down, in step with staples.ts (once, however many lines there are).
    const attack = [...engine.getEntitiesWith(AttackState)][0]?.[1]
    if (attack && attack.kind !== '') {
      const id = `${attack.seq}:${attack.seed}`
      if (id !== lastAttack) {
        lastAttack = id
        queue.push({ at: Number(attack.telegraphAt), clip: warning })
        if (attack.kind === 'paperSpray') queue.push({ at: Number(attack.executeAt), clip: paperEject })
        if (attack.kind === 'toner') queue.push({ at: Number(attack.executeAt), clip: tonerBlast })
        if (attack.kind === 'stapleBurst') {
          for (const { delayMs } of stapleLine()) {
            queue.push({ at: Number(attack.telegraphAt) + delayMs, clip: stapleFire })
            queue.push({ at: Number(attack.executeAt) + delayMs, clip: stapleLand })
          }
        }
      }
    }
    if (queue.length > 0) {
      for (const q of queue) if (now >= q.at && now - q.at < LATE_MS) play(q.clip, level)
      queue = queue.filter((q) => now < q.at)
    }
  })
}
