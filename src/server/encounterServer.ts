import { engine, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { ENCOUNTER_CONFIG, PANEL_CLAIM_RADIUS } from '../config/encounterConfig'
import { PANELS } from '../config/arenaLayout'
import { floorToWorld } from '../shared/floor'
import { ENCOUNTER_SYNC_ID, encounterRoom, EncounterPhase, EncounterState } from '../shared/encounterSchemas'

// Server-authoritative encounter state machine:
//   ready -> countdown -> stage(1) -> activation -> stage(2) -> activation -> stage(3) -> victory
//   any stage/activation -> failure when the Doomsday Countdown expires
//   victory/failure -> ready after resultShowMs (full reset)
// Every transition checks the current phase first, so duplicate or late
// messages cannot start a stage twice.

const short = (a: string) => a.slice(0, 6)
const PANELS_AVAILABLE = PANELS.length

function safe<T extends unknown[]>(name: string, fn: (...args: T) => void): (...args: T) => void {
  return (...args: T) => {
    try {
      fn(...args)
    } catch (error) {
      console.log(`[SERVER] encounter error in ${name}: ${(error as Error)?.stack ?? error}`)
    }
  }
}

function playersPresent(): string[] {
  return [...engine.getEntitiesWith(PlayerIdentityData)].map(([, id]) => id.address)
}

function distanceTo(address: string, target: { x: number; z: number }): number | null {
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address.toLowerCase() !== address.toLowerCase()) continue
    const t = Transform.getOrNull(entity)
    return t ? Math.hypot(t.position.x - target.x, t.position.z - target.z) : null
  }
  return null
}

export type EncounterServerOptions = {
  /** True if this player has an unused, recent, approved throw with this id (and uses it up). */
  consumeThrowForHit: (address: string, throwId: number) => boolean
}

export function setupEncounterServer(options: EncounterServerOptions): void {
  EncounterState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)

  const entity = engine.addEntity()
  EncounterState.create(entity, initialState())
  syncEntity(entity, [EncounterState.componentId], ENCOUNTER_SYNC_ID)

  const panelActivatedBy = new Set<string>()

  function event(kind: string, detail: string): void {
    console.log(`[SERVER] encounter ${kind}: ${detail}`)
    encounterRoom.send('encounterEvent', { kind, detail })
  }

  function enter(phase: EncounterPhase, detail: string): void {
    EncounterState.getMutable(entity).phase = phase
    event(phase, detail)
  }

  encounterRoom.onMessage('requestStart', safe('requestStart', (_data, context) => {
    if (!context) return
    const s = EncounterState.getMutable(entity)
    if (s.phase !== 'ready') return
    const players = Math.max(1, playersPresent().length)
    s.startingPlayers = players
    // Capped by the panels that exist: one placeholder until Phase 3 adds three.
    s.panelsRequired = Math.min(ENCOUNTER_CONFIG.panelsRequired(players), PANELS_AVAILABLE)
    s.countdownEndsAt = Date.now() + ENCOUNTER_CONFIG.startCountdownMs
    enter('countdown', `requested by ${short(context.from)}; ${players} player(s), ${s.panelsRequired} panel(s) per activation`)
  }))

  encounterRoom.onMessage('reportHit', safe('reportHit', (data, context) => {
    if (!context) return
    const s = EncounterState.getMutable(entity)
    if (s.phase !== 'stage') return // no boss damage outside a stage (GDD §9.1)
    const now = Date.now()
    // Each hit must match one server-approved throw (combat server).
    if (!options.consumeThrowForHit(context.from, data.throwId)) return

    s.jam = Math.min(100, s.jam + ENCOUNTER_CONFIG.jamPerHit)
    if (s.jam >= 100) {
      s.resultAt = now
      enter('victory', `final hit by ${short(context.from)}`)
      return
    }
    const threshold = ENCOUNTER_CONFIG.stageThresholds[s.stage - 1]
    if (threshold !== undefined && s.jam >= threshold) {
      s.panelsActivated = 0
      s.panelMask = 0
      panelActivatedBy.clear()
      enter('activation', `stage ${s.stage} cleared at jam ${s.jam.toFixed(1)}%; activate ${s.panelsRequired} panel(s)`)
    }
  }))

  encounterRoom.onMessage('activatePanel', safe('activatePanel', (data, context) => {
    if (!context) return
    const s = EncounterState.getMutable(entity)
    if (s.phase !== 'activation') return
    // Any of the layout panels counts; each only once per Activation Phase.
    if (!PANELS[data.panelId] || panelActivatedBy.has(`${data.panelId}`)) return
    const distance = distanceTo(context.from, floorToWorld(PANELS[data.panelId])) // panels ride the floor
    if (distance !== null && distance > PANEL_CLAIM_RADIUS) return // client retries while standing on it
    panelActivatedBy.add(`${data.panelId}`)
    s.panelsActivated += 1
    s.panelMask |= 1 << data.panelId
    event('panel', `panel ${data.panelId} activated by ${short(context.from)} (${s.panelsActivated}/${s.panelsRequired})`)
    if (s.panelsActivated >= s.panelsRequired) {
      s.stage += 1
      enter('stage', `stage ${s.stage} begins`)
    }
  }))

  engine.addSystem(safe('encounterSystem', () => {
    const s = EncounterState.get(entity)
    const now = Date.now()
    if (s.phase === 'countdown' && now >= Number(s.countdownEndsAt)) {
      const m = EncounterState.getMutable(entity)
      m.stage = 1
      m.countdownEndsAt = 0
      m.doomsdayEndsAt = now + ENCOUNTER_CONFIG.doomsdayMs
      enter('stage', 'stage 1 begins; Doomsday Countdown running')
    } else if ((s.phase === 'stage' || s.phase === 'activation') && now >= Number(s.doomsdayEndsAt)) {
      // The countdown never pauses, including during activation (GDD §12.1).
      EncounterState.getMutable(entity).resultAt = now
      enter('failure', `countdown expired at jam ${s.jam.toFixed(1)}%`)
    } else if ((s.phase === 'victory' || s.phase === 'failure') && now - Number(s.resultAt) >= ENCOUNTER_CONFIG.resultShowMs) {
      EncounterState.createOrReplace(entity, initialState())
      panelActivatedBy.clear()
      event('ready', 'encounter reset')
    }
  }))

  console.log('[SERVER] encounter ready.')
}

function initialState() {
  return {
    phase: 'ready',
    stage: 1,
    jam: 0,
    countdownEndsAt: 0,
    doomsdayEndsAt: 0,
    panelsRequired: 1,
    panelsActivated: 0,
    panelMask: 0,
    startingPlayers: 0,
    resultAt: 0
  }
}
