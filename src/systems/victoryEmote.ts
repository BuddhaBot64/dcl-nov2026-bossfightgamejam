import { engine, Transform } from '@dcl/sdk/ecs'
import { stopEmote, triggerEmote } from '~system/RestrictedActions'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { isFighting, myParticipantIndex } from './encounterClient'
import { VICTORY, victoryMs } from './victoryTimeline'

// Everyone who fought celebrates as the confetti starts, each in their own way.
// These loop until the player moves; they stop on the way back to the lounge.

const EMOTES = ['disco', 'dance', 'clap', 'tektonik', 'robot']

export function setupVictoryEmote(): void {
  let due = false
  let dancing = false
  engine.addSystem(() => {
    const ms = victoryMs()
    if (ms === undefined) {
      if (dancing) void stopEmote({})
      due = true
      dancing = false
      return
    }
    if (!due || ms < VICTORY.partyAt) return
    due = false
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (ms > VICTORY.resultsAt || !isFighting() || !p || !isOnArenaLevel(p.y)) return
    dancing = true
    const predefinedEmote = EMOTES[myParticipantIndex() % EMOTES.length]
    console.log(`[CLIENT] victory emote: ${predefinedEmote}`)
    void triggerEmote({ predefinedEmote })
  })
}
