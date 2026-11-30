// How high the game stands above the street: the arena's zero level, in world
// metres. Shared by clients and the server. Heights of things parented to the
// floor pivot, the printer or the station are local and don't include it.

/** Five 4 m storeys up. The printer and the spawn point are placed in the editor at this height too. */
export const ARENA_Y = 20

/** The arena level reaches this far above ARENA_Y (the lounge is 12 m up) and below it. */
const LEVEL_ABOVE = 6
const LEVEL_BELOW = 2

/** True from the arena floor up to `above` metres over it. The street and the lounge are never on the arena level. */
export function isOnArenaLevel(y: number, above = LEVEL_ABOVE): boolean {
  return y > ARENA_Y - LEVEL_BELOW && y < ARENA_Y + above
}
