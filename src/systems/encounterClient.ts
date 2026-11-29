import { Entity, engine, MainCamera, Material, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { printerHeadShake } from './printerMood'
import { PRINTER_ENTITY_NAME, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { PRINTER_SCREEN } from '../config/printerScreen'
import { arenaPieces } from './arenaEnvironment'
import { encounterRoom, EncounterState, PaperBundle } from '../shared/encounterSchemas'

// Client side of the encounter. Everything here only sends intent; the server
// decides. Ammo dumps and activation panels are floor-mounted pieces created by
// arenaEnvironment.ts; this module shows/hides and lights them.

export function currentEncounter() {
  for (const [, state] of engine.getEntitiesWith(EncounterState)) return state
  return undefined
}

function setGlow(e: Entity, color: Color4, intensity: number): void {
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: intensity })
}

// Under the bright neutral scene lighting (sceneLighting.ts) an over-bright
// green is tone-mapped toward white, so the lit colour is kept moderate and
// saturated, and idle panels are an opaque dark slate that hides the model's
// mint glass. Checked in Explorer 2026-11-28.
/** The head's change between its upright pose and facing the battle camera. */
const HEAD_TILT_S = 0.7
/** Tilted back, the head rises this much (before the printer's scale) to clear the body. */
const HEAD_TILT_LIFT = 0.3

/** Punched (end of stages 1 and 2): the head spins once, then shakes side to side until it dies away. */
const PUNCH_SPIN_MS = 650
const PUNCH_SHAKE_MS = 1300
const PUNCH_SHAKES = 3.5
const PUNCH_SHAKE_DEG = 34

/** Degrees: spin about the vertical (clockwise from above) and the side-to-side shake, `ms` after the punch. */
function punchMotion(ms: number): { spin: number; shake: number } {
  if (ms < PUNCH_SPIN_MS) {
    const left = 1 - ms / PUNCH_SPIN_MS // fastest at the hit
    return { spin: 360 * (1 - left * left), shake: 0 }
  }
  const t = (ms - PUNCH_SPIN_MS) / PUNCH_SHAKE_MS
  if (t >= 1) return { spin: 0, shake: 0 }
  return { spin: 0, shake: Math.sin(t * PUNCH_SHAKES * Math.PI * 2) * PUNCH_SHAKE_DEG * (1 - t) }
}

/** Idle: dark, so a lit panel stands out. */
const PANEL_IDLE = Color4.create(0.07, 0.09, 0.1, 1)
/** Lit panels pulse neon green so players can find them (owner request, replaces blinking). */
// The base colour pulses too: in sunlight the albedo dominates, so a glow-only pulse barely shows.
const PANEL_NEON_DIM = PANEL_IDLE // "off" end of the pulse looks like an unlit panel
const PANEL_NEON = Color4.create(0.1, 0.9, 0.12, 1)
/** One full pulse, off -> fully lit -> off (owner request 2026-11-28). */
const PANEL_PULSE_MS = 2_500
const PANEL_PULSE_MIN = 0
const PANEL_PULSE_MAX = 0.9
/** Activated: steady softer green, not pulsing. */
const PANEL_DONE = Color4.create(0.15, 0.45, 0.2, 1)

/** This player's address, lower case, once known. */
function myAddress(): string | undefined {
  return PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
}

/** This player's place in the participant list, or -1 if not taking part. */
export function myParticipantIndex(): number {
  const me = myAddress()
  return me ? (currentEncounter()?.participants.indexOf(me) ?? -1) : -1
}

// Set when the first state this client sees is an encounter already under way:
// it (re)loaded mid-encounter, so it only watches until the next opt-in.
let cameBackMidEncounter = false

/**
 * Is the local player taking part in the encounter now under way? False for
 * everyone before the deploy, and for spectators (GDD §13.4), including a
 * participant who reloaded or reconnected (§13.5).
 */
export function isFighting(): boolean {
  const phase = currentEncounter()?.phase
  if (!phase || phase === 'ready' || phase === 'joining') return false
  return !cameBackMidEncounter && myParticipantIndex() >= 0
}

export function setupEncounterClient(): void {
  // Tell the server we are only watching now; repeated until it drops us from the list.
  let seenState = false
  let lastLeave = 0
  engine.addSystem(() => {
    const phase = currentEncounter()?.phase
    if (!phase) return
    const open = phase === 'ready' || phase === 'joining'
    if (!seenState) {
      seenState = true
      cameBackMidEncounter = !open
      if (!open) console.log(`[CLIENT] loaded during '${phase}': spectating`)
    }
    if (open) cameBackMidEncounter = false
    if (!cameBackMidEncounter || myParticipantIndex() < 0 || !isStateSyncronized()) return
    const now = Date.now()
    if (now - lastLeave < 1000) return
    lastLeave = now
    encounterRoom.send('leaveBattle', {})
  })


  // Paper bundles: shown while available; standing on one keeps asking the
  // server (whose copy of our position lags) until it is ours or gone.
  encounterRoom.onMessage('encounterEvent', (data) => console.log(`[CLIENT] encounter ${data.kind}: ${data.detail}`))

  // Fallback position reports for the server (server/playerPositions.ts),
  // only while a battle is starting or running.
  let lastPositionReport = 0
  engine.addSystem(() => {
    const phase = currentEncounter()?.phase
    if (!isFighting()) return
    if (phase !== 'countdown' && phase !== 'stage' && phase !== 'activation') return
    const now = Date.now()
    if (now - lastPositionReport < 300 || !isStateSyncronized()) return
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!p) return
    lastPositionReport = now
    encounterRoom.send('reportPosition', { x: p.x, y: p.y, z: p.z })
  })

  let lastRequest = 0
  const panelLooks: string[] = []
  let head: Entity | null = null
  let printer: Entity | null = null
  let lastVictoryAt = 0
  let wasVictory = false

  let lastPhase = ''
  let punchedAt = 0
  let headTilt = 0 // 0 = upright, 1 = facing the battle camera
  let headBaseY: number | null = null

  engine.addSystem((dt: number) => {
    const e = currentEncounter()
    const now = Date.now()
    if (e?.phase === 'victory' && !wasVictory) lastVictoryAt = now
    wasVictory = e?.phase === 'victory'
    // A stage only leads to activation when the jam clears it (the last one leads to victory).
    if (lastPhase === 'stage' && e?.phase === 'activation') punchedAt = now
    lastPhase = e?.phase ?? ''
    const synced = isStateSyncronized()

    // Bundles: hide taken ones; request ones we stand on (every 0.6 s).
    const bundles = new Map<number, boolean>()
    for (const [, b] of engine.getEntitiesWith(PaperBundle)) bundles.set(b.bundleId, b.available)
    arenaPieces.dumps.forEach((d, i) => {
      const show = bundles.get(i) === true
      const t = Transform.getMutable(d)
      if ((t.scale.x > 0) !== show) t.scale = show ? Vector3.One() : Vector3.Zero()
    })
    const combat = isFighting() && (e?.phase === 'stage' || e?.phase === 'activation')
    // Only lit panels count; they light once the floor has stopped.
    const lit = e?.phase === 'activation' ? e.panelsLitMask : 0
    const done = e?.phase === 'activation' ? e.panelsMask : 0
    if (synced && now - lastRequest > 600) {
      for (const i of arenaPieces.onDumps) {
        if (combat && bundles.get(i)) {
          encounterRoom.send('claimBundle', { bundleId: i })
          lastRequest = now
        }
      }
      // Panels: no claim message; the server sees who stands on the lit panels.
    }

    // Panels: dim when idle; lit ones pulse neon green; activated ones hold a
    // steady glow for the rest of the activation.
    const pulse = 0.5 + 0.5 * Math.sin((now / PANEL_PULSE_MS) * Math.PI * 2)
    arenaPieces.panelGlows.forEach((g, i) => {
      const bit = 1 << i
      const look = done & bit ? 'done' : lit & bit ? 'lit' : 'idle'
      if (look === 'lit') {
        // Rewritten every frame while pulsing (at most six panels).
        panelLooks[i] = look
        setGlow(g, Color4.lerp(PANEL_NEON_DIM, PANEL_NEON, pulse), PANEL_PULSE_MIN + (PANEL_PULSE_MAX - PANEL_PULSE_MIN) * pulse)
        return
      }
      if (panelLooks[i] === look) return
      panelLooks[i] = look
      if (look === 'done') setGlow(g, PANEL_DONE, 0.4)
      else setGlow(g, PANEL_IDLE, 0)
    })

    // The printer's head stands upright and swivels to face the camera (model
    // notes). During a battle it tilts up so its screen squarely faces the
    // overhead camera (owner 2026-11-29). Spectators, who have no virtual
    // camera, keep the upright head.
    if (!head) head = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
    if (!printer) printer = engine.getEntityOrNullByName(PRINTER_ENTITY_NAME)
    const cam = Transform.getOrNull(engine.CameraEntity)
    const body = printer ? Transform.getOrNull(printer) : null
    if (head && cam && body) {
      const worldYaw = (Math.atan2(cam.position.x - body.position.x, cam.position.z - body.position.z) * 180) / Math.PI
      const bodyYaw = (2 * Math.atan2(body.rotation.y, body.rotation.w) * 180) / Math.PI
      // Final malfunction: the head shudders for a moment when the printer jams (GDD §12.2).
      const jammedFor = e?.phase === 'victory' ? now - lastVictoryAt : Infinity
      const shake = jammedFor < 2500 ? Math.sin(jammedFor / 25) * 12 * (1 - jammedFor / 2500) : 0
      const bodyTurn = Quaternion.fromEulerDegrees(0, -bodyYaw, 0)
      let facing = Quaternion.multiply(bodyTurn, Quaternion.fromEulerDegrees(0, worldYaw, 0))

      const virtualCamera = MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity
      const battleCam = virtualCamera !== undefined ? Transform.getOrNull(virtualCamera as Entity) : null
      const inBattle = !!e && e.phase !== 'ready' && e.phase !== 'joining'
      const step = dt / HEAD_TILT_S
      headTilt = inBattle && battleCam ? Math.min(1, headTilt + step) : Math.max(0, headTilt - step)
      const eased = headTilt * headTilt * (3 - 2 * headTilt)
      if (headTilt > 0 && battleCam) {
        // Parallel to the camera's picture, so the text stays level and undistorted;
        // the screen's own lean in the model is taken back out.
        const toCamera = Quaternion.multiply(battleCam.rotation, Quaternion.fromEulerDegrees(0, 180, 0))
        const headWorld = Quaternion.multiply(toCamera, Quaternion.fromEulerDegrees(-PRINTER_SCREEN.tiltDeg, 0, 0))
        facing = Quaternion.slerp(facing, Quaternion.multiply(bodyTurn, headWorld), eased)
      }
      // The spin is about the vertical, so a tilted-back head turns without cutting into the body.
      const punch = punchMotion(now - punchedAt)
      facing = Quaternion.multiply(Quaternion.fromEulerDegrees(0, punch.spin, 0), facing)
      facing = Quaternion.multiply(facing, Quaternion.fromEulerDegrees(shake * 0.6, shake + punch.shake, shake * 0.4))

      const headTransform = Transform.getMutable(head)
      if (headBaseY === null) headBaseY = headTransform.position.y
      headTransform.position.y = headBaseY + HEAD_TILT_LIFT * eased
      headTransform.rotation = Quaternion.multiply(facing, printerHeadShake())
    }
  })
}
