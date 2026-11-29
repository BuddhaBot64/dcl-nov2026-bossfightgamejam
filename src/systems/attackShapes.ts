import { Entity, engine, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

// Simple shapes shared by the printer's attacks (attacks.ts, tonerBlast.ts).

export function box(position: Vector3, scale: Vector3, rotation: Quaternion, color: Color4, glow = 0.8): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, scale, rotation })
  MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: glow })
  return e
}

const SHEET_TEXTURE = 'assets/images/paper-sheet.png' // tools/gen-paper-sheet.js
// A box's UVs are 8 values per face: top, bottom, then the four sides (checked in
// Explorer); the rest of the 96 are unused. Top and bottom show the whole texture;
// the sides take its corner, so they are solid red.
const SHEET_UVS = Array.from({ length: 12 }, (_, face) =>
  face < 2 ? [0, 1, 1, 1, 1, 0, 0, 0] : [0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02]
).flat()

/** A flying sheet of paper: white with a red border. No glow: it would wash the red out. */
export function paperSheet(position: Vector3, scale: Vector3, rotation: Quaternion): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, scale, rotation })
  MeshRenderer.setBox(e, SHEET_UVS)
  Material.setPbrMaterial(e, { texture: Material.Texture.Common({ src: SHEET_TEXTURE }), roughness: 1, metallic: 0 })
  return e
}

export function yawToward(angle: number): Quaternion {
  // A box's local +X points along `angle` (x = cos, z = sin).
  return Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)
}
