import { Entity, engine, Material, MeshRenderer, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { PRINTER_SCREEN } from '../config/printerScreen'

// The warning card on the printer's screen. Every size is a fraction of the
// screen, and the mount is a child of the head, so the card and its text follow
// the printer's Transform scale and any new screen size in PRINTER_SCREEN.

/** Card size as a fraction of the screen. It sits at the bottom, leaving the eyes visible. */
const CARD_WIDTH = 0.96
const CARD_HEIGHT = 0.55
const CARD_BOTTOM_GAP = 0.03
/** Depths, as fractions of the screen height. */
const CARD_DEPTH = 0.02
const TEXT_GAP = 0.02
/** Part of the card the text may fill. */
const TEXT_FILL = 0.9
/** Font metrics: widest average capital and line pitch, in em; a TextShape fontSize of 1 is a 0.1 m em. */
const CHAR_EM = 0.66
const LINE_EM = 1.15
const EM_PER_FONT_SIZE = 0.1

/** Largest font size at which the text fits a width x height box. */
function fitFontSize(text: string, width: number, height: number): number {
  const lines = text.split('\n')
  const longest = Math.max(1, ...lines.map((l) => l.length))
  return Math.min(width / (longest * CHAR_EM), height / (lines.length * LINE_EM)) / EM_PER_FONT_SIZE
}

export type PrinterScreen = { show(text: string, color: Color4): void; hide(): void }

export function createPrinterScreen(head: Entity): PrinterScreen {
  const { center, tiltDeg, width, height } = PRINTER_SCREEN
  const cardW = width * CARD_WIDTH
  const cardH = height * CARD_HEIGHT
  const cardD = height * CARD_DEPTH

  // Mount: on the screen's surface, tilted with it. Scaled uniformly only (0 =
  // hidden), so the text, unlike a child of the card, is never stretched.
  const mount = engine.addEntity()
  Transform.create(mount, {
    parent: head,
    position: Vector3.create(center.x, center.y, center.z),
    rotation: Quaternion.fromEulerDegrees(tiltDeg, 0, 0),
    scale: Vector3.Zero()
  })
  const y = height * (CARD_BOTTOM_GAP - 0.5) + cardH / 2
  const card = engine.addEntity()
  Transform.create(card, { parent: mount, position: Vector3.create(0, y, cardD / 2), scale: Vector3.create(cardW, cardH, cardD) })
  MeshRenderer.setBox(card)
  const label = engine.addEntity()
  Transform.create(label, {
    parent: mount,
    position: Vector3.create(0, y, cardD + height * TEXT_GAP),
    rotation: Quaternion.fromEulerDegrees(0, 180, 0) // text reads from its -Z side
  })
  TextShape.create(label, { text: '', textColor: Color4.create(0.05, 0.02, 0.02, 1) })

  return {
    show(text, color) {
      Material.setPbrMaterial(card, { albedoColor: color, emissiveColor: color, emissiveIntensity: 1.5 })
      const t = TextShape.getMutable(label)
      t.text = text
      t.fontSize = fitFontSize(text, cardW * TEXT_FILL, cardH * TEXT_FILL)
      Transform.getMutable(mount).scale = Vector3.One()
    },
    hide() {
      TextShape.getMutable(label).text = ''
      Transform.getMutable(mount).scale = Vector3.Zero()
    }
  }
}
