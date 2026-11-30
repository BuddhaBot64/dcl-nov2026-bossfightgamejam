import {
  AvatarModifierArea,
  AvatarModifierType,
  engine,
  Entity,
  GltfContainer,
  PlayerIdentityData,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, HIT_BLINK_CONFIG } from '../config/encounterConfig'
import { ARENA_Y } from '../shared/arenaHeight'
import { PlayerHealth } from '../shared/encounterSchemas'

// A player who loses health blinks translucent -> opaque three times. Health is
// synced, so every client sees every player blink.
//
// SDK7 can't change an avatar's opacity, only hide it. For the translucent half
// of each blink the avatar is hidden (AvatarModifierArea over the arena that
// excludes everyone else) and a see-through figure stands in its place.

const { blinks, translucentMs, opaqueMs } = HIT_BLINK_CONFIG
const CYCLE_MS = translucentMs + opaqueMs
/** Covers the arena floor and stays below the lounge. */
const AREA_SIZE = Vector3.create(48, 7, 48)
const AREA_CENTER_Y = ARENA_Y + 2.5

/** See-through stand-in figure, origin at the feet (blender/blink_figure.py; its opacity is set there). */
const FIGURE_MODEL = 'assets/models/arena/blink_figure.glb'

type Ghost = { root: Entity; visible: boolean }
/** Figures are reused: one per player blinking at the same time, at most. */
const ghosts: Ghost[] = []
const ghostOf = new Map<string, Ghost>()

function createGhost(): Ghost {
  const root = engine.addEntity()
  Transform.create(root)
  GltfContainer.create(root, { src: FIGURE_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  VisibilityComponent.create(root, { visible: false })
  const ghost: Ghost = { root, visible: false }
  ghosts.push(ghost)
  return ghost
}

function showGhost(ghost: Ghost, visible: boolean): void {
  if (ghost.visible === visible) return
  ghost.visible = visible
  VisibilityComponent.getMutable(ghost.root).visible = visible
}

/** Put the figure where the avatar is: parented for the local player (no lag), copied for the others. */
function placeGhost(ghost: Ghost, player: Entity): void {
  const t = Transform.getMutable(ghost.root)
  if (player === engine.PlayerEntity) {
    t.parent = engine.PlayerEntity
    t.position = Vector3.Zero()
    t.rotation = Quaternion.Identity()
    return
  }
  const p = Transform.get(player)
  t.parent = undefined
  t.position = Vector3.clone(p.position)
  t.rotation = Quaternion.create(p.rotation.x, p.rotation.y, p.rotation.z, p.rotation.w)
}

/** Nearby players by lower-case address. */
function players(): Map<string, Entity> {
  const found = new Map<string, Entity>()
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData, Transform)) {
    found.set(identity.address.toLowerCase(), entity)
  }
  return found
}

export function setupHitBlink(): void {
  createGhost() // loads the model before the first hit needs it
  const lastHp = new Map<string, number>()
  const blinkStart = new Map<string, number>()
  let area: Entity | undefined
  let areaKey = ''

  engine.addSystem(() => {
    const now = Date.now()
    for (const [, h] of engine.getEntitiesWith(PlayerHealth)) {
      const before = lastHp.get(h.address)
      if (before === h.hp) continue
      lastHp.set(h.address, h.hp)
      // First sight of a record is not a hit; a new hit restarts the blinking.
      if (before === undefined || h.hp > before) continue
      blinkStart.set(h.address, now)
      console.log(`[CLIENT] hit blink ${h.address.slice(0, 6)} ${before} -> ${h.hp}`)
    }
    if (blinkStart.size === 0) return

    const present = players()
    const hidden = new Set<string>()
    for (const [address, start] of [...blinkStart]) {
      const player = present.get(address)
      const t = now - start
      if (player === undefined || t >= blinks * CYCLE_MS) {
        blinkStart.delete(address)
        const done = ghostOf.get(address)
        if (done) showGhost(done, false)
        ghostOf.delete(address)
        continue
      }
      const translucent = t % CYCLE_MS < translucentMs
      let ghost = ghostOf.get(address)
      if (!ghost) {
        ghost = ghosts.find((g) => ![...ghostOf.values()].includes(g)) ?? createGhost()
        ghostOf.set(address, ghost)
      }
      if (translucent) {
        hidden.add(address)
        placeGhost(ghost, player)
      }
      showGhost(ghost, translucent)
    }

    // Removing the area shows everyone again, so nobody can be left hidden.
    if (blinkStart.size === 0) {
      if (area !== undefined) engine.removeEntity(area)
      area = undefined
      areaKey = ''
      return
    }
    const excludeIds = [...present.keys()].filter((address) => !hidden.has(address))
    const key = excludeIds.join()
    if (area !== undefined && key === areaKey) return
    areaKey = key
    if (area === undefined) {
      area = engine.addEntity()
      Transform.create(area, { position: Vector3.create(ARENA_CENTER.x, AREA_CENTER_Y, ARENA_CENTER.z) })
    }
    AvatarModifierArea.createOrReplace(area, {
      area: AREA_SIZE,
      modifiers: [AvatarModifierType.AMT_HIDE_AVATARS],
      excludeIds
    })
  })
}
