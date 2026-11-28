import {
  ColliderLayer,
  Entity,
  GltfContainer,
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
const LAYOUT_YAW = Quaternion.fromEulerDegrees(0, 180, 0)

/** Glow plate laid over a panel's 1 m inner square (panel top is 0.16 m). */
const PANEL_GLOW_Y = 0.165
const PANEL_GLOW_SIZE = 0.98
/** Walk-on zones: a dump's footprint plus a step, and the 1.8 m panel. */
const DUMP_ZONE = Vector3.create(2.2, 2, 2.2)
const PANEL_ZONE = Vector3.create(1.8, 2, 1.8)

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

function piece(floorPivot: Entity, spot: { x: number; z: number; yawDeg: number }, src: string): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    parent: floorPivot,
    position: Vector3.create(spot.x, ARENA_FLOOR_Y, spot.z),
    rotation: Quaternion.fromEulerDegrees(0, spot.yawDeg, 0)
  })
  // No collider: players walk onto both pieces.
  GltfContainer.create(e, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return e
}

/**
 * Maze, ammo dumps and panels ride the rotating floor (children of the floor
 * pivot). The perimeter wall and invisible ceiling are static. Their
 * `_collider` meshes are physics only: a pointer collider on the ceiling would
 * swallow the throw clicks that arrive on the root entity.
 */
export function setupArenaEnvironment(floorPivot: Entity, center: Vector3): void {
  const maze = engine.addEntity()
  Transform.create(maze, { parent: floorPivot, rotation: LAYOUT_YAW })
  GltfContainer.create(maze, {
    src: MAZE_MODEL,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })

  const enclosure = engine.addEntity()
  Transform.create(enclosure, { position: center, rotation: LAYOUT_YAW })
  GltfContainer.create(enclosure, {
    src: ENCLOSURE_MODEL,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })

  ARENA_AMMO_DUMPS.forEach((spot, i) => {
    const dump = piece(floorPivot, spot, AMMO_DUMP_MODEL)
    zone(dump, DUMP_ZONE, (on) => (on ? arenaPieces.onDumps.add(i) : arenaPieces.onDumps.delete(i)))
    arenaPieces.dumps.push(dump)
  })

  ARENA_PANELS.forEach((spot, i) => {
    const panel = piece(floorPivot, spot, ACTIVATION_PANEL_MODEL)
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
