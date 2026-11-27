import {
  Billboard,
  BillboardMode,
  Entity,
  engine,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  PlayerIdentityData,
  pointerEventsSystem,
  Schemas,
  TextShape,
  Transform
} from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { currentFloorAngle } from './rotationPrototype'

// Phase 1 lobby prototype: greybox Executive Lounge, participation terminal,
// coordinated countdown, deployment into the arena, return to the lounge.
// Uses serverless sync because the Multiplayer Server is deferred.

export const LOUNGE_FLOOR_Y = 12
const LOUNGE_MIN_X = 6
const LOUNGE_MAX_X = 42
export const LOUNGE_MIN_Z = 41
const LOUNGE_MAX_Z = 47.5
const GLASS_MIN_X = 18
const GLASS_MAX_X = 30
const COUNTDOWN_MS = 10_000
const ENCOUNTER_MS = 20_000 // stand-in for a real encounter
const DEPLOY_RADIUS = 10
const ARENA_CENTER = Vector3.create(24, 0, 24)
const CANCEL_AFTER_EMPTY_MS = 1500

/** One per player, written only by its owner, so joins never conflict. */
const LobbyParticipant = engine.defineComponent('pjp:lobbyParticipant', {
  address: Schemas.String,
  joined: Schemas.Boolean
})

/** Shared timeline as timestamps: every client derives the phase itself. */
const LobbyState = engine.defineComponent('pjp:lobbyState', {
  countdownEndsAt: Schemas.Int64,
  encounterEndsAt: Schemas.Int64
})

enum SyncIds {
  LOBBY_STATE = 1
}

type Phase = 'idle' | 'countdown' | 'active'

function box(position: Vector3, scale: Vector3, color: Color4, collider = true): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position, scale })
  MeshRenderer.setBox(entity)
  if (collider) MeshCollider.setBox(entity)
  Material.setPbrMaterial(entity, { albedoColor: color, roughness: 0.8, metallic: 0 })
  return entity
}

/** Greybox Executive Lounge (glass strip, window, walls) and the participation terminal. */
export function buildLounge(): Entity {
  const y = LOUNGE_FLOOR_Y - 0.15
  const depth = LOUNGE_MAX_Z - LOUNGE_MIN_Z
  const midZ = (LOUNGE_MIN_Z + LOUNGE_MAX_Z) / 2
  const solid = Color4.create(0.55, 0.5, 0.45, 1)
  const glass = Color4.create(0.6, 0.85, 1, 0.25)
  const wall = Color4.create(0.85, 0.85, 0.82, 1)

  // Solid conference-room sides with a transparent glass viewing strip between.
  box(Vector3.create((LOUNGE_MIN_X + GLASS_MIN_X) / 2, y, midZ), Vector3.create(GLASS_MIN_X - LOUNGE_MIN_X, 0.3, depth), solid)
  box(Vector3.create((GLASS_MIN_X + GLASS_MAX_X) / 2, y, midZ), Vector3.create(GLASS_MAX_X - GLASS_MIN_X, 0.3, depth), glass)
  box(Vector3.create((GLASS_MAX_X + LOUNGE_MAX_X) / 2, y, midZ), Vector3.create(LOUNGE_MAX_X - GLASS_MAX_X, 0.3, depth), solid)

  // Observation window toward the arena, plus back and side walls.
  const wallY = LOUNGE_FLOOR_Y + 1.5
  const width = LOUNGE_MAX_X - LOUNGE_MIN_X
  box(Vector3.create(24, wallY, LOUNGE_MIN_Z), Vector3.create(width, 3, 0.1), glass)
  box(Vector3.create(24, wallY, LOUNGE_MAX_Z - 0.1), Vector3.create(width, 3, 0.2), wall)
  box(Vector3.create(LOUNGE_MIN_X, wallY, midZ), Vector3.create(0.2, 3, depth), wall)
  box(Vector3.create(LOUNGE_MAX_X, wallY, midZ), Vector3.create(0.2, 3, depth), wall)

  // Participation terminal at the window end, centred.
  const terminal = box(
    Vector3.create(24, LOUNGE_FLOOR_Y + 0.7, LOUNGE_MIN_Z + 1.2),
    Vector3.create(1.4, 1.4, 0.6),
    Color4.create(0.15, 0.55, 0.95, 1)
  )
  return terminal
}

export function setupLobbyPrototype(): void {
  const terminal = buildLounge()

  const label = engine.addEntity()
  Transform.create(label, { position: Vector3.create(24, LOUNGE_FLOOR_Y + 2.3, LOUNGE_MIN_Z + 1.2) })
  TextShape.create(label, { text: '', fontSize: 2.2, textColor: Color4.create(1, 1, 1, 1) })
  Billboard.create(label, { billboardMode: BillboardMode.BM_Y })

  const stateEntity = engine.addEntity()
  LobbyState.create(stateEntity, { countdownEndsAt: 0, encounterEndsAt: 0 })
  syncEntity(stateEntity, [LobbyState.componentId], SyncIds.LOBBY_STATE)

  let myEntity: Entity | undefined
  let myAddress = ''
  let lastPhase: Phase = 'idle'
  let deployed = false
  let emptySince = 0
  let lastLabel = ''

  function phaseAt(now: number): Phase {
    const state = LobbyState.get(stateEntity)
    if (state.countdownEndsAt > 0 && now < state.countdownEndsAt) return 'countdown'
    if (state.countdownEndsAt > 0 && now < state.encounterEndsAt) return 'active'
    return 'idle'
  }

  function joinedAddresses(): string[] {
    const set = new Set<string>()
    for (const [, participant] of engine.getEntitiesWith(LobbyParticipant)) {
      if (participant.joined && participant.address) set.add(participant.address)
    }
    return [...set].sort()
  }

  function cancelCountdown(reason: string): void {
    const state = LobbyState.getMutable(stateEntity)
    state.countdownEndsAt = 0
    state.encounterEndsAt = 0
    console.log(`Lobby: countdown cancelled (${reason}).`)
  }

  pointerEventsSystem.onPointerDown(
    { entity: terminal, opts: { button: InputAction.IA_POINTER, hoverText: 'Join / leave the next encounter', maxDistance: 8 } },
    () => {
      if (!myEntity) return
      const now = Date.now()
      const phase = phaseAt(now)
      if (phase === 'active') {
        console.log('Lobby: encounter in progress; joining is locked.')
        return
      }
      const mine = LobbyParticipant.getMutable(myEntity)
      mine.joined = !mine.joined
      console.log(`Lobby: ${myAddress.slice(0, 6)} ${mine.joined ? 'joined' : 'withdrew'}.`)
      if (mine.joined && phase === 'idle') {
        const state = LobbyState.getMutable(stateEntity)
        state.countdownEndsAt = now + COUNTDOWN_MS
        state.encounterEndsAt = now + COUNTDOWN_MS + ENCOUNTER_MS
        console.log('Lobby: countdown started.')
      } else if (!mine.joined && phase === 'countdown' && joinedAddresses().length === 0) {
        cancelCountdown('everyone withdrew')
      }
    }
  )

  engine.addSystem(() => {
    // Create this player's participation record once their identity is known.
    if (!myEntity) {
      const identity = PlayerIdentityData.getOrNull(engine.PlayerEntity)
      if (!identity) return
      myAddress = identity.address
      myEntity = engine.addEntity()
      LobbyParticipant.create(myEntity, { address: myAddress, joined: false })
      syncEntity(myEntity, [LobbyParticipant.componentId])
    }

    const now = Date.now()
    const phase = phaseAt(now)
    const joined = joinedAddresses()

    // Covers disconnects too: a countdown with nobody joined is cancelled.
    if (phase === 'countdown' && joined.length === 0) {
      if (emptySince === 0) emptySince = now
      else if (now - emptySince > CANCEL_AFTER_EMPTY_MS) cancelCountdown('no participants')
    } else {
      emptySince = 0
    }

    if (phase !== lastPhase) {
      onPhaseChange(lastPhase, phase, joined)
      lastPhase = phase
    }

    const state = LobbyState.get(stateEntity)
    const text =
      phase === 'countdown'
        ? `ENCOUNTER STARTS IN ${Math.ceil((state.countdownEndsAt - now) / 1000)}\n${joined.length} joined - click to join/leave`
        : phase === 'active'
          ? `ENCOUNTER IN PROGRESS\nreturn in ${Math.ceil((state.encounterEndsAt - now) / 1000)}s`
          : `PARTICIPATION TERMINAL\nclick to join the next encounter\n${joined.length} joined`
    if (text !== lastLabel) {
      TextShape.getMutable(label).text = text
      lastLabel = text
    }
  })

  function onPhaseChange(from: Phase, to: Phase, joined: string[]): void {
    console.log(`Lobby: phase ${from} -> ${to}; joined=[${joined.map((a) => a.slice(0, 6)).join(',')}]`)
    if (to === 'active') {
      // Participant list locks here. Each client decides only for itself.
      const index = joined.indexOf(myAddress)
      if (index < 0) {
        console.log('Lobby: spectating from the lounge.')
        return
      }
      deployed = true
      const count = joined.length
      const floorAngle = currentFloorAngle()
      // Gaps between the three fire-wall paths (walls at 0/120/240 deg).
      const angle =
        count <= 3
          ? Math.PI / 3 + (index * 2 * Math.PI) / 3 - floorAngle
          : Math.PI / 3 + (index * 2 * Math.PI) / count - floorAngle
      const target = Vector3.create(
        ARENA_CENTER.x + Math.cos(angle) * DEPLOY_RADIUS,
        0.4,
        ARENA_CENTER.z + Math.sin(angle) * DEPLOY_RADIUS
      )
      console.log(`Lobby: deploying as participant ${index + 1}/${count} to (${target.x.toFixed(1)}, ${target.z.toFixed(1)}).`)
      void movePlayerTo({ newRelativePosition: target, cameraTarget: Vector3.create(24, 1, 24) })
    }
    if (from === 'active' && deployed) {
      deployed = false
      if (myEntity) LobbyParticipant.getMutable(myEntity).joined = false
      const index = Math.max(0, joined.indexOf(myAddress))
      const back = Vector3.create(21 + (index % 4) * 2, LOUNGE_FLOOR_Y + 0.3, 45)
      console.log('Lobby: encounter over; returning to the lounge.')
      void movePlayerTo({ newRelativePosition: back, cameraTarget: Vector3.create(24, 0, 24) })
    }
  }
}
