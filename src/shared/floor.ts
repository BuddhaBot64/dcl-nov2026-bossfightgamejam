// The rotating arena floor, shared by server and clients. The floor's angle is
// derived from the wall clock, so every client and the server agree on where
// anything riding the floor is at any moment without syncing it.

export const FLOOR_CENTER = { x: 24, z: 24 }
/** rad/s, owner-approved Stage 2 trial speed. */
export const RING_ANGULAR_SPEED = 0.12
const ROTATION_PERIOD_SECONDS = (Math.PI * 2) / RING_ANGULAR_SPEED

/** Current floor angle (radians, anticlockwise seen from above). */
export function currentFloorAngle(): number {
  return ((Date.now() / 1000) % ROTATION_PERIOD_SECONDS) * RING_ANGULAR_SPEED
}

/** A point given as an offset from the arena centre at floor angle 0 (the
 *  layout image's orientation: x = east, z = north), where it is right now. */
export function floorToWorld(offset: { x: number; z: number }, angle = currentFloorAngle()): { x: number; z: number } {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: FLOOR_CENTER.x + offset.x * c - offset.z * s, z: FLOOR_CENTER.z + offset.x * s + offset.z * c }
}
