import {
  Animator,
  AvatarModifierArea,
  AvatarModifierType,
  ColliderLayer,
  Entity,
  GltfContainer,
  GltfNodeModifiers,
  MeshCollider,
  TextShape,
  Transform,
  VisibilityComponent,
  engine
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_Y, isOnArenaLevel } from '../shared/arenaHeight'
import { buildLoungeSigns } from './loungeSigns'

// The Executive Lounge: a walled glass-floored room over the north half of the
// arena (blender/executive_lounge.py) and the participation station in it
// (blender/participation_station.py).
//
// The room reaches over the printer, between the arena and its camera, so it
// and the people in it are hidden from a player who is down in the arena.

export const LOUNGE_FLOOR_Y = ARENA_Y + 12
const ROOM_MODEL = 'assets/models/lounge/executive_lounge.glb'
const STATION_MODEL = 'assets/models/lounge/participation_station.glb'
/** The room spans x 12-36, z 24-47.5; its model's origin is above the arena's centre. */
const ROOM_ORIGIN = Vector3.create(24, LOUNGE_FLOOR_Y, 24)
/** At the window end, facing the elevators (GDD §13.2). */
const STATION_POSITION = Vector3.create(24, LOUNGE_FLOOR_Y, 27)
/** Holds everyone in the room; stays clear of the arena floor below. */
const ROOM_AREA = Vector3.create(26, 6, 26)
const ROOM_AREA_CENTER = Vector3.create(24, LOUNGE_FLOOR_Y + 2, 36)

/** Physics plus pointer: the third-person camera is only stopped by colliders on both. */
const SOLID = ColliderLayer.CL_PHYSICS | ColliderLayer.CL_POINTER

/**
 * Invisible lid over the room: it keeps players off the office's roof, and the
 * third-person camera (6.5 m over the feet) under 10 m; the ceiling is at 13 m.
 * Physics only, so the camera passes through it. The lid's underside is this
 * far over the floor: feet stay about 3.2 m up at most.
 */
const LID_Y = 5

type Clip = 'Ready' | 'Press' | 'Joined' | 'Release'
/** Seconds the one-off clips take (0: loops). */
const CLIP_SECONDS: Record<Clip, number> = { Ready: 0, Press: 1.2, Joined: 0, Release: 0.8 }

export type Station = {
  entity: Entity
  /** The screen: a message on its own, or a message above a big countdown with a note under it. */
  setScreen(message: string, countdown?: number, note?: string): void
  /** Call every frame: whether the local player has joined, and how many have. */
  update(dt: number, joined: boolean, joinedCount: number): void
}

function sign(
  value: string,
  position: Vector3,
  rotation: Quaternion,
  fontSize: number,
  color: Color4,
  parent?: Entity
): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, position, rotation })
  TextShape.create(e, { text: value, fontSize, textColor: color })
  return e
}

export function buildLounge(): Station {
  const room = engine.addEntity()
  Transform.create(room, { position: ROOM_ORIGIN, rotation: Quaternion.fromEulerDegrees(0, 180, 0) })
  GltfContainer.create(room, {
    src: ROOM_MODEL,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: SOLID
  })

  const lid = engine.addEntity()
  Transform.create(lid, {
    position: Vector3.create(24, LOUNGE_FLOOR_Y + LID_Y + 0.25, 35.75),
    scale: Vector3.create(24, 0.5, 23.5)
  })
  MeshCollider.setBox(lid, ColliderLayer.CL_PHYSICS)

  const amber = Color4.create(1, 0.7, 0.25, 1)
  const north = Quaternion.Identity()
  const y = LOUNGE_FLOOR_Y
  const signs = [
    sign('PH', Vector3.create(22, y + 3.15, 47.15), north, 2, amber),
    sign('PH', Vector3.create(26, y + 3.15, 47.15), north, 2, amber),
    sign(
      'PENTHOUSE\nManagement only.\nEmployees: take the stairs.',
      Vector3.create(24, y + 2.12, 47.2),
      north,
      0.72,
      Color4.White()
    ),
    sign(
      'EXECUTIVE OFFICE\nDo not disturb. Ever.',
      Vector3.create(30.12, y + 2.1, 45.55),
      Quaternion.fromEulerDegrees(0, 90, 0),
      0.72,
      Color4.create(0.12, 0.06, 0.02, 1)
    )
  ]

  const station = engine.addEntity()
  Transform.create(station, { position: STATION_POSITION })
  GltfContainer.create(station, {
    src: STATION_MODEL,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: SOLID
  })
  let clip: Clip = 'Ready'
  Animator.create(station, {
    states: (['Ready', 'Press', 'Joined', 'Release'] as Clip[]).map((c) => ({
      clip: c,
      playing: c === clip,
      loop: CLIP_SECONDS[c] === 0,
      shouldReset: CLIP_SECONDS[c] > 0,
      weight: 1,
      speed: 1
    }))
  })
  // On the station's screen, which leans back 8 degrees.
  const screen = engine.addEntity()
  Transform.create(screen, {
    parent: station,
    position: Vector3.create(0, 1.99, -0.375),
    rotation: Quaternion.lookRotation(Vector3.create(0, -0.139, -0.99))
  })
  const cyan = Color4.create(0.45, 0.95, 1, 1)
  const line = (height: number, fontSize: number, color: Color4) =>
    sign('', Vector3.create(0, height, 0), Quaternion.Identity(), fontSize, color, screen)
  const screenLines = {
    message: line(0, 1.1, cyan),
    heading: line(0.27, 1.2, cyan),
    countdown: line(0.0, 3.2, Color4.create(1, 0.75, 0.2, 1)),
    note: line(-0.28, 0.85, cyan)
  }

  const safety = buildLoungeSigns(LOUNGE_FLOOR_Y)

  // No shadows from up here: they darkened the arena below.
  for (const e of [room, station, ...safety.models]) GltfNodeModifiers.create(e, { modifiers: [{ path: '', castShadows: false }] })

  const avatarHider = engine.addEntity()
  Transform.create(avatarHider, { position: ROOM_AREA_CENTER })
  const shown = [room, station, ...Object.values(screenLines), ...signs, ...safety.models, ...safety.pictures]
  let hidden = false
  engine.addSystem(() => {
    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const hide = !!player && isOnArenaLevel(player.y)
    if (hide === hidden) return
    hidden = hide
    for (const e of shown) VisibilityComponent.createOrReplace(e, { visible: !hide })
    // In the arena the room must not catch throws, clicks or hover text: the battle camera is up there.
    for (const e of [room, station]) GltfContainer.getMutable(e).invisibleMeshesCollisionMask = hide ? ColliderLayer.CL_PHYSICS : SOLID
    if (hide) {
      AvatarModifierArea.createOrReplace(avatarHider, {
        area: ROOM_AREA,
        modifiers: [AvatarModifierType.AMT_HIDE_AVATARS],
        excludeIds: []
      })
    } else AvatarModifierArea.deleteFrom(avatarHider)
  })

  let clipTime = 0
  let lastCount = -1
  function play(next: Clip): void {
    clip = next
    clipTime = 0
    for (const state of Animator.getMutable(station).states) state.playing = state.clip === next
  }

  return {
    entity: station,
    setScreen(message, countdown, note = '') {
      const counting = countdown !== undefined
      const values = {
        message: counting ? '' : message,
        heading: counting ? message : '',
        countdown: counting ? `${countdown}` : '',
        note
      }
      for (const key of Object.keys(values) as (keyof typeof values)[]) {
        const e = screenLines[key]
        if (TextShape.get(e).text !== values[key]) TextShape.getMutable(e).text = values[key]
      }
    },
    update(dt, joined, joinedCount) {
      const someoneJoined = lastCount >= 0 && joinedCount > lastCount
      lastCount = joinedCount
      clipTime += dt
      if (clipTime < CLIP_SECONDS[clip]) return
      if (clip === 'Ready' && (joined || someoneJoined)) play('Press') // somebody else's press shows too
      else if (clip === 'Press') play(joined ? 'Joined' : 'Release')
      else if (clip === 'Joined' && !joined) play('Release')
      else if (clip === 'Release') play(joined ? 'Press' : 'Ready')
    }
  }
}
