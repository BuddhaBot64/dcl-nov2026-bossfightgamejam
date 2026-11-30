import { ColliderLayer, engine, Material, MeshCollider, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

/**
 * TEMPORARY (fifth-floor step 1): plain boxes on the 16 outer parcels of the
 * 5 x 5 layout, to check that the base parcel 1,1 keeps the arena at (24, 24)
 * and that everything from -16 to 64 is inside the scene. Replaced by the city.
 */

const PARCEL = 16
/** Parcel offsets from the base, along x and z: -1 is the new western/southern row. */
const FIRST = -1
const LAST = 3

const GREY = Color4.create(0.45, 0.45, 0.5, 1)
const ROAD = Color4.create(0.2, 0.2, 0.22, 1)
const POST = Color4.create(1, 1, 1, 1)

function cornerColor(px: number, pz: number): Color4 | undefined {
  if (px === FIRST && pz === FIRST) return Color4.Red() // south-west
  if (px === LAST && pz === FIRST) return Color4.Green() // south-east
  if (px === LAST && pz === LAST) return Color4.Blue() // north-east
  if (px === FIRST && pz === LAST) return Color4.Yellow() // north-west
  return undefined
}

function box(position: Vector3, scale: Vector3, color: Color4) {
  const entity = engine.addEntity()
  Transform.create(entity, { position, scale })
  MeshRenderer.setBox(entity)
  MeshCollider.setBox(entity, ColliderLayer.CL_PHYSICS)
  Material.setPbrMaterial(entity, { albedoColor: color, roughness: 1, metallic: 0 })
}

export function setupCityLayoutTest() {
  for (let px = FIRST; px <= LAST; px++) {
    for (let pz = FIRST; pz <= LAST; pz++) {
      const inner = px > FIRST && px < LAST && pz > FIRST && pz < LAST
      if (inner) continue
      const x = (px + 0.5) * PARCEL
      const z = (pz + 0.5) * PARCEL
      const height = pz === FIRST ? 28 : 12
      // Street slab to walk on, a building, and roads left around it.
      box(Vector3.create(x, 0.05, z), Vector3.create(PARCEL, 0.1, PARCEL), ROAD)
      box(Vector3.create(x, height / 2, z), Vector3.create(9, height, 9), cornerColor(px, pz) ?? GREY)
    }
  }
  // Posts just inside the four extreme corners: missing = outside the bounds.
  for (const x of [-15.5, 63.5]) {
    for (const z of [-15.5, 63.5]) box(Vector3.create(x, 2, z), Vector3.create(0.5, 4, 0.5), POST)
  }
}
