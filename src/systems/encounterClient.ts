import {
  ColliderLayer,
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
import { Color4, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, PLACEHOLDER_PANEL } from '../config/encounterConfig'
import { encounterRoom, EncounterState } from '../shared/encounterSchemas'

// Client side of the encounter for slice 2A:
// - a clickable printer target: starts the encounter when ready, and stands in
//   for paper-ball hits until slice 2B adds real throwing
// - the placeholder activation panel (Phase 3 adds the real three)
// Everything here only sends intent; the server decides.

export function currentEncounter() {
  for (const [, state] of engine.getEntitiesWith(EncounterState)) return state
  return undefined
}

export function setupEncounterClient(): void {
  const printer = engine.addEntity()
  Transform.create(printer, {
    position: Vector3.create(ARENA_CENTER.x, 2.2, ARENA_CENTER.z),
    scale: Vector3.create(1.2, 0.8, 1.2)
  })
  MeshRenderer.setBox(printer)
  MeshCollider.setBox(printer)
  Material.setPbrMaterial(printer, {
    albedoColor: Color4.create(0.9, 0.15, 0.1, 1),
    emissiveColor: Color4.create(0.6, 0.05, 0.02, 1),
    emissiveIntensity: 0.5
  })
  let nonce = 0
  pointerEventsSystem.onPointerDown(
    { entity: printer, opts: { button: InputAction.IA_POINTER, hoverText: 'Printer: start / hit (placeholder)', maxDistance: 60 } },
    () => {
      if (!isStateSyncronized()) return
      const phase = currentEncounter()?.phase
      if (phase === 'ready') encounterRoom.send('requestStart', { nonce: ++nonce })
      else if (phase === 'stage') encounterRoom.send('reportHit', { nonce: ++nonce })
    }
  )

  // Placeholder activation panel. While the player stands on it during an
  // Activation Phase, keep asking: the server's copy of our position lags.
  const panel = engine.addEntity()
  Transform.create(panel, {
    position: Vector3.create(PLACEHOLDER_PANEL.x, 0.25, PLACEHOLDER_PANEL.z),
    scale: Vector3.create(2, 0.1, 2)
  })
  MeshRenderer.setBox(panel)
  const panelTrigger = engine.addEntity()
  Transform.create(panelTrigger, {
    position: Vector3.create(PLACEHOLDER_PANEL.x, 1, PLACEHOLDER_PANEL.z),
    scale: Vector3.create(2, 2, 2)
  })
  TriggerArea.setBox(panelTrigger, ColliderLayer.CL_MAIN_PLAYER)
  let onPanel = false
  triggerAreaEventsSystem.onTriggerEnter(panelTrigger, (e) => {
    if (e.trigger?.entity === engine.PlayerEntity) onPanel = true
  })
  triggerAreaEventsSystem.onTriggerExit(panelTrigger, (e) => {
    if (e.trigger?.entity === engine.PlayerEntity) onPanel = false
  })

  let lastPanelRequest = 0
  let lastPanelLook = ''
  encounterRoom.onMessage('encounterEvent', (data) => console.log(`[CLIENT] encounter ${data.kind}: ${data.detail}`))

  engine.addSystem(() => {
    const encounter = currentEncounter()
    const awaiting = encounter?.phase === 'activation' && encounter.panelsActivated < encounter.panelsRequired
    const now = Date.now()
    if (awaiting && onPanel && isStateSyncronized() && now - lastPanelRequest > 600) {
      lastPanelRequest = now
      encounterRoom.send('activatePanel', { panelId: 0 })
    }
    // Lit while waiting to be activated, dim otherwise.
    const look = awaiting ? 'lit' : 'dim'
    if (look !== lastPanelLook) {
      lastPanelLook = look
      const color = awaiting ? Color4.create(1, 0.85, 0.1, 1) : Color4.create(0.35, 0.32, 0.2, 1)
      Material.setPbrMaterial(panel, { albedoColor: color, emissiveColor: color, emissiveIntensity: awaiting ? 1.2 : 0.1 })
    }
  })
}
