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

export function yawToward(angle: number): Quaternion {
  // A box's local +X points along `angle` (x = cos, z = sin).
  return Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)
}
