import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { stapleLine } from '../shared/attackPatterns'
import { AttackState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'

// Sound effects (GDD §15). Clips are cut from assets/SFX by tools/build-audio.mjs.
// Everything plays `global` (no distance falloff): the arena is seen from a
// camera high above it. Players in the lounge hear the fight more quietly.

const DIR = 'assets/Audio/'
/** Level of the fight's sounds for someone in the lounge. */
const LOUNGE_LEVEL = 0.35
const ARENA_MAX_PLAYER_Y = 6
/** A cue more than this late (tab hidden, just loaded) is skipped. */
const LATE_MS = 400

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
  return p && p.y < ARENA_MAX_PLAYER_Y ? 1 : LOUNGE_LEVEL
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

let paper: Clip | null = null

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
  const activation = clip('activation-loop.wav', 0.6, 1)
  const activationEntity = activation.voices[0]
  AudioSource.getMutable(activationEntity).loop = true

  let lastPhase = ''
  let lastAttack = ''
  let queue: { at: number; clip: Clip }[] = []
  let loopLevel = -1 // -1 = not playing

  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e) return
    const now = serverNow()
    const level = listenerLevel()

    if (lastPhase === 'stage' && (e.phase === 'activation' || e.phase === 'victory')) {
      const slam = slams[Math.max(0, Math.min(2, e.stage - 1))]
      play(slam, level, 1, 0)
      console.log(`[CLIENT] sound: ${slam.file}`)
    }
    lastPhase = e.phase

    // Runs until the panels are all held (power surge) or the activation ends.
    const looping = e.phase === 'activation' && Number(e.activationDoneAt) === 0
    if (looping && loopLevel !== level) {
      AudioSource.getMutable(activationEntity).volume = activation.volume * level
      if (loopLevel < 0) AudioSource.playSound(activationEntity, DIR + activation.file)
      loopLevel = level
    } else if (!looping && loopLevel >= 0) {
      AudioSource.stopSound(activationEntity)
      loopLevel = -1
    }

    // Staple Burst: one shot per staple going up and one hit per staple coming
    // down, in step with staples.ts (once, however many lines there are).
    const attack = [...engine.getEntitiesWith(AttackState)][0]?.[1]
    if (!attack || attack.kind === '') queue = []
    else {
      const id = `${attack.seq}:${attack.seed}`
      if (id !== lastAttack) {
        lastAttack = id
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
