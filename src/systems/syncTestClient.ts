import {
  Billboard,
  BillboardMode,
  ColliderLayer,
  Entity,
  engine,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  pointerEventsSystem,
  TextShape,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Vector3 } from '@dcl/sdk/math'
import {
  EncounterSync,
  PANEL_POSITION,
  PanelSync,
  PICKUP_POSITIONS,
  PickupSync,
  PRINTER_POSITION,
  room
} from '../shared/syncTestSchemas'

const short = (address: string) => (address ? address.slice(0, 6) : '-')

function block(position: Vector3, scale: Vector3, color: Color4): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position, scale })
  MeshRenderer.setBox(entity)
  Material.setPbrMaterial(entity, { albedoColor: color, emissiveColor: color, emissiveIntensity: 0.4 })
  return entity
}

export function setupSyncTestClient(): void {
  // Clickable printer target sitting on top of the cyan printer proxy.
  const printer = block(Vector3.create(PRINTER_POSITION.x, 2.2, PRINTER_POSITION.z), Vector3.create(1.2, 0.8, 1.2), Color4.create(0.9, 0.15, 0.1, 1))
  MeshCollider.setBox(printer)
  let nonce = 0
  pointerEventsSystem.onPointerDown(
    { entity: printer, opts: { button: InputAction.IA_POINTER, hoverText: 'Sync test: start / hit printer', maxDistance: 60 } },
    () => {
      if (!isStateSyncronized()) return console.log('[CLIENT] not synced yet; click ignored.')
      const encounter = [...engine.getEntitiesWith(EncounterSync)][0]?.[1]
      if (!encounter || encounter.phase === 'idle') room.send('startEncounter', { nonce: ++nonce })
      else room.send('hitPrinter', { nonce: ++nonce })
    }
  )

  const label = engine.addEntity()
  Transform.create(label, { position: Vector3.create(PRINTER_POSITION.x, 3.6, PRINTER_POSITION.z) })
  TextShape.create(label, { text: '', fontSize: 2.5, textColor: Color4.create(1, 1, 1, 1) })
  Billboard.create(label, { billboardMode: BillboardMode.BM_Y })

  // Pickups and the panel: while the player stands on one, keep asking the
  // server (it may still hold a slightly old position for us) until it says
  // yes or the item is gone.
  const standingOn = new Map<string, { at: number; tries: number }>()
  const RETRY_MS = 600
  const MAX_TRIES = 8
  const pickupMarkers = PICKUP_POSITIONS.map((p, i) => {
    const marker = block(Vector3.create(p.x, 0.6, p.z), Vector3.create(0.8, 0.8, 0.8), Color4.create(0.15, 0.95, 0.35, 1))
    const trigger = engine.addEntity()
    Transform.create(trigger, { position: Vector3.create(p.x, 1, p.z), scale: Vector3.create(2, 2, 2) })
    TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
    triggerAreaEventsSystem.onTriggerEnter(trigger, (event) => {
      if (event.trigger?.entity === engine.PlayerEntity) standingOn.set(`pickup${i}`, { at: 0, tries: 0 })
    })
    triggerAreaEventsSystem.onTriggerExit(trigger, (event) => {
      if (event.trigger?.entity === engine.PlayerEntity) standingOn.delete(`pickup${i}`)
    })
    return marker
  })

  const panelMarker = block(Vector3.create(PANEL_POSITION.x, 0.25, PANEL_POSITION.z), Vector3.create(2, 0.1, 2), Color4.create(0.95, 0.8, 0.1, 1))
  const panelTrigger = engine.addEntity()
  Transform.create(panelTrigger, { position: Vector3.create(PANEL_POSITION.x, 1, PANEL_POSITION.z), scale: Vector3.create(2, 2, 2) })
  TriggerArea.setBox(panelTrigger, ColliderLayer.CL_MAIN_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(panelTrigger, (event) => {
    if (event.trigger?.entity === engine.PlayerEntity) standingOn.set('panel', { at: 0, tries: 0 })
  })
  triggerAreaEventsSystem.onTriggerExit(panelTrigger, (event) => {
    if (event.trigger?.entity === engine.PlayerEntity) standingOn.delete('panel')
  })

  room.onMessage('syncEvent', (data) => {
    console.log(`[CLIENT] event ${data.kind}: ${data.detail} (arrived ${Date.now() - Number(data.serverTime)} ms after server sent it)`)
  })

  // Mirror the server's state on screen and in the log.
  let lastSummary = ''
  let lastAttackSeq = 0
  let lastLabel = ''
  engine.addSystem(() => {
    const now = Date.now()
    const encounter = [...engine.getEntitiesWith(EncounterSync)][0]?.[1]
    const pickups = [...engine.getEntitiesWith(PickupSync)].map(([, p]) => p).sort((a, b) => a.pickupId - b.pickupId)
    const panel = [...engine.getEntitiesWith(PanelSync)][0]?.[1]

    for (const p of pickups) {
      const marker = pickupMarkers[p.pickupId]
      if (!marker) continue
      const s = p.available ? 0.8 : 0.001
      const t = Transform.getMutable(marker)
      if (t.scale.x !== s) t.scale = Vector3.create(s, s, s)
    }
    if (panel) {
      const color = panel.active ? Color4.create(0.1, 0.9, 1, 1) : Color4.create(0.95, 0.8, 0.1, 1)
      Material.setPbrMaterial(panelMarker, { albedoColor: color, emissiveColor: color, emissiveIntensity: 0.6 })
    }

    if (isStateSyncronized()) {
      for (const [key, attempt] of standingOn) {
        const stillWanted = key === 'panel'
          ? panel !== undefined && !panel.active
          : pickups.some((p) => `pickup${p.pickupId}` === key && p.available)
        if (!stillWanted || attempt.tries >= MAX_TRIES) {
          standingOn.delete(key)
          continue
        }
        if (now - attempt.at < RETRY_MS) continue
        attempt.at = now
        attempt.tries += 1
        if (key === 'panel') room.send('activatePanel', { nonce: ++nonce })
        else room.send('claimPickup', { pickupId: Number(key.slice(6)) })
        console.log(`[CLIENT] requested ${key} (try ${attempt.tries})`)
      }
    }

    if (!encounter) return
    const remaining = encounter.phase === 'active' ? Math.max(0, Math.ceil((Number(encounter.endsAt) - now) / 1000)) : 0
    const text = `${encounter.phase.toUpperCase()}  jam ${encounter.jam}%  ${remaining}s${encounter.result ? '  ' + encounter.result : ''}`
    if (text !== lastLabel) {
      TextShape.getMutable(label).text = text
      lastLabel = text
    }

    if (encounter.attackSeq !== lastAttackSeq && encounter.attackSeq > 0) {
      lastAttackSeq = encounter.attackSeq
      console.log(`[CLIENT] telegraph #${encounter.attackSeq} ${encounter.attack}: seen ${Number(encounter.attackAt) - now} ms before it fires`)
    }

    const summary =
      `phase=${encounter.phase} jam=${encounter.jam} endsAt=${encounter.endsAt} result=${encounter.result || '-'} ` +
      `pickups=[${pickups.map((p) => (p.available ? 'free' : short(p.claimedBy))).join(',')}] ` +
      `panel=${panel ? (panel.active ? short(panel.activatedBy) : 'off') : '?'}`
    if (summary !== lastSummary) {
      lastSummary = summary
      console.log(`[CLIENT] state: ${summary}`)
    }
  })
}
