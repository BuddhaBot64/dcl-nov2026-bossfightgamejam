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
/** Loading bar, as fractions of the card: size, gap below it, and the text's share above it. */
const BAR_WIDTH = 0.88
const BAR_HEIGHT = 0.17
const BAR_BOTTOM_GAP = 0.1
const BAR_BORDER = 0.02
const TEXT_SHARE_WITH_BAR = 0.7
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

export type PrinterScreen = {
  /** withBar: also shows the loading bar, under the text. */
  show(text: string, color: Color4, withBar?: boolean): void
  /** Loading bar fill, 0 to 1. */
  setBar(progress: number): void
  hide(): void
}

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

  // Loading bar: a dark track with a light fill growing from the viewer's left
  // (+X: the screen faces +Z). The holder is scaled to zero while unused.
  const barW = cardW * BAR_WIDTH
  const barH = cardH * BAR_HEIGHT
  const border = height * BAR_BORDER
  const bar = engine.addEntity()
  Transform.create(bar, {
    parent: mount,
    position: Vector3.create(0, y - cardH / 2 + cardH * BAR_BOTTOM_GAP + barH / 2, cardD),
    scale: Vector3.Zero()
  })
  const track = engine.addEntity()
  Transform.create(track, { parent: bar, scale: Vector3.create(barW, barH, height * 0.01) })
  MeshRenderer.setBox(track)
  Material.setPbrMaterial(track, { albedoColor: Color4.create(0.02, 0.05, 0.08, 1), roughness: 1, metallic: 0 })
  const fillW = barW - border * 2
  const fill = engine.addEntity()
  Transform.create(fill, { parent: bar, scale: Vector3.Zero() })
  MeshRenderer.setBox(fill)
  Material.setPbrMaterial(fill, { albedoColor: Color4.White(), emissiveColor: Color4.White(), emissiveIntensity: 1, roughness: 1, metallic: 0 })

  return {
    setBar(progress) {
      const w = fillW * Math.max(0, Math.min(1, progress))
      const t = Transform.getMutable(fill)
      t.position = Vector3.create((fillW - w) / 2, 0, height * 0.01)
      t.scale = w > 0 ? Vector3.create(w, barH - border * 2, height * 0.01) : Vector3.Zero()
    },
    show(text, color, withBar = false) {
      const textH = cardH * (withBar ? TEXT_SHARE_WITH_BAR : 1)
      Transform.getMutable(label).position.y = y + (cardH - textH) / 2
      Transform.getMutable(bar).scale = withBar ? Vector3.One() : Vector3.Zero()
      Material.setPbrMaterial(card, { albedoColor: color, emissiveColor: color, emissiveIntensity: 1.5 })
      const t = TextShape.getMutable(label)
      t.text = text
      t.fontSize = fitFontSize(text, cardW * TEXT_FILL, textH * TEXT_FILL)
      Transform.getMutable(mount).scale = Vector3.One()
    },
    hide() {
      TextShape.getMutable(label).text = ''
      Transform.getMutable(mount).scale = Vector3.Zero()
    }
  }
}
