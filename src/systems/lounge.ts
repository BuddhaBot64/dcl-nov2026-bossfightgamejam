import { engine, InputAction, PointerEvents, pointerEventsSystem, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER, ARENA_SAFE_RADIUS } from '../config/encounterConfig'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { encounterRoom } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { playButton } from './audio'
import { currentEncounter, isFighting, myParticipantIndex } from './encounterClient'
import { buildLounge, LOUNGE_FLOOR_Y } from './loungeRoom'
import { currentFloorAngle } from './rotationPrototype'

// Executive Lounge flow (GDD §12-13):
// - joining at the participation station opens a join window (joinCountdownMs);
//   anyone can join or withdraw there until it ends, then the list locks
// - every participant deploys at the same moment, spread over the gaps between
//   the fire-wall paths; a short get-ready runs in the arena before Stage 1
// - after the result is shown, everyone in the arena returns to the lounge
// The server owns the participant list (encounterServer.ts).

const DEPLOY_RADIUS = ARENA_SAFE_RADIUS // outside the purple circle, so deploying never sets off a Toner Blast

/** Part of each 120 deg gap that players are spread over, staying clear of the wall paths. */
const GAP_SPREAD = ((Math.PI * 2) / 3) * 0.8

function deploySpot(index: number, count: number): Vector3 {
  // Players fill the three gaps between the wall paths in turn (walls at
  // 0/120/240 deg relative to the floor); those sharing a gap spread out in it.
  const gap = index % 3
  const slot = Math.floor(index / 3)
  const inGap = Math.ceil((count - gap) / 3)
  const offset = ((slot + 0.5) / inGap - 0.5) * GAP_SPREAD
  const a = Math.PI / 3 + (gap * Math.PI * 2) / 3 + offset - currentFloorAngle()
  return Vector3.create(ARENA_CENTER.x + Math.cos(a) * DEPLOY_RADIUS, ARENA_Y + 0.4, ARENA_CENTER.z + Math.sin(a) * DEPLOY_RADIUS)
}

export function loungeSpot(): Vector3 {
  return Vector3.create(22 + Math.random() * 4, LOUNGE_FLOOR_Y + 0.3, 42.5)
}

export function setupLounge(): void {
  const station = buildLounge()

  pointerEventsSystem.onPointerDown(
    { entity: station.entity, opts: { button: InputAction.IA_POINTER, hoverText: 'Join the encounter', maxDistance: 8 } },
    () => {
      const phase = currentEncounter()?.phase
      if (!isStateSyncronized() || (phase !== 'ready' && phase !== 'joining')) return
      playButton()
      encounterRoom.send('setParticipation', { join: phase === 'ready' || myParticipantIndex() < 0 })
    }
  )

  let lastPhase = ''
  let lastHover = ''
  // Set whenever the encounter (re)enters 'ready' — after a result, on first
  // sync after a scene reload, or after a server restart mid-fight. Resolved
  // once the player's position is known, so nobody is left stranded on the
  // arena floor with no way back up to the station.
  let returnPending = false
  let strandedSince = 0
  engine.addSystem((dt) => {
    const e = currentEncounter()
    if (!e) return
    const phase = e.phase
    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const inArena = !!player && isOnArenaLevel(player.y)

    if (phase !== lastPhase) {
      // Deploy: everyone on the locked list goes in together ('stage' covers a
      // client that missed the short get-ready phase).
      const index = myParticipantIndex()
      const deploy = lastPhase !== '' && (phase === 'countdown' || (phase === 'stage' && lastPhase === 'joining'))
      if (deploy && index >= 0 && !inArena) {
        console.log(`[CLIENT] deploying as participant ${index + 1}/${e.participants.length}`)
        void movePlayerTo({ newRelativePosition: deploySpot(index, e.participants.length), cameraTarget: Vector3.create(ARENA_CENTER.x, ARENA_Y + 1, ARENA_CENTER.z) })
      }
      // lastPhase '' = first state seen since the scene (re)loaded: a reload
      // always starts in the lounge, even mid-encounter (owner request
      // 2026-11-28), where they are a spectator (isFighting).
      if (phase === 'ready' || lastPhase === '') {
        returnPending = true
      } else {
        returnPending = false
      }
      lastPhase = phase
    }

    // Spectators stay in the lounge while an encounter runs (GDD §13.4).
    if (phase === 'ready' || phase === 'joining' || isFighting() || !inArena) strandedSince = 0
    else if (strandedSince === 0) strandedSince = Date.now()
    else if (Date.now() - strandedSince > 1500) {
      strandedSince = 0
      console.log('[CLIENT] spectator in the arena: back to the lounge')
      returnPending = true
    }

    // Return: anyone in the arena while it's idle goes back to the lounge.
    if (returnPending && player) {
      returnPending = false
      if (inArena) {
        void movePlayerTo({ newRelativePosition: loungeSpot(), cameraTarget: Vector3.create(ARENA_CENTER.x, LOUNGE_FLOOR_Y + 0.5, ARENA_CENTER.z) })
      }
    }

    const joined = myParticipantIndex() >= 0
    const secsLeft = Math.max(0, Math.ceil((Number(e.countdownEndsAt) - serverNow()) / 1000))
    const count = e.participants.length
    station.update(dt, joined, count)
    if (phase === 'joining')
      station.setScreen(
        joined ? "YOU'RE IN - STARTS IN" : 'ENCOUNTER STARTS IN',
        secsLeft,
        `${count} joined - press ${joined ? 'again to withdraw' : 'to join'}`
      )
    else if (phase === 'countdown') station.setScreen('ENCOUNTER STARTING', Math.max(1, secsLeft))
    else
      station.setScreen(
        phase === 'ready'
          ? 'PARTICIPATION STATION\nPress the button to volunteer'
          : phase === 'victory'
            ? 'PRINTER JAMMED\nreturning soon'
            : phase === 'failure'
              ? 'INVOLUNTARY REDUNDANCY\nreturning soon'
              : 'ENCOUNTER IN PROGRESS\nWatch from the windows'
      )

    const hover =
      phase === 'ready' || (phase === 'joining' && !joined)
        ? 'Join the encounter'
        : phase === 'joining'
          ? 'Withdraw'
          : 'Encounter in progress'
    if (hover !== lastHover) {
      const info = PointerEvents.getMutableOrNull(station.entity)?.pointerEvents[0]?.eventInfo
      if (info) {
        info.hoverText = hover
        lastHover = hover
      }
    }
  })
}
