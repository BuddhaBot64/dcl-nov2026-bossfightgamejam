import { Entity, engine, Material, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, TextureFilterMode, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { PRINTER_ENTITY_NAME, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { PRINTER_SCREEN } from '../config/printerScreen'
import { currentEncounter } from './encounterClient'
import { calmMs, meltdownProgress, VICTORY, victoryMs } from './victoryTimeline'

// How the printer looks in each stage (owner 2026-11-29). Stage 1: as modelled.
// Stage 2: annoyed face, a little shaking. Stage 3: angry face, steam from its
// head, violent shaking. The face stays through activation and the result; the
// shaking and steam only run during a stage, like the attacks, and at their
// worst in the victory meltdown. Local visuals
// only: nothing here is synced.

type Shake = { move: number; tilt: number; head: number; hz: number }
/** Per stage: metres, degrees, extra head degrees, cycles per second. */
const SHAKE: Shake[] = [
  { move: 0, tilt: 0, head: 0, hz: 0 },
  { move: 0.025, tilt: 0.5, head: 1.5, hz: 7 },
  { move: 0.1, tilt: 2.2, head: 7, hz: 11 }
]
/** Steam comes in puffs. */
const PUFF_PERIOD_S = 0.9
const PUFF_ON_S = 0.55

const FACES = [undefined, 'assets/images/printer-face-annoyed.png', 'assets/images/printer-face-angry.png']

/** Victory: the shaking grows from Stage 3's to this many times it, then dies down to a tremble. */
const MELTDOWN_SHAKE = 2.2
const CALM_FADE_MS = 1100
const CALM_TREMBLE = 0.12
/** The head spins faster and faster for this many turns, then runs down over this long (a whole number of turns). */
const MELTDOWN_SPINS = 3
const SPIN_DOWN_MS = 2000
/** The blow throws the printer up (m) for this long, and it comes down broken. */
const HOP_M = 0.9
const HOP_MS = 520
const SLUMP_TILT = Quaternion.fromEulerDegrees(4, 0, -7)
/** The dead head drops with a bounce: nose down, and to one side. */
const DROOP_MS = 900
const DROOP_PITCH = 24
const DROOP_ROLL = 15

let headShake = Quaternion.Identity()

/** Extra head rotation for this frame (applied by the code that turns the head to the camera). */
export function printerHeadShake(): Quaternion {
  return headShake
}

/** Degrees the head has spun: faster and faster in the meltdown, then running down (4 more turns). */
export function meltdownSpin(): number {
  const ms = victoryMs()
  if (ms === undefined || ms < VICTORY.spinAt || ms >= VICTORY.blowAt) return 0
  const spinUpMs = VICTORY.calmAt - VICTORY.spinAt
  if (ms < VICTORY.calmAt) return 360 * MELTDOWN_SPINS * ((ms - VICTORY.spinAt) / spinUpMs) ** 2
  const t = Math.min(1, (ms - VICTORY.calmAt) / SPIN_DOWN_MS)
  return 360 * ((2 * MELTDOWN_SPINS * SPIN_DOWN_MS) / spinUpMs) * (t - (t * t) / 2)
}

/** 0 to 1, with one bounce at the end. */
function bounceOut(t: number): number {
  if (t >= 1) return 1
  if (t < 0.55) return (t / 0.55) ** 2
  const u = (t - 0.55) / 0.45
  return 1 - 1.2 * u * (1 - u)
}

/** A face over the one in the head model: behind the warning card, in front of the screen. */
function createFace(head: Entity, src: string): Entity {
  const { center, tiltDeg, width, height } = PRINTER_SCREEN
  const tilt = Quaternion.fromEulerDegrees(tiltDeg, 0, 0)
  const out = Vector3.rotate(Vector3.create(0, 0, 0.008), tilt)
  const e = engine.addEntity()
  Transform.create(e, {
    parent: head,
    position: Vector3.create(center.x + out.x, center.y + out.y, center.z + out.z),
    rotation: Quaternion.multiply(tilt, Quaternion.fromEulerDegrees(0, 180, 0)),
    scale: Vector3.create(width, height, 1)
  })
  MeshRenderer.setPlane(e)
  const texture = Material.Texture.Common({ src, filterMode: TextureFilterMode.TFM_POINT })
  Material.setPbrMaterial(e, { texture, emissiveTexture: texture, emissiveColor: Color3.White(), emissiveIntensity: 1, roughness: 0.3, metallic: 0 })
  VisibilityComponent.create(e, { visible: false })
  return e
}

/** Steam from one side of the head. */
function createJet(head: Entity, side: 1 | -1): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent: head, position: Vector3.create(side, 0.85, 0), rotation: Quaternion.fromEulerDegrees(-30, side * 90, 0) })
  ParticleSystem.create(e, {
    active: false,
    rate: 110,
    maxParticles: 110,
    lifetime: 1.1,
    texture: { src: 'assets/images/fire-puff.png' },
    initialSize: { start: 0.8, end: 1.3 },
    sizeOverTime: { start: 0.5, end: 2 },
    initialVelocitySpeed: { start: 2.2, end: 3.4 },
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.85, 0.85, 0.85, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Cone({ angle: 14, radius: 0.12 })
  })
  return e
}

export function setupPrinterMood(): void {
  let body: Entity | null = null
  let head: Entity | null = null
  let base: { position: Vector3; rotation: Quaternion } | null = null
  let faces: (Entity | undefined)[] = []
  let jets: Entity[] = []
  let shownStage = 0
  let clock = 0
  let shaking = false
  let settled = false

  engine.addSystem((dt: number) => {
    clock += dt
    if (!body) body = engine.getEntityOrNullByName(PRINTER_ENTITY_NAME)
    if (!head) {
      const found = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
      if (found) {
        head = found
        faces = FACES.map((src) => (src ? createFace(found, src) : undefined))
        jets = [createJet(found, 1), createJet(found, -1)]
      }
    }
    const t = body ? Transform.getOrNull(body) : null
    if (!body || !head || !t) return
    if (!base) base = { position: { ...t.position }, rotation: { ...t.rotation } }

    const e = currentEncounter()
    const stage = e ? Math.max(1, Math.min(3, e.stage)) : 1
    const fighting = e?.phase === 'stage'

    if (stage !== shownStage) {
      shownStage = stage
      faces.forEach((f, i) => {
        if (f !== undefined) VisibilityComponent.getMutable(f).visible = i === stage - 1
      })
    }

    const meltdown = meltdownProgress()
    const puffing = meltdown !== undefined || (fighting && stage === 3 && clock % PUFF_PERIOD_S < PUFF_ON_S)
    for (const j of jets) if (ParticleSystem.get(j).active !== puffing) ParticleSystem.getMutable(j).active = puffing

    // Dead: thrown up by the blow, then down, leaning and hanging its head until the reset.
    const deadFor = (victoryMs() ?? 0) - VICTORY.blowAt
    if (deadFor >= 0) {
      if (settled) return
      settled = deadFor > HOP_MS + DROOP_MS
      shaking = true // so the reset puts it back
      const air = Math.min(1, deadFor / HOP_MS)
      const m = Transform.getMutable(body)
      m.position = Vector3.create(base.position.x, base.position.y + HOP_M * 4 * air * (1 - air), base.position.z)
      m.rotation = Quaternion.multiply(base.rotation, Quaternion.slerp(Quaternion.Identity(), SLUMP_TILT, air))
      const drop = bounceOut(Math.max(0, deadFor - HOP_MS * 0.6) / DROOP_MS)
      headShake = Quaternion.fromEulerDegrees(DROOP_PITCH * drop, 0, DROOP_ROLL * drop)
      return
    }
    settled = false

    const calm = calmMs()
    const dying = meltdown !== undefined || calm !== undefined
    const s = dying ? SHAKE[2] : SHAKE[stage - 1]
    if (!(fighting || dying) || s.hz === 0) {
      if (shaking) {
        shaking = false
        headShake = Quaternion.Identity()
        const m = Transform.getMutable(body)
        m.position = { ...base.position }
        m.rotation = { ...base.rotation }
      }
      return
    }
    // Sines at unrelated speeds, so it rattles instead of swaying.
    shaking = true
    const w = clock * s.hz * Math.PI * 2
    const grow = meltdown !== undefined ? 1 + (MELTDOWN_SHAKE - 1) * meltdown
      : calm !== undefined ? Math.max(CALM_TREMBLE, MELTDOWN_SHAKE * Math.max(0, 1 - calm / CALM_FADE_MS) ** 2)
      : 1
    const shakeHead = s.head * Math.min(1, grow)
    const move = s.move * grow
    const tilt = s.tilt * grow
    const m = Transform.getMutable(body)
    m.position = Vector3.create(
      base.position.x + Math.sin(w) * move,
      base.position.y + Math.abs(Math.sin(w * 0.83)) * move * 0.5,
      base.position.z + Math.sin(w * 1.27 + 1) * move
    )
    m.rotation = Quaternion.multiply(
      base.rotation,
      Quaternion.fromEulerDegrees(Math.sin(w * 1.13 + 2) * tilt, Math.sin(w * 0.71) * tilt, Math.sin(w * 0.91 + 4) * tilt)
    )
    headShake = Quaternion.fromEulerDegrees(Math.sin(w * 1.07) * shakeHead * 0.5, Math.sin(w * 1.31 + 3) * shakeHead, Math.sin(w * 0.87 + 1) * shakeHead * 0.6)
  })
}
