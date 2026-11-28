import { engine, Skybox, Sun, EnvironmentFog, SkyboxTime, ColorGradient } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

/**
 * Neutral white lighting so the green neon panels read clearly.
 * Overrides the sky colours (which also drive ambient light), the sun and the
 * fog with untinted greys/whites, pinned at noon. Desktop explorer only —
 * other clients keep the default sky, so nothing gameplay-critical here.
 */

// Tuning knobs.
const AMBIENT = 0.3 // grey level of sky colours = ambient light (0 black … 1 bright)
const SUN_INTENSITY = 1.0 // multiplier on the noon sun
const FOG_DENSITY = 0.0005 // explorer default; raise for a hazier look

const constant = (c: Color4): ColorGradient => ({ keys: [{ time: 0, color: c }] })
const grey = (v: number) => constant(Color4.create(v, v, v, 1))

export function setupSceneLighting() {
  // Noon: brightest, most neutral sun. Also locks out the player's time-of-day slider.
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: 43200 })

  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: {
      zenith: grey(AMBIENT),
      horizon: grey(AMBIENT),
      nadir: grey(AMBIENT * 0.8),
      rim: grey(AMBIENT)
    },
    clouds: { opacity: 0 },
    stars: { brightness: 0 }
  })

  Sun.createOrReplace(engine.RootEntity, {
    color: constant(Color4.White()),
    intensity: SUN_INTENSITY,
    visible: false, // no sun disc / lens flare
    direction: Vector3.create(-0.3, -1, -0.2) // near-overhead, fixed
  })

  EnvironmentFog.createOrReplace(engine.RootEntity, {
    color: grey(AMBIENT),
    density: FOG_DENSITY
  })
}
