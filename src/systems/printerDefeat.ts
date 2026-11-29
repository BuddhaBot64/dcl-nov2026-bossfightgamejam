import { Entity, engine, Material, MaterialTransparencyMode, MeshRenderer, TextureFilterMode, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { PRINTER_SCREEN } from '../config/printerScreen'
import { currentEncounter } from './encounterClient'

// The end of Stage 3 (owner 2026-11-29): the printer's screen cracks with the
// final hit, then slowly powers down to black with everything on it (face and
// result card). It stays dead until the encounter resets. Local visuals only;
// the server's resultAt keeps every client in step.

/** From the final hit to the start of the fade, and to a dead screen (the result shows for 8 s). */
const FADE_START_MS = 1200
const FADE_END_MS = 6200
/** Brownouts on the way down: when (ms after the hit), for how long, how dark. */
const FLICKERS = [
  { at: 250, ms: 110, dark: 0.75 },
  { at: 480, ms: 70, dark: 0.6 },
  { at: 2100, ms: 130, dark: 0.85 },
  { at: 3500, ms: 90, dark: 0.9 },
  { at: 3720, ms: 120, dark: 0.95 },
  { at: 5000, ms: 160, dark: 1 }
]
/** Distances out from the screen, in front of the result card and its text (printerScreen.ts). */
const DARK_OUT = 0.05
const CRACK_OUT = 0.058

function darkness(ms: number): number {
  const t = Math.max(0, Math.min(1, (ms - FADE_START_MS) / (FADE_END_MS - FADE_START_MS)))
  const flicker = FLICKERS.find((f) => ms >= f.at && ms < f.at + f.ms)
  return Math.max(t, flicker ? flicker.dark : 0)
}

/** A hidden plane covering the screen, `out` metres in front of it. */
function createCover(head: Entity, out: number): Entity {
  const { center, tiltDeg, width, height } = PRINTER_SCREEN
  const tilt = Quaternion.fromEulerDegrees(tiltDeg, 0, 0)
  const e = engine.addEntity()
  Transform.create(e, {
    parent: head,
    position: Vector3.add(Vector3.create(center.x, center.y, center.z), Vector3.rotate(Vector3.create(0, 0, out), tilt)),
    rotation: Quaternion.multiply(tilt, Quaternion.fromEulerDegrees(0, 180, 0)),
    scale: Vector3.create(width, height, 1)
  })
  MeshRenderer.setPlane(e)
  VisibilityComponent.create(e, { visible: false })
  return e
}

function setDark(e: Entity, alpha: number): void {
  Material.setPbrMaterial(e, {
    albedoColor: Color4.create(0.008, 0.01, 0.014, alpha),
    transparencyMode: alpha >= 1 ? MaterialTransparencyMode.MTM_OPAQUE : MaterialTransparencyMode.MTM_ALPHA_BLEND,
    roughness: 1,
    metallic: 0,
    specularIntensity: 0,
    castShadows: false
  })
}

export function setupPrinterDefeat(): void {
  let dark: Entity | null = null
  let crack: Entity | null = null
  let shown = false
  let lastAlpha = -1

  engine.addSystem(() => {
    if (dark === null || crack === null) {
      const head = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
      if (!head) return
      dark = createCover(head, DARK_OUT)
      setDark(dark, 0)
      crack = createCover(head, CRACK_OUT)
      const texture = Material.Texture.Common({ src: 'assets/images/printer-screen-crack.png', filterMode: TextureFilterMode.TFM_BILINEAR })
      Material.setPbrMaterial(crack, {
        texture,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
        alphaTest: 0.5,
        emissiveTexture: texture,
        emissiveColor: Color3.White(),
        emissiveIntensity: 0.25,
        roughness: 1,
        metallic: 0,
        castShadows: false
      })
    }
    const e = currentEncounter()
    const defeated = e?.phase === 'victory'
    if (defeated !== shown) {
      shown = defeated
      VisibilityComponent.getMutable(dark).visible = defeated
      VisibilityComponent.getMutable(crack).visible = defeated
    }
    if (!e || !defeated) return
    const alpha = darkness(Date.now() - Number(e.resultAt))
    if (alpha === lastAlpha) return
    lastAlpha = alpha
    setDark(dark, alpha)
  })
}
