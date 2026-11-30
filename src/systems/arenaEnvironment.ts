import {
  ColliderLayer,
  Entity,
  GltfContainer,
  GltfNodeModifiers,
  MeshRenderer,
  Transform,
  TriggerArea,
  engine,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  ACTIVATION_PANEL_MODEL,
  AMMO_DUMP_MODEL,
  ARENA_AMMO_DUMPS,
  ARENA_FLOOR_Y,
  ARENA_PANELS
} from '../config/arenaLayout'

// Office maze + enclosure built in Blender by blender/arena_environment.py.
// Both GLBs have their origin at the arena centre. The Blender layout has
// north = +Y; glTF import turns that 180 degrees in Decentraland, so both are
// yawed 180 degrees to put the Desk Department on the lounge (north) side.
const MAZE_MODEL = 'assets/models/arena/arena_maze.glb'
const ENCLOSURE_MODEL = 'assets/models/arena/arena_enclosure.glb'
/** blender/arena_windows.py: hung on the inside of the enclosure's wall. */
const WINDOWS_MODEL = 'assets/models/arena/arena_windows.glb'
/** blender/arena_posters.py: hung between the windows. */
const POSTERS_MODEL = 'assets/models/arena/arena_posters.glb'
const LAYOUT_YAW = Quaternion.fromEulerDegrees(0, 180, 0)

/** Glow plate laid over a panel's 1 m inner square (panel top is 0.16 m). */
const PANEL_GLOW_Y = 0.165
const PANEL_GLOW_SIZE = 0.98
/** Walk-on zones: a dump's footprint plus a step, and the 1.8 m panel. */
const DUMP_ZONE = Vector3.create(2.2, 2, 2.2)
const PANEL_ZONE = Vector3.create(1.8, 2, 1.8)
/** Ammo pick-ups hover above the floor, bobbing and spinning (owner request 2026-11-28). */
const DUMP_HOVER_Y = 0.65 // bottom of the paper stack, mid-bob
const DUMP_BOB = 0.15
const DUMP_BOB_SECONDS = 2.4
const DUMP_SPIN_DEG_PER_SECOND = 75
/** Puts the model's visual centre (off its origin) on the spin axis. */
const DUMP_MODEL_OFFSET = Vector3.create(0.046, 0, -0.112)

/** Floor-mounted gameplay pieces, filled in by setupArenaEnvironment (client only). */
export const arenaPieces = {
  dumps: [] as Entity[],
  panels: [] as Entity[],
  panelGlows: [] as Entity[],
  /** Dump / panel ids the local player is standing on. */
  onDumps: new Set<number>(),
  onPanels: new Set<number>()
}

function zone(parent: Entity, size: Vector3, inside: (on: boolean) => void): void {
  const trigger = engine.addEntity()
  Transform.create(trigger, { parent, position: Vector3.create(0, size.y / 2, 0), scale: size })
  TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(true))
  triggerAreaEventsSystem.onTriggerExit(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(false))
}

function anchor(floorPivot: Entity, spot: { x: number; z: number; yawDeg: number }): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    parent: floorPivot,
    position: Vector3.create(spot.x, ARENA_FLOOR_Y, spot.z),
    rotation: Quaternion.fromEulerDegrees(0, spot.yawDeg, 0)
  })
  return e
}

/** No collider: players walk onto both pieces. */
function addModel(e: Entity, src: string): void {
  GltfContainer.create(e, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
}

/** Bob and spin the visible ammo pick-ups. Visual only: zones stay on the anchors. */
function dumpHoverSystem(spinners: Entity[]): (dt: number) => void {
  let time = 0
  return (dt) => {
    time += dt
    spinners.forEach((spinner, i) => {
      // Taken dumps are scaled to zero (encounterClient.ts).
      if (!(Transform.get(arenaPieces.dumps[i]).scale.x > 0)) return
      const phase = i * 2.4 // neighbours out of step
      const t = Transform.getMutable(spinner)
      t.position.y = DUMP_HOVER_Y + DUMP_BOB * Math.sin((time / DUMP_BOB_SECONDS) * Math.PI * 2 + phase)
      t.rotation = Quaternion.fromEulerDegrees(0, (time * DUMP_SPIN_DEG_PER_SECOND + i * 67) % 360, 0)
    })
  }
}

let mazeEntity: Entity | undefined

/** Make the maze's walls and furniture solid (or not) for the local player only. The perimeter stays solid. */
export function setMazeSolid(solid: boolean): void {
  if (mazeEntity === undefined) return
  GltfContainer.getMutable(mazeEntity).invisibleMeshesCollisionMask = solid ? ColliderLayer.CL_PHYSICS : 0
}

/**
 * Everything rides the rotating floor (children of the floor pivot), the
 * perimeter wall with its windows and the invisible ceiling included (owner
 * 2026-11-30). Their
 * `_collider` meshes are physics only: a pointer collider on the ceiling would
 * swallow the throw clicks that arrive on the root entity.
 */
export function setupArenaEnvironment(floorPivot: Entity): void {
  const maze = engine.addEntity()
  mazeEntity = maze
  Transform.create(maze, { parent: floorPivot, rotation: LAYOUT_YAW })
  GltfContainer.create(maze, {
    src: MAZE_MODEL,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })

  const enclosure = engine.addEntity()
  Transform.create(enclosure, { parent: floorPivot, rotation: LAYOUT_YAW })
  GltfContainer.create(enclosure, {
    src: ENCLOSURE_MODEL,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })

  const windows = engine.addEntity()
  Transform.create(windows, { parent: floorPivot, rotation: LAYOUT_YAW })
  GltfContainer.create(windows, { src: WINDOWS_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  GltfNodeModifiers.create(windows, { modifiers: [{ path: '', castShadows: false }] })

  const posters = engine.addEntity()
  Transform.create(posters, { parent: floorPivot, rotation: LAYOUT_YAW })
  GltfContainer.create(posters, { src: POSTERS_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  GltfNodeModifiers.create(posters, { modifiers: [{ path: '', castShadows: false }] })

  const spinners: Entity[] = []
  ARENA_AMMO_DUMPS.forEach((spot, i) => {
    // anchor (shown/hidden, holds the zone) > spinner (bob + spin) > centred model
    const dump = anchor(floorPivot, spot)
    const spinner = engine.addEntity()
    Transform.create(spinner, { parent: dump, position: Vector3.create(0, DUMP_HOVER_Y, 0) })
    const model = engine.addEntity()
    Transform.create(model, { parent: spinner, position: DUMP_MODEL_OFFSET })
    addModel(model, AMMO_DUMP_MODEL)
    spinners.push(spinner)
    zone(dump, DUMP_ZONE, (on) => (on ? arenaPieces.onDumps.add(i) : arenaPieces.onDumps.delete(i)))
    arenaPieces.dumps.push(dump)
  })
  engine.addSystem(dumpHoverSystem(spinners))

  ARENA_PANELS.forEach((spot, i) => {
    const panel = anchor(floorPivot, spot)
    addModel(panel, ACTIVATION_PANEL_MODEL)
    zone(panel, PANEL_ZONE, (on) => (on ? arenaPieces.onPanels.add(i) : arenaPieces.onPanels.delete(i)))
    // Flat glow plate over the inner square; the encounter client colours it.
    const glow = engine.addEntity()
    // A thin box, not a plane: the rotated plane faced down and was culled
    // from above (seen in Explorer 2026-11-28).
    Transform.create(glow, {
      parent: panel,
      position: Vector3.create(0, PANEL_GLOW_Y, 0),
      scale: Vector3.create(PANEL_GLOW_SIZE, 0.01, PANEL_GLOW_SIZE)
    })
    MeshRenderer.setBox(glow)
    arenaPieces.panels.push(panel)
    arenaPieces.panelGlows.push(glow)
  })
}
