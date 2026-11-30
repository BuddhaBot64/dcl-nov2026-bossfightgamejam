import { ColliderLayer, Entity, GltfContainer, Material, MeshCollider, MeshRenderer, Transform, engine } from '@dcl/sdk/ecs'
import { Color3, Quaternion, Vector3 } from '@dcl/sdk/math'

// The tutorial: freestanding safety signs (blender/safety_sign.py) about the
// lounge, one picture each from the 3 x 3 sheet drawn by
// tools/gen-safety-signs.mjs.

const SIGN_MODEL = 'assets/models/lounge/safety_sign.glb'
const PICTURES = 'assets/images/safety-signs.png'
const GRID = 3
/** Must match the board in blender/safety_sign.py. */
const PICTURE = { width: 1.6, height: 2, centerY: 2, front: 0.034 }
const BOARD_TOP = 3.04

/** Owner 2026-11-30: 25% smaller than modelled. */
const SIZE = 0.75

/** One per picture, in order; yaw 0 faces north (the spawn), negative turns west, positive east. Owner 2026-11-30:
 *  1 by the station, 2 and 3 straight in front of the spawn area, the rest scattered about the room. */
const SPOTS: { x: number; z: number; yaw: number }[] = [
  { x: 26.5, z: 27.6, yaw: -25 }, // report for duty
  { x: 25.4, z: 37.2, yaw: -6 }, // grab paper (players look south, so east is on their left)
  { x: 22.6, z: 37.2, yaw: 6 }, // jam the printer
  { x: 31.4, z: 39.5, yaw: -62 }, // lit panels: outside the executive office
  { x: 17.2, z: 43.3, yaw: 80 }, // paper spray: by the bar stools
  { x: 14.8, z: 39.2, yaw: 62 }, // staple burst: at the end of the bar
  { x: 17.2, z: 31.1, yaw: 60 }, // toner blast: between the sofas and the window chairs
  { x: 30.7, z: 32.6, yaw: -65 }, // fire walls: beside the conference table
  { x: 20.3, z: 26.6, yaw: 25 } // burning bins: at the window
]

function pictureUvs(index: number): number[] {
  const u0 = (index % GRID) / GRID
  const u1 = u0 + 1 / GRID
  const v1 = 1 - Math.floor(index / GRID) / GRID
  const v0 = v1 - 1 / GRID
  const side = [u0, v0, u0, v1, u1, v1, u1, v0]
  return [...side, ...side]
}

/** Builds the signs; returns what must be hidden from players in the arena. */
export function buildLoungeSigns(floorY: number): { models: Entity[]; pictures: Entity[] } {
  const models: Entity[] = []
  const pictures: Entity[] = []
  SPOTS.forEach((spot, i) => {
    const stand = engine.addEntity()
    Transform.create(stand, {
      position: Vector3.create(spot.x, floorY, spot.z),
      rotation: Quaternion.fromEulerDegrees(0, 180 + spot.yaw, 0), // a plane's picture faces -Z
      scale: Vector3.create(SIZE, SIZE, SIZE)
    })
    GltfContainer.create(stand, { src: SIGN_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    models.push(stand)

    const body = engine.addEntity()
    Transform.create(body, {
      parent: stand,
      position: Vector3.create(0, BOARD_TOP / 2, 0),
      scale: Vector3.create(1.68, BOARD_TOP, 0.1)
    })
    MeshCollider.setBox(body, ColliderLayer.CL_PHYSICS)

    const picture = engine.addEntity()
    Transform.create(picture, {
      parent: stand,
      position: Vector3.create(0, PICTURE.centerY, -PICTURE.front),
      scale: Vector3.create(PICTURE.width, PICTURE.height, 1)
    })
    MeshRenderer.setPlane(picture, pictureUvs(i))
    const src = Material.Texture.Common({ src: PICTURES })
    Material.setPbrMaterial(picture, {
      texture: src,
      emissiveTexture: src,
      emissiveColor: Color3.White(),
      emissiveIntensity: 0.3, // legible in the dim lounge without blooming
      roughness: 1,
      metallic: 0,
      specularIntensity: 0,
      castShadows: false
    })
    pictures.push(picture)
  })
  return { models, pictures }
}
