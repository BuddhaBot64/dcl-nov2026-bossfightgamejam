import { Billboard, BillboardMode, engine, InputAction, pointerEventsSystem, TextShape, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER } from '../config/encounterConfig'
import { encounterRoom } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { currentEncounter } from './encounterClient'
import { buildLounge, LOUNGE_FLOOR_Y, LOUNGE_MIN_Z } from './lobbyPrototype'
import { currentFloorAngle } from './rotationPrototype'

// Executive Lounge flow for the single-client slice (GDD §12-13):
// - the participation terminal starts an encounter when the arena is ready
// - the player who started it is deployed into a gap between the fire-wall paths
// - after the result is shown, everyone in the arena returns to the lounge
// Multi-player opt-in, participant lists and spectators come in Phase 4.

const ARENA_MAX_Y = 6
const DEPLOY_RADIUS = 10

function deploySpot(): Vector3 {
  // Gap between the three wall paths (walls at 0/120/240 deg relative to the floor).
  const a = Math.PI / 3 - currentFloorAngle()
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

  let iStarted = false
  let nonce = 0
  pointerEventsSystem.onPointerDown(
    { entity: terminal, opts: { button: InputAction.IA_POINTER, hoverText: 'Start the encounter', maxDistance: 8 } },
    () => {
      if (!isStateSyncronized() || currentEncounter()?.phase !== 'ready') return
      iStarted = true
      encounterRoom.send('requestStart', { nonce: ++nonce })
    }
  )

  let lastPhase = ''
  let lastText = ''
  // Set whenever the encounter (re)enters 'ready' — after a result, on first
  // sync after a scene reload, or after a server restart mid-fight. Resolved
  // once the player's position is known, so nobody is left stranded on the
  // arena floor with no way back up to the terminal.
  let returnPending = false
  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e) return
    const phase = e.phase
    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const inArena = !!player && player.y < ARENA_MAX_Y

    if (phase !== lastPhase) {
      // Deploy: the player who pressed the terminal goes into the arena.
      if (phase === 'countdown' && iStarted && !inArena) {
        void movePlayerTo({ newRelativePosition: deploySpot(), cameraTarget: Vector3.create(ARENA_CENTER.x, 1, ARENA_CENTER.z) })
      }
      // lastPhase '' = first state seen since the scene (re)loaded: a reload
      // always starts in the lounge, even mid-encounter (owner request
      // 2026-11-28; rejoining as a spectator is Phase 4).
      if (phase === 'ready' || lastPhase === '') {
        if (phase === 'ready') iStarted = false
        returnPending = true
      } else {
        returnPending = false
      }
      lastPhase = phase
    }

    // Return: anyone in the arena while it's idle goes back to the lounge.
    if (returnPending && player) {
      returnPending = false
      if (inArena) {
        void movePlayerTo({ newRelativePosition: loungeSpot(), cameraTarget: Vector3.create(ARENA_CENTER.x, 0, ARENA_CENTER.z) })
      }
    }

    const text =
      phase === 'ready'
        ? 'PARTICIPATION TERMINAL\nclick to start the encounter'
        : phase === 'countdown'
          ? `ENCOUNTER STARTING  ${Math.max(1, Math.ceil((Number(e.countdownEndsAt) - serverNow()) / 1000))}`
          : phase === 'victory'
            ? 'PRINTER JAMMED\nreturning soon'
            : phase === 'failure'
              ? 'DOOMSDAY REACHED\nreturning soon'
              : `ENCOUNTER IN PROGRESS\njam ${Math.floor(e.jam)}%`
    if (text !== lastText) {
      TextShape.getMutable(label).text = text
      lastText = text
    }
  })
}
