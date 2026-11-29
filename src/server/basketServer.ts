import { engine } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { ARENA_BASKETS } from '../config/basketLayout'
import { currentFloorAngle, FIRE_WALL_RISE_MS, fireWallPhase, fireWallsWanted } from '../shared/arenaFloor'
import { BASKET_SYNC_ID, BasketState, EncounterState } from '../shared/encounterSchemas'

// Waste baskets (GDD §5.4): from Stage 2 a fire wall passing over a basket sets
// it alight. Baskets stay lit until the encounter resets, then are unlit again.

/** A wall this close to a basket's centre is touching it: half the wall (0.45 m thick) plus the basket. */
const TOUCH_M = 0.45

const unlit = () => ARENA_BASKETS.map(() => 0)

export function setupBasketServer(): void {
  BasketState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)
  const entity = engine.addEntity()
  BasketState.create(entity, { litAt: unlit() })
  syncEntity(entity, [BasketState.componentId], BASKET_SYNC_ID)

  const polar = ARENA_BASKETS.map((b) => ({ r: Math.hypot(b.x, b.z), angle: Math.atan2(b.z, b.x) }))
  let wallsUpSince = 0
  /** Last tick's signed angle from each basket to its nearest wall; undefined while the walls are not fully up. */
  let previous: number[] | undefined

  function update(): void {
    const now = Date.now()
    let phase = 'ready'
    for (const [, s] of engine.getEntitiesWith(EncounterState)) phase = s.phase
    const lit = BasketState.get(entity).litAt.map(Number)
    if ((phase === 'ready' || phase === 'joining' || phase === 'countdown') && lit.some((t) => t > 0)) {
      BasketState.getMutable(entity).litAt = unlit()
      console.log('[SERVER] baskets reset: all unlit')
    }

    if (!fireWallsWanted()) {
      wallsUpSince = 0
      previous = undefined
      return
    }
    // The walls rise out of the floor first and only burn once fully up.
    if (wallsUpSince === 0) wallsUpSince = now
    if (now - wallsUpSince < FIRE_WALL_RISE_MS) return

    const floorAngle = currentFloorAngle(now)
    const current = polar.map((b) => fireWallPhase(b.angle, floorAngle))
    const before = previous
    previous = current
    let changed = false
    polar.forEach((b, i) => {
      if (lit[i] > 0) return
      const touching = Math.abs(current[i]) * b.r < TOUCH_M
      // Swept past between two ticks (the sign also flips midway between two walls, hence the limit).
      const swept = !!before && before[i] * current[i] < 0 && Math.abs(before[i]) + Math.abs(current[i]) < 0.5
      if (!touching && !swept) return
      lit[i] = now
      changed = true
      console.log(`[SERVER] basket ${i} ignited (${lit.filter((t) => t > 0).length}/${lit.length})`)
    })
    if (changed) BasketState.getMutable(entity).litAt = lit
  }

  engine.addSystem(() => {
    try {
      update()
    } catch (error) {
      console.log(`[SERVER] basket error: ${(error as Error)?.stack ?? error}`)
    }
  })
  console.log('[SERVER] baskets ready.')
}

/** For the health server: is any basket burning? */
export function anyBasketLit(): boolean {
  for (const [, s] of engine.getEntitiesWith(BasketState)) return s.litAt.some((t) => Number(t) > 0)
  return false
}
