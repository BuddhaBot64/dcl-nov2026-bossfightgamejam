import {
  ColliderLayer,
  Entity,
  engine,
  Material,
  MeshCollider,
  MeshRenderer,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { PRINTER_ENTITY_NAME, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { AMMO_DUMPS, LAYOUT_WALL_HEIGHT, LAYOUT_WALL_THICKNESS, LAYOUT_WALLS, PANELS } from '../config/arenaLayout'
import { getFloorPivot } from './rotationPrototype'
import { encounterRoom, EncounterState, PaperBundle } from '../shared/encounterSchemas'

// Client side of the encounter. Everything here only sends intent; the server
// decides. Layout placeholders (walls, ammo dumps, panels) come from
// config/arenaLayout.ts and ride the rotating floor with the maze.

export function currentEncounter() {
  for (const [, state] of engine.getEntitiesWith(EncounterState)) return state
  return undefined
}

const FLOOR_TOP = 0.18 // top of the floor surface the maze stands on

/** A box riding the floor: `offset` is from the arena centre at floor angle 0. */
function floorBox(offset: { x: number; z: number }, y: number, scale: Vector3, yaw = 0): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    parent: getFloorPivot(),
    position: Vector3.create(offset.x, y, offset.z),
    rotation: Quaternion.fromEulerDegrees(0, (-yaw * 180) / Math.PI, 0),
    scale
  })
  MeshRenderer.setBox(e)
  return e
}

function setGlow(e: Entity, color: Color4, intensity: number): void {
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: intensity })
}

/** Calls `inside(true/false)` as the local player enters/leaves a 2 m box riding the floor. */
function floorZone(offset: { x: number; z: number }, size: number, inside: (on: boolean) => void): void {
  const trigger = engine.addEntity()
  Transform.create(trigger, {
    parent: getFloorPivot(),
    position: Vector3.create(offset.x, 1, offset.z),
    scale: Vector3.create(size, 2, size)
  })
  TriggerArea.setBox(trigger, ColliderLayer.CL_MAIN_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(true))
  triggerAreaEventsSystem.onTriggerExit(trigger, (e) => e.trigger?.entity === engine.PlayerEntity && inside(false))
}

/** Placeholder walls from the owner's layout (red marks): solid, block players and paper spray. */
function buildLayoutWalls(): void {
  for (const w of LAYOUT_WALLS) {
    const dx = w.b.x - w.a.x
    const dz = w.b.z - w.a.z
    const wall = floorBox(
      { x: (w.a.x + w.b.x) / 2, z: (w.a.z + w.b.z) / 2 },
      FLOOR_TOP + LAYOUT_WALL_HEIGHT / 2,
      Vector3.create(Math.hypot(dx, dz) + 0.3, LAYOUT_WALL_HEIGHT, LAYOUT_WALL_THICKNESS),
      Math.atan2(dz, dx)
    )
    Material.setPbrMaterial(wall, { albedoColor: Color4.create(0.55, 0.6, 0.7, 1), roughness: 0.9, metallic: 0 })
    // Physics only: a pointer collider would swallow throw clicks aimed past it.
    MeshCollider.setBox(wall, ColliderLayer.CL_PHYSICS)
  }
}

export function setupEncounterClient(): void {
  buildLayoutWalls()

  // Paper bundles at the ammo dumps: shown while available; standing on one
  // keeps asking the server (whose copy of our position lags) until it is ours
  // or gone.
  const bundleBoxes = AMMO_DUMPS.map((p) => {
    const b = floorBox(p, FLOOR_TOP + 0.2, Vector3.create(0.7, 0.35, 0.5))
    setGlow(b, Color4.create(0.95, 0.95, 0.9, 1), 0.3)
    return b
  })
  const onBundle = new Set<number>()
  AMMO_DUMPS.forEach((p, i) => floorZone(p, 2, (on) => (on ? onBundle.add(i) : onBundle.delete(i))))

  // Activation panels from the layout (green marks).
  const panels = PANELS.map((p) => floorBox(p, FLOOR_TOP + 0.05, Vector3.create(2.2, 0.08, 2.2)))
  const onPanel = new Set<number>()
  PANELS.forEach((p, i) => floorZone(p, 2.2, (on) => (on ? onPanel.add(i) : onPanel.delete(i))))

  encounterRoom.onMessage('encounterEvent', (data) => console.log(`[CLIENT] encounter ${data.kind}: ${data.detail}`))

  let lastRequest = 0
  const panelLooks: string[] = PANELS.map(() => '')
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
      for (const i of onPanel) {
        if (awaitingPanel && !(e!.panelMask & (1 << i))) {
          encounterRoom.send('activatePanel', { panelId: i })
          lastRequest = now
        }
      }
    }

    // Panels (GDD §10.2): during an Activation Phase the not-yet-activated
    // panels blink one after another to guide players; activated ones stay lit.
    const mask = e?.panelMask ?? 0
    const waiting = PANELS.map((_, i) => i).filter((i) => !(mask & (1 << i)))
    const focus = waiting.length > 0 ? waiting[Math.floor(now / 600) % waiting.length] : -1
    panels.forEach((panel, i) => {
      const look = !(e?.phase === 'activation')
        ? 'idle'
        : mask & (1 << i)
          ? 'done'
          : awaitingPanel && i === focus
            ? 'focus'
            : 'waiting'
      if (look === panelLooks[i]) return
      panelLooks[i] = look
      if (look === 'idle') setGlow(panel, Color4.create(0.2, 0.45, 0.25, 1), 0.15)
      if (look === 'waiting') setGlow(panel, Color4.create(0.35, 0.8, 0.3, 1), 0.5)
      if (look === 'focus') setGlow(panel, Color4.create(0.75, 1, 0.2, 1), 2)
      if (look === 'done') setGlow(panel, Color4.create(0.2, 0.9, 1, 1), 1.5)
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
