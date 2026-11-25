import {
  ColliderLayer,
  engine,
  Material,
  MeshRenderer,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

/** One local prototype bundle; it disappears after a successful collection. */
export function setupAmmoPickup(onCollect: () => boolean): void {
  const position = Vector3.create(32, 0.6, 24)
  const pickup = engine.addEntity()
  Transform.create(pickup, { position, scale: Vector3.create(0.8, 0.8, 0.8) })
  MeshRenderer.setBox(pickup)
  Material.setPbrMaterial(pickup, {
    albedoColor: Color4.create(0.15, 0.95, 0.35, 1),
    emissiveColor: Color4.create(0.05, 0.65, 0.15, 1),
    emissiveIntensity: 0.8
  })

  const trigger = engine.addEntity()
  Transform.create(trigger, { position, scale: Vector3.create(2, 2, 2) })
  TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(trigger, (event) => {
    if (event.trigger?.entity !== engine.PlayerEntity || !onCollect()) return
    engine.removeEntity(pickup)
    engine.removeEntity(trigger)
  })
}
