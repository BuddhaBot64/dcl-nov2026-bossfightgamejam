import { Animator, ColliderLayer, engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_FLOOR_Y } from '../config/arenaLayout'
import { ARENA_BASKETS } from '../config/basketLayout'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { floorToWorld } from '../shared/arenaFloor'
import { BasketState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { healthView, reportDamage } from './health'

// Waste baskets (GDD §5.4), riding the floor. The server says which are alight;
// this shows them burning and reports the local player touching a burning one.
// Only touching burns: the fire has no reach and the floor is never hot.

const MODEL = 'assets/models/arena/waste_basket.glb'
const CLIPS = ['Unlit', 'Ignite', 'Burn'] as const
type Clip = (typeof CLIPS)[number]
/** Length of the Ignite clip; Burn starts exactly where it ends. */
const IGNITE_MS = 1_000
/** Player centre to basket centre when touching: pressed against one measures 0.57-0.60 m in Explorer. */
const TOUCH_RADIUS = 0.65
/** Feet height over ARENA_Y below which a player can be touching it (standing on the rim included). */
const TOUCH_HEIGHT = ARENA_FLOOR_Y + 0.75
/** How often touching is reported while it lasts (the server accepts one hit per second). */
const REPORT_MS = 250

const baskets: Entity[] = []

/** Solid for the local player, or not (while a toner launch carries them through the maze). */
export function setBasketsSolid(solid: boolean): void {
  for (const e of baskets) GltfContainer.getMutable(e).invisibleMeshesCollisionMask = solid ? ColliderLayer.CL_PHYSICS : 0
}

function litTimes(): readonly (number | bigint)[] | undefined {
  for (const [, s] of engine.getEntitiesWith(BasketState)) return s.litAt
  return undefined
}

/** Does the straight line a-b pass, seen from above, within `radius` of a burning basket's centre? */
export function passesBurningBasket(a: Vector3, b: Vector3, radius: number): boolean {
  const litAt = litTimes()
  if (!litAt) return false
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  return ARENA_BASKETS.some((spot, i) => {
    if (Number(litAt[i] ?? 0) === 0) return false
    const w = floorToWorld(spot)
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.z - a.z) * dz) / length2)) : 0
    return Math.hypot(a.x + dx * t - w.x, a.z + dz * t - w.z) <= radius
  })
}

export function setupBaskets(floorPivot: Entity): void {
  for (const spot of ARENA_BASKETS) {
    const e = engine.addEntity()
    Transform.create(e, {
      parent: floorPivot,
      position: Vector3.create(spot.x, ARENA_FLOOR_Y, spot.z),
      rotation: Quaternion.fromEulerDegrees(0, spot.yawDeg, 0)
    })
    GltfContainer.create(e, { src: MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS })
    Animator.create(e, {
      states: CLIPS.map((clip) => ({ clip, playing: clip === 'Unlit', loop: clip !== 'Ignite', shouldReset: clip === 'Ignite', weight: 1, speed: 1 }))
    })
    baskets.push(e)
  }

  const shown: Clip[] = baskets.map(() => 'Unlit')
  let lastReport = 0

  engine.addSystem(() => {
    const litAt = litTimes()
    if (!litAt) return
    const now = serverNow()

    for (let i = 0; i < baskets.length; i++) {
      const lit = Number(litAt[i] ?? 0)
      // Players arriving after the flare go straight to Burn.
      const clip: Clip = lit === 0 ? 'Unlit' : now - lit < IGNITE_MS ? 'Ignite' : 'Burn'
      if (clip === shown[i]) continue
      shown[i] = clip
      console.log(`[CLIENT] basket ${i}: ${clip}`)
      for (const state of Animator.getMutable(baskets[i]).states) state.playing = state.clip === clip
    }

    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!p || !isOnArenaLevel(p.y, TOUCH_HEIGHT) || Date.now() - lastReport < REPORT_MS) return
    const health = healthView()
    if (!health || health.knockedOutMs > 0 || health.invulnerable) return
    for (let i = 0; i < ARENA_BASKETS.length; i++) {
      if (Number(litAt[i] ?? 0) === 0) continue
      const w = floorToWorld(ARENA_BASKETS[i])
      if (Math.hypot(p.x - w.x, p.z - w.z) > TOUCH_RADIUS) continue
      lastReport = Date.now()
      reportDamage('burningBin')
      break
    }
  })
}
