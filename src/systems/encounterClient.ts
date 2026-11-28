import { Entity, engine, Material, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { PRINTER_ENTITY_NAME, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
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

const PANEL_IDLE = Color4.create(0.2, 0.45, 0.28, 0.35)
const PANEL_NEEDED = Color4.create(1, 0.85, 0.1, 0.9)
const PANEL_DONE = Color4.create(0.3, 1, 0.5, 0.9)
/** Needed panels blink in turn so players can find them (GDD §10.2). */
const PANEL_BLINK_MS = 450

export function setupEncounterClient(): void {
  // Paper bundles: shown while available; standing on one keeps asking the
  // server (whose copy of our position lags) until it is ours or gone.
  encounterRoom.onMessage('encounterEvent', (data) => console.log(`[CLIENT] encounter ${data.kind}: ${data.detail}`))

  let lastRequest = 0
  const panelLooks: string[] = []
  let head: Entity | null = null
  let printer: Entity | null = null
  let lastVictoryAt = 0
  let wasVictory = false

  engine.addSystem(() => {
    const e = currentEncounter()
    const now = Date.now()
    if (e?.phase === 'victory' && !wasVictory) lastVictoryAt = now
    wasVictory = e?.phase === 'victory'
    const synced = isStateSyncronized()

    // Bundles: hide taken ones; request ones we stand on (every 0.6 s).
    const bundles = new Map<number, boolean>()
    for (const [, b] of engine.getEntitiesWith(PaperBundle)) bundles.set(b.bundleId, b.available)
    arenaPieces.dumps.forEach((d, i) => {
      const show = bundles.get(i) === true
      const t = Transform.getMutable(d)
      if ((t.scale.x > 0) !== show) t.scale = show ? Vector3.One() : Vector3.Zero()
    })
    const combat = e?.phase === 'stage' || e?.phase === 'activation'
    const awaitingPanel = e?.phase === 'activation' && e.panelsActivated < e.panelsRequired
    const mask = e?.phase === 'activation' ? e.panelsMask : 0
    if (synced && now - lastRequest > 600) {
      for (const i of arenaPieces.onDumps) {
        if (combat && bundles.get(i)) {
          encounterRoom.send('claimBundle', { bundleId: i })
          lastRequest = now
        }
      }
      if (awaitingPanel) {
        for (const i of arenaPieces.onPanels) {
          if (mask & (1 << i)) continue
          encounterRoom.send('activatePanel', { panelId: i })
          lastRequest = now
        }
      }
    }

    // Panels: dim when idle; while needed, the inactive ones blink in turn and
    // activated ones stay lit (GDD §10.2).
    const waiting = arenaPieces.panelGlows.map((_, i) => i).filter((i) => !(mask & (1 << i)))
    const focus = waiting.length ? waiting[Math.floor(now / PANEL_BLINK_MS) % waiting.length] : -1
    arenaPieces.panelGlows.forEach((g, i) => {
      const look = mask & (1 << i) ? 'done' : awaitingPanel ? (i === focus ? 'focus' : 'needed') : 'idle'
      if (panelLooks[i] === look) return
      panelLooks[i] = look
      if (look === 'done') setGlow(g, PANEL_DONE, 1.4)
      else if (look === 'focus') setGlow(g, PANEL_NEEDED, 2.2)
      else if (look === 'needed') setGlow(g, PANEL_NEEDED, 0.5)
      else setGlow(g, PANEL_IDLE, 0.2)
    })

    // The printer's head swivels to face the camera (model notes).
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
      Transform.getMutable(head).rotation = Quaternion.fromEulerDegrees(shake * 0.6, worldYaw - bodyYaw + shake, shake * 0.4)
    }
  })
}
