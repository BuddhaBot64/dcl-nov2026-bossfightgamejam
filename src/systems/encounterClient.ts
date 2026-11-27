import {
  ColliderLayer,
  Entity,
  engine,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  pointerEventsSystem,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  BUNDLE_POSITIONS,
  PLACEHOLDER_PANEL,
  PRINTER_ENTITY_NAME,
  PRINTER_HEAD_ENTITY_NAME,
  START_BUTTON
} from '../config/encounterConfig'
import { encounterRoom, EncounterState, PaperBundle } from '../shared/encounterSchemas'

// Client side of the encounter. Everything here only sends intent; the server
// decides. Placeholders: the start button (until the lobby starts encounters in
// Phase 4) and one static activation panel (until Phase 3's three panels).

export function currentEncounter() {
  for (const [, state] of engine.getEntitiesWith(EncounterState)) return state
  return undefined
}

function box(position: Vector3, scale: Vector3): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, scale })
  MeshRenderer.setBox(e)
  return e
}

function setGlow(e: Entity, color: Color4, intensity: number): void {
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: intensity })
}

/** Calls `inside(true/false)` as the local player enters/leaves a 2 m box. */
function playerZone(x: number, z: number, inside: (on: boolean) => void): void {
  const trigger = engine.addEntity()
  Transform.create(trigger, { position: Vector3.create(x, 1, z), scale: Vector3.create(2, 2, 2) })
  TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(true))
  triggerAreaEventsSystem.onTriggerExit(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(false))
}

export function setupEncounterClient(): void {
  // Placeholder start button.
  const start = box(Vector3.create(START_BUTTON.x, 0.6, START_BUTTON.z), Vector3.create(1.2, 1.2, 1.2))
  MeshCollider.setBox(start)
  setGlow(start, Color4.create(0.2, 0.9, 0.4, 1), 0.8)
  let nonce = 0
  pointerEventsSystem.onPointerDown(
    { entity: start, opts: { button: InputAction.IA_POINTER, hoverText: 'Start encounter (placeholder)', maxDistance: 12 } },
    () => {
      if (isStateSyncronized() && currentEncounter()?.phase === 'ready') encounterRoom.send('requestStart', { nonce: ++nonce })
    }
  )

  // Paper bundles: shown while available; standing on one keeps asking the
  // server (whose copy of our position lags) until it is ours or gone.
  const bundleBoxes = BUNDLE_POSITIONS.map((p) => {
    const b = box(Vector3.create(p.x, 0.45, p.z), Vector3.create(0.7, 0.35, 0.5))
    setGlow(b, Color4.create(0.95, 0.95, 0.9, 1), 0.3)
    return b
  })
  const onBundle = new Set<number>()
  BUNDLE_POSITIONS.forEach((p, i) => playerZone(p.x, p.z, (on) => (on ? onBundle.add(i) : onBundle.delete(i))))

  // Placeholder activation panel.
  const panel = box(Vector3.create(PLACEHOLDER_PANEL.x, 0.25, PLACEHOLDER_PANEL.z), Vector3.create(2, 0.1, 2))
  let onPanel = false
  playerZone(PLACEHOLDER_PANEL.x, PLACEHOLDER_PANEL.z, (on) => (onPanel = on))

  encounterRoom.onMessage('encounterEvent', (data) => console.log(`[CLIENT] encounter ${data.kind}: ${data.detail}`))

  let lastRequest = 0
  let lastPanelLook = ''
  let lastStartLook = ''
  let head: Entity | null = null
  let printer: Entity | null = null

  engine.addSystem(() => {
    const e = currentEncounter()
    const now = Date.now()
    const synced = isStateSyncronized()

    // Bundles: hide taken ones; request ones we stand on (every 0.6 s).
    const bundles = new Map<number, boolean>()
    for (const [, b] of engine.getEntitiesWith(PaperBundle)) bundles.set(b.bundleId, b.available)
    bundleBoxes.forEach((b, i) => {
      const show = bundles.get(i) === true
      const t = Transform.getMutable(b)
      const want = show ? 0.7 : 0
      if (t.scale.x !== want) t.scale = Vector3.create(want, show ? 0.35 : 0, show ? 0.5 : 0)
    })
    const combat = e?.phase === 'stage' || e?.phase === 'activation'
    const awaitingPanel = e?.phase === 'activation' && e.panelsActivated < e.panelsRequired
    if (synced && now - lastRequest > 600) {
      for (const i of onBundle) {
        if (combat && bundles.get(i)) {
          encounterRoom.send('claimBundle', { bundleId: i })
          lastRequest = now
        }
      }
      if (awaitingPanel && onPanel) {
        encounterRoom.send('activatePanel', { panelId: 0 })
        lastRequest = now
      }
    }

    // Panel lit while it is needed; start button only while ready.
    const panelLook = awaitingPanel ? 'lit' : 'dim'
    if (panelLook !== lastPanelLook) {
      lastPanelLook = panelLook
      setGlow(panel, awaitingPanel ? Color4.create(1, 0.85, 0.1, 1) : Color4.create(0.35, 0.32, 0.2, 1), awaitingPanel ? 1.2 : 0.1)
    }
    const startLook = e?.phase === 'ready' ? 'on' : 'off'
    if (startLook !== lastStartLook) {
      lastStartLook = startLook
      Transform.getMutable(start).scale = startLook === 'on' ? Vector3.create(1.2, 1.2, 1.2) : Vector3.create(0, 0, 0)
    }

    // The printer's head swivels to face the camera (model notes).
    if (!head) head = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
    if (!printer) printer = engine.getEntityOrNullByName(PRINTER_ENTITY_NAME)
    const cam = Transform.getOrNull(engine.CameraEntity)
    const body = printer ? Transform.getOrNull(printer) : null
    if (head && cam && body) {
      const worldYaw = (Math.atan2(cam.position.x - body.position.x, cam.position.z - body.position.z) * 180) / Math.PI
      const bodyYaw = (2 * Math.atan2(body.rotation.y, body.rotation.w) * 180) / Math.PI
      Transform.getMutable(head).rotation = Quaternion.fromEulerDegrees(0, worldYaw - bodyYaw, 0)
    }
  })
}
