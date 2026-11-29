import { Billboard, BillboardMode, engine, InputAction, PointerEvents, pointerEventsSystem, TextShape, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER, ARENA_SAFE_RADIUS } from '../config/encounterConfig'
import { encounterRoom } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { playButton } from './audio'
import { currentEncounter, isFighting, myParticipantIndex } from './encounterClient'
import { buildLounge, LOUNGE_FLOOR_Y, LOUNGE_MIN_Z } from './lobbyPrototype'
import { currentFloorAngle } from './rotationPrototype'

// Executive Lounge flow (GDD §12-13):
// - joining at the participation terminal opens a join window (joinCountdownMs);
//   anyone can join or withdraw there until it ends, then the list locks
// - every participant deploys at the same moment, spread over the gaps between
//   the fire-wall paths; a short get-ready runs in the arena before Stage 1
// - after the result is shown, everyone in the arena returns to the lounge
// The server owns the participant list (encounterServer.ts).

const ARENA_MAX_Y = 6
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
  return Vector3.create(ARENA_CENTER.x + Math.cos(a) * DEPLOY_RADIUS, 0.4, ARENA_CENTER.z + Math.sin(a) * DEPLOY_RADIUS)
}

function loungeSpot(): Vector3 {
  return Vector3.create(22 + Math.random() * 4, LOUNGE_FLOOR_Y + 0.3, 45)
}

export function setupLounge(): void {
  const terminal = buildLounge()

  const label = engine.addEntity()
  Transform.create(label, { position: Vector3.create(24, LOUNGE_FLOOR_Y + 2.3, LOUNGE_MIN_Z + 1.2) })
  TextShape.create(label, { text: '', fontSize: 2.2, textColor: Color4.create(1, 1, 1, 1) })
  Billboard.create(label, { billboardMode: BillboardMode.BM_Y })

  pointerEventsSystem.onPointerDown(
    { entity: terminal, opts: { button: InputAction.IA_POINTER, hoverText: 'Join the encounter', maxDistance: 8 } },
    () => {
      const phase = currentEncounter()?.phase
      if (!isStateSyncronized() || (phase !== 'ready' && phase !== 'joining')) return
      playButton()
      encounterRoom.send('setParticipation', { join: phase === 'ready' || myParticipantIndex() < 0 })
    }
  )

  let lastPhase = ''
  let lastText = ''
  let lastHover = ''
  // Set whenever the encounter (re)enters 'ready' — after a result, on first
  // sync after a scene reload, or after a server restart mid-fight. Resolved
  // once the player's position is known, so nobody is left stranded on the
  // arena floor with no way back up to the terminal.
  let returnPending = false
  let strandedSince = 0
  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e) return
    const phase = e.phase
    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const inArena = !!player && player.y < ARENA_MAX_Y

    if (phase !== lastPhase) {
      // Deploy: everyone on the locked list goes in together ('stage' covers a
      // client that missed the short get-ready phase).
      const index = myParticipantIndex()
      const deploy = lastPhase !== '' && (phase === 'countdown' || (phase === 'stage' && lastPhase === 'joining'))
      if (deploy && index >= 0 && !inArena) {
        console.log(`[CLIENT] deploying as participant ${index + 1}/${e.participants.length}`)
        void movePlayerTo({ newRelativePosition: deploySpot(index, e.participants.length), cameraTarget: Vector3.create(ARENA_CENTER.x, 1, ARENA_CENTER.z) })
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
        void movePlayerTo({ newRelativePosition: loungeSpot(), cameraTarget: Vector3.create(ARENA_CENTER.x, 0, ARENA_CENTER.z) })
      }
    }

    const joined = myParticipantIndex() >= 0
    const secsLeft = Math.max(0, Math.ceil((Number(e.countdownEndsAt) - serverNow()) / 1000))
    const text =
      phase === 'ready'
        ? 'PARTICIPATION TERMINAL\nclick to join the encounter'
        : phase === 'joining'
          ? '' // the HUD banner shows the join countdown and would cover this label
          : phase === 'countdown'
          ? `ENCOUNTER STARTING  ${Math.max(1, secsLeft)}`
          : phase === 'victory'
            ? 'PRINTER JAMMED\nreturning soon'
            : phase === 'failure'
              ? 'INVOLUNTARY REDUNDANCY\nreturning soon'
              : 'ENCOUNTER IN PROGRESS\nwatch from the windows'
    if (text !== lastText) {
      TextShape.getMutable(label).text = text
      lastText = text
    }

    const hover =
      phase === 'ready' || (phase === 'joining' && !joined)
        ? 'Join the encounter'
        : phase === 'joining'
          ? 'Withdraw'
          : 'Encounter in progress'
    if (hover !== lastHover) {
      const info = PointerEvents.getMutableOrNull(terminal)?.pointerEvents[0]?.eventInfo
      if (info) {
        info.hoverText = hover
        lastHover = hover
      }
    }
  })
}
