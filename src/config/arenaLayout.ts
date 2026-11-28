// Arena layout placeholders from the owner's markup (Notes/layout.png,
// 2026-11-28): red = walls, blue = ammo dumps, green = panels.
// All positions are offsets in metres from the arena centre at floor angle 0
// (image up = north = +z, image right = east = +x; 28.84 px per metre). They
// ride the rotating floor with the office maze.

/** Extra wall segments (endpoints a -> b). */
export const LAYOUT_WALLS = [
  { a: { x: 5.48, z: 22.36 }, b: { x: 5.62, z: 20.11 } },
  { a: { x: -6.31, z: 16.89 }, b: { x: -5.34, z: 14.63 } },
  { a: { x: 15.26, z: 2.15 }, b: { x: 17.75, z: 2.36 } },
  { a: { x: -22.75, z: -4.78 }, b: { x: -20.87, z: -4.33 } },
  { a: { x: 11.86, z: -9.99 }, b: { x: 13.77, z: -11.03 } },
  { a: { x: -9.53, z: -15.08 }, b: { x: -8.22, z: -13.11 } }
]
export const LAYOUT_WALL_HEIGHT = 2.6
export const LAYOUT_WALL_THICKNESS = 0.3

/** Ammo dumps: paper-bundle spots (GDD §5.3). */
export const AMMO_DUMPS = [
  { x: -4.51, z: 19.66 }, { x: 7.18, z: 18.97 }, { x: -13.94, z: 14.35 }, { x: -5.44, z: 12.2 },
  { x: 7.04, z: 12.2 }, { x: 16.23, z: 12.03 }, { x: -21.08, z: 6.83 }, { x: -10.78, z: 7.7 },
  { x: 12.24, z: 1.11 }, { x: -12.55, z: -1.28 }, { x: -18.55, z: -5.44 }, { x: 17.86, z: -5.13 },
  { x: -5.79, z: -10.85 }, { x: 7.21, z: -9.78 }, { x: -12.38, z: -13.87 }, { x: 0.8, z: -14.04 },
  { x: 14.29, z: -13.8 }, { x: 8.91, z: -17.23 }, { x: -1.56, z: -21.67 }
]

/** Activation panel spots (GDD §10). */
export const PANELS = [
  { x: -0.17, z: 17.16 }, { x: -13, z: 10.92 }, { x: 12.2, z: 5.27 },
  { x: -21.15, z: 0.69 }, { x: 16.71, z: -9.43 }, { x: -0.24, z: -16.12 }
]
