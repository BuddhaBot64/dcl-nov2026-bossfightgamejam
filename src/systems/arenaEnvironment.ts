import { ColliderLayer, Entity, GltfContainer, Transform, engine } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

// Office maze + enclosure built in Blender by blender/arena_environment.py.
// Both GLBs have their origin at the arena centre. The Blender layout has
// north = +Y; glTF import turns that 180 degrees in Decentraland, so both are
// yawed 180 degrees to put the Desk Department on the lounge (north) side.
const MAZE_MODEL = 'assets/models/arena/arena_maze.glb'
const ENCLOSURE_MODEL = 'assets/models/arena/arena_enclosure.glb'
const LAYOUT_YAW = Quaternion.fromEulerDegrees(0, 180, 0)

/**
 * Maze rides the rotating floor (child of the floor pivot). The perimeter wall
 * and see-through ceiling are static. Their `_collider` meshes are physics only:
 * a pointer collider on the ceiling would swallow the throw clicks that arrive
 * on the root entity.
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
}
