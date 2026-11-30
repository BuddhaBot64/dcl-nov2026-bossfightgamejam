import { engine, PlayerIdentityData } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'
import { ENCOUNTER_CONFIG, jamForHit, PANEL_CLAIM_RADIUS } from '../config/encounterConfig'
import { ARENA_PANELS } from '../config/arenaLayout'
import { ARENA_CENTER_X, ARENA_CENTER_Z, distanceToFloorSpot, FloorMotion, floorSettlesAt, reanchorFloor, floorSpeedForStage, FLOOR_ACCELERATION } from '../shared/arenaFloor'
import { isOnArenaLevel } from '../shared/arenaHeight'
import { longestTravelMs } from '../shared/cableTiming'
import { ENCOUNTER_SYNC_ID, encounterRoom, EncounterPhase, EncounterState } from '../shared/encounterSchemas'
import { anyBasketLit } from './basketServer'
import { isParticipant } from './participants'
import { statsFor } from './statsServer'
import { clientWentQuiet, playerPositions, positionRoster } from './playerPositions'

// Server-authoritative encounter state machine:
//   ready -> joining -> countdown -> stage(1) -> activation -> stage(2) -> activation -> stage(3) -> victory
//   joining -> ready if everyone withdraws or disconnects
//   any stage/activation -> failure when the Involuntary Redundancy countdown expires
//   victory/failure -> ready after victoryShowMs/resultShowMs (full reset)
// Activation: the floor slows to a stop, then one random panel per starting
// player lights and stays lit (no moves). Clients show
// charge running from the printer to every lit panel. Once all are held at once the
// electricity runs back to the printer, the activation is locked in, and the next stage starts (and the floor speeds back
// up) when the last electricity arrives. If activationTimeoutMs passes first, the jam reverts to the start of the stage just played and that
// stage runs again.
// Every transition checks the current phase first, so duplicate or late
// messages cannot start a stage twice.

const short = (a: string) => a.slice(0, 6)
const PANELS_AVAILABLE = ARENA_PANELS.length

function safe<T extends unknown[]>(name: string, fn: (...args: T) => void): (...args: T) => void {
  return (...args: T) => {
    try {
      fn(...args)
    } catch (error) {
      console.log(`[SERVER] encounter error in ${name}: ${(error as Error)?.stack ?? error}`)
    }
  }
}

/** Arena floor extent for counting combatants: inside the perimeter wall, on the arena level. */
const ARENA_RADIUS = 23.5

/** When the current participants were deployed (server clock). */
let deployedAt = 0

/**
 * Participants standing in the arena right now. Spectators don't count (owner
 * rule 2026-11-28); neither does a stale peer the server still lists after its
 * client went away.
 */
function playersInArena(): { address: string; position: { x: number; y: number; z: number } }[] {
  return playerPositions().filter(
    ({ address, position: p }) =>
      isParticipant(address) && !clientWentQuiet(address, deployedAt) &&
      isOnArenaLevel(p.y) && Math.hypot(p.x - ARENA_CENTER_X, p.z - ARENA_CENTER_Z) < ARENA_RADIUS
  )
}

export type EncounterServerOptions = {
  /** True if this player has an unused, recent, approved throw with this id (and uses it up). */
  consumeThrowForHit: (address: string, throwId: number) => boolean
}

export function setupEncounterServer(options: EncounterServerOptions): void {
  EncounterState.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)

  const entity = engine.addEntity()
  // The floor starts still; it only turns while a battle stage is running.
  EncounterState.create(entity, { ...initialState(), ...floorFields({ angle0: 0, speed0: 0, target: 0, accel: FLOOR_ACCELERATION, since: Date.now() }) })
  syncEntity(entity, [EncounterState.componentId], ENCOUNTER_SYNC_ID)

  function event(kind: string, detail: string): void {
    console.log(`[SERVER] encounter ${kind}: ${detail}`)
    encounterRoom.send('encounterEvent', { kind, detail })
  }

  function floorMotion(): FloorMotion {
    const s = EncounterState.get(entity)
    return { angle0: s.floorAngle0, speed0: s.floorSpeed0, target: s.floorTarget, accel: s.floorAccel || FLOOR_ACCELERATION, since: Number(s.floorSince) }
  }

  /** The floor heads for `target` from wherever it is now (no jump). */
  function steerFloor(target: number, accel = FLOOR_ACCELERATION): void {
    const current = floorMotion()
    if (current.target === target) return
    Object.assign(EncounterState.getMutable(entity), floorFields(reanchorFloor(current, target, Date.now(), accel)))
  }

  // Stage 3 direction changes (server-local schedule; clients only see the
  // resulting floor ramp). 0 = none scheduled.
  // Synced as floorReverseAt so clients can warn on the printer screen.
  let nextReversalAt = 0
  function setNextReversal(at: number): void {
    nextReversalAt = Math.round(at)
    EncounterState.getMutable(entity).floorReverseAt = nextReversalAt
  }
  function scheduleReversal(after: number): void {
    const { minGapMs, maxGapMs } = ENCOUNTER_CONFIG.stage3Reversal
    setNextReversal(after + minGapMs + Math.random() * (maxGapMs - minGapMs))
  }
  /** Turn the floor round: one fast ramp through a stop to the same speed the other way. */
  function reverseFloor(now: number): void {
    const current = floorMotion()
    steerFloor(-current.target, ENCOUNTER_CONFIG.stage3Reversal.reversalAccel)
    const settles = floorSettlesAt(floorMotion())
    scheduleReversal(settles)
    event('floorReversed', `floor now heading for ${(-current.target).toFixed(2)} rad/s; settles in ${((settles - now) / 1000).toFixed(1)} s`)
  }

  function enter(phase: EncounterPhase, detail: string): void {
    EncounterState.getMutable(entity).phase = phase
    // The floor (and the fire walls, which follow it) turns only during a
    // stage, at that stage's speed (Stage 1 still): it speeds up when Stage 2/3
    // starts or resumes and slows to a stop for activation, results and resets,
    // always with the same ramp. Callers set the stage before enter('stage').
    const stage = EncounterState.get(entity).stage
    steerFloor(phase === 'stage' ? floorSpeedForStage(stage) : 0)
    // Stage 3 reverses at random moments, counted from when it is up to speed.
    if (phase === 'stage' && stage >= 3) scheduleReversal(floorSettlesAt(floorMotion()))
    else setNextReversal(0)
    event(phase, detail)
  }

  /** Back to 'ready' with everything cleared; the floor slows to a stop from where it is. */
  function resetEncounter(kind: string, detail: string): void {
    const floor = reanchorFloor(floorMotion(), 0, Date.now())
    EncounterState.createOrReplace(entity, { ...initialState(), ...floorFields(floor) })
    emptySince = 0
    failedActivations = 0
    lastInArena.clear()
    lastPlayerCount = 0
    nextReversalAt = 0 // initialState() already cleared floorReverseAt
    event(kind, detail)
  }

  // Battle with nobody in the arena (everyone reloaded or left): stop it once
  // the arena has stayed empty for emptyArenaGraceMs (the server's copy of
  // player positions lags, and deploy/respawn teleports take a moment).
  let emptySince = 0
  let lastEmptyCheck = 0

  /** Activations failed in a row in the current stage; makes hits count for more until one succeeds. */
  let failedActivations = 0

  // Players the hits are scaled for: participants seen in the arena within
  // playerLeftGraceMs. Only the locked participant list counts, so it can never
  // exceed the players deployed; someone leaving makes later hits count for more.
  const lastInArena = new Map<string, number>()
  let lastPlayerCount = 0
  function scalingPlayers(now: number): number {
    const here = EncounterState.get(entity).participants.filter((a) => now - (lastInArena.get(a) ?? 0) <= ENCOUNTER_CONFIG.playerLeftGraceMs)
    return Math.max(1, here.length)
  }
  function updatePlayerCount(now: number, inArena: { address: string }[]): void {
    for (const p of inArena) lastInArena.set(p.address.toLowerCase(), now)
    const count = scalingPlayers(now)
    if (count === lastPlayerCount) return
    lastPlayerCount = count
    event('scaling', `hits now scaled for ${count} player(s): ${jamForHit(count, failedActivations, false).toFixed(2)}% each`)
  }

  function clearPanels(): void {
    const s = EncounterState.getMutable(entity)
    s.panelsActivated = 0
    s.panelsMask = 0
    s.panelsLitMask = 0
    s.panelsLitAt = 0
    s.panelsHeldSince = noPanelsHeld()
    s.activationDoneAt = 0
    s.activationEndsAt = 0
  }

  /** Light panelsRequired random panels. They stay the same for the whole activation (owner rule 2026-11-29). */
  function lightPanels(): void {
    const s = EncounterState.getMutable(entity)
    let mask = 0
    for (const i of shuffled(ARENA_PANELS.map((_, i) => i)).slice(0, s.panelsRequired)) mask |= 1 << i
    s.panelsLitMask = mask
  }

  /**
   * Activation is locked in only while every lit panel has a player standing on
   * it at the same moment (owner rule 2026-11-28) — so each player must be on
   * a different panel. Detected from the server's player positions; the floor
   * is stopped while panels are lit. If participants leave, the lit count drops
   * to the players still in the arena. Once locked in, stepping off no longer
   * cancels it: the stage starts when the last electricity reaches the printer.
   */
  let lastOccupancyCheck = 0
  function updatePanelOccupancy(now: number): void {
    if (now - lastOccupancyCheck < 200) return
    lastOccupancyCheck = now
    const m = EncounterState.getMutable(entity)
    const players = playersInArena()
    const needed = Math.max(1, Math.min(m.panelsRequired, players.length))
    if (needed < m.panelsRequired) {
      m.panelsRequired = needed
      // Drop unoccupied lit panels down to the new count.
      for (let i = 0; i < ARENA_PANELS.length && bitCount(m.panelsLitMask) > needed; i++) {
        const bit = 1 << i
        if (m.panelsLitMask & bit && !(m.panelsMask & bit)) m.panelsLitMask &= ~bit
      }
      event('panelsReduced', `${players.length} player(s) left in the arena; ${needed} panel(s) needed`)
    }
    let occupied = 0
    for (const p of players) {
      ARENA_PANELS.forEach((spot, i) => {
        if (m.panelsLitMask & (1 << i) && distanceToFloorSpot(p.position, spot) <= PANEL_CLAIM_RADIUS) occupied |= 1 << i
      })
    }
    if (occupied !== m.panelsMask) {
      m.panelsMask = occupied
      m.panelsHeldSince = ARENA_PANELS.map((_, i) => (occupied & (1 << i) ? Number(m.panelsHeldSince[i]) || now : 0))
      m.panelsActivated = bitCount(occupied)
      event('panelsHeld', `${m.panelsActivated}/${m.panelsRequired} lit panel(s) occupied (mask ${occupied.toString(2)})`)
    }
    if (m.panelsActivated < m.panelsRequired) return
    // The electricity leaves all the panels now (owner 2026-11-29).
    m.activationDoneAt = now + longestTravelMs(occupied)
    event('panelsPowered', `all ${m.panelsRequired} lit panel(s) occupied at once; electricity reaches the printer in ${((Number(m.activationDoneAt) - now) / 1000).toFixed(2)} s`)
  }

  /** The last electricity reached the printer: next stage. */
  function completeActivation(): void {
    const m = EncounterState.getMutable(entity)
    m.stage += 1
    failedActivations = 0
    clearPanels()
    enter('stage', `electricity reached the printer; stage ${m.stage} begins`)
  }

  // Participants the server has listed as connected since they joined; only
  // these can be dropped for disconnecting (the list can lag behind a join).
  const seenConnected = new Set<string>()

  function removeParticipant(address: string, why: string): void {
    const m = EncounterState.getMutable(entity)
    m.participants = m.participants.filter((a) => a !== address)
    seenConnected.delete(address)
    event('withdrew', `${short(address)} ${why}; ${m.participants.length} joined`)
    if (m.participants.length === 0) resetEncounter('ready', 'join countdown cancelled: nobody left')
  }

  // The first player to join opens the join window; the list locks when it ends.
  encounterRoom.onMessage('setParticipation', safe('setParticipation', (data, context) => {
    if (!context) return
    const address = context.from.toLowerCase()
    const { phase, participants } = EncounterState.get(entity)
    const joined = participants.includes(address)
    if (data.join && phase === 'ready') {
      const m = EncounterState.getMutable(entity)
      seenConnected.clear()
      m.participants = [address]
      m.countdownEndsAt = Date.now() + ENCOUNTER_CONFIG.joinCountdownMs
      enter('joining', `opened by ${short(address)}`)
    } else if (phase === 'joining' && data.join && !joined) {
      EncounterState.getMutable(entity).participants = [...participants, address]
      event('joined', `${short(address)}; ${participants.length + 1} joined`)
    } else if (phase === 'joining' && !data.join && joined) {
      removeParticipant(address, 'withdrew')
    }
  }))

  // A participant's client came back mid-encounter (reload or reconnect): it
  // starts in the lounge as a spectator and can't rejoin (GDD §13.5).
  encounterRoom.onMessage('leaveBattle', safe('leaveBattle', (_data, context) => {
    if (!context) return
    const address = context.from.toLowerCase()
    const { phase, participants } = EncounterState.get(entity)
    if (phase === 'ready' || phase === 'joining' || !participants.includes(address)) return
    const left = participants.filter((a) => a !== address)
    EncounterState.getMutable(entity).participants = left
    lastInArena.delete(address)
    event('left', `${short(address)} came back as a spectator; ${left.length} still in`)
    if (left.length === 0 && phase !== 'victory' && phase !== 'failure') resetEncounter('abandoned', 'every participant left; battle stopped')
  }))

  function updateJoining(now: number): void {
    const connected = new Set<string>()
    for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) connected.add(identity.address.toLowerCase())
    for (const address of [...EncounterState.get(entity).participants]) {
      if (connected.has(address)) seenConnected.add(address)
      else if (seenConnected.has(address)) removeParticipant(address, 'disconnected')
    }
    const s = EncounterState.get(entity)
    if (s.phase !== 'joining' || now < Number(s.countdownEndsAt)) return
    // List locked: clients deploy themselves from it. Players are counted for
    // the panels when Stage 1 starts (after the deploy teleport).
    EncounterState.getMutable(entity).countdownEndsAt = now + ENCOUNTER_CONFIG.startCountdownMs
    deployedAt = now
    enter('countdown', `deploying ${s.participants.length}: ${s.participants.map(short).join(', ')}`)
  }

  encounterRoom.onMessage('reportHit', safe('reportHit', (data, context) => {
    if (!context) return
    const s = EncounterState.getMutable(entity)
    if (s.phase !== 'stage') {
      // No boss damage outside a stage (GDD §9.1). A ball that got there after
      // the stage ended is no miss either: it doesn't count as thrown.
      if (options.consumeThrowForHit(context.from, data.throwId)) statsFor(context.from).thrown -= 1
      return
    }
    const now = Date.now()
    // Each hit must match one server-approved throw (combat server).
    if (!options.consumeThrowForHit(context.from, data.throwId)) return

    statsFor(context.from).hits += 1

    // The client flies the ball, so it says whether the ball caught fire; that needs a burning basket to exist.
    const burning = data.burning && anyBasketLit()
    const players = scalingPlayers(now)
    const added = jamForHit(players, failedActivations, burning)
    s.jam = Math.min(100, s.jam + added)
    if (burning) s.burnedAt = now
    console.log(`[SERVER] ${short(context.from)} hit the printer${burning ? ' with a burning ball' : ''}: +${added.toFixed(2)}% (${players} player(s), ${failedActivations} failed activation(s)), jam ${s.jam.toFixed(1)}%`)
    if (s.jam >= 100) {
      s.resultAt = now
      enter('victory', `final hit by ${short(context.from)}`)
      return
    }
    const threshold = ENCOUNTER_CONFIG.stageThresholds[s.stage - 1]
    if (threshold !== undefined && s.jam >= threshold) {
      clearPanels()
      enter('activation', `stage ${s.stage} cleared at jam ${s.jam.toFixed(1)}%; floor stopping, then ${s.panelsRequired} panel(s) light`)
    }
  }))

  engine.addSystem(safe('encounterSystem', () => {
    const s = EncounterState.get(entity)
    const now = Date.now()
    if (s.phase === 'joining') {
      updateJoining(now)
      return
    }
    const inBattle = s.phase === 'stage' || s.phase === 'activation'
    if (!inBattle) emptySince = 0
    else if (now - lastEmptyCheck >= 500) {
      lastEmptyCheck = now
      const inArena = playersInArena()
      updatePlayerCount(now, inArena)
      if (inArena.length > 0) emptySince = 0
      else if (emptySince === 0) emptySince = now
      else if (now - emptySince >= ENCOUNTER_CONFIG.emptyArenaGraceMs) {
        resetEncounter('abandoned', `no players left in the arena at jam ${s.jam.toFixed(1)}%; battle stopped; server sees: ${positionRoster()}`)
        return
      }
    }
    // Lit panels: track who stands on them; locks the activation in when all are held.
    if (s.phase === 'activation' && Number(s.activationDoneAt) === 0 && Number(s.panelsLitAt) > 0 && now < Number(s.activationEndsAt)) {
      updatePanelOccupancy(now)
    }
    if (s.phase === 'stage' && nextReversalAt > 0 && now >= nextReversalAt) reverseFloor(now)
    if (s.phase === 'countdown' && now >= Number(s.countdownEndsAt)) {
      const m = EncounterState.getMutable(entity)
      m.stage = 1
      m.countdownEndsAt = 0
      m.doomsdayEndsAt = now + ENCOUNTER_CONFIG.doomsdayMs
      // Only players in the arena are in the battle: one lit panel per
      // participant (at least one), capped by the panels on the floor.
      const participants = playersInArena()
      m.startingPlayers = Math.max(1, participants.length)
      m.panelsRequired = Math.min(ENCOUNTER_CONFIG.panelsRequired(m.startingPlayers), PANELS_AVAILABLE)
      failedActivations = 0
      // Everyone deployed counts at first, even if the server hasn't seen them arrive yet.
      lastInArena.clear()
      for (const a of m.participants) lastInArena.set(a, now)
      lastPlayerCount = 0 // so the first check logs it
      enter('stage', `stage 1 begins; Involuntary Redundancy countdown running; ${participants.length} in the arena (${participants.map((p) => short(p.address)).join(', ')}), ${m.panelsRequired} panel(s) per activation; server sees: ${positionRoster()}`)
    } else if ((s.phase === 'stage' || s.phase === 'activation') && now >= Number(s.doomsdayEndsAt)) {
      // The countdown never pauses, including during activation (GDD §12.1).
      clearPanels()
      EncounterState.getMutable(entity).resultAt = now
      enter('failure', `countdown expired at jam ${s.jam.toFixed(1)}%`)
    } else if (s.phase === 'activation' && Number(s.activationDoneAt) > 0) {
      // Locked in: no timeout while the electricity travels.
      if (now >= Number(s.activationDoneAt)) completeActivation()
    } else if (s.phase === 'activation' && Number(s.panelsLitAt) === 0) {
      // Panels light once the floor has come to a stop.
      if (now >= floorSettlesAt(floorMotion())) {
        const m = EncounterState.getMutable(entity)
        m.panelsLitAt = now
        m.activationEndsAt = now + ENCOUNTER_CONFIG.activationTimeoutMs
        lightPanels()
        event('panelsLit', `mask ${m.panelsLitMask.toString(2)}; ${ENCOUNTER_CONFIG.activationTimeoutMs / 1000}s to activate`)
      }
    } else if (s.phase === 'activation' && now >= Number(s.activationEndsAt)) {
      // Timed out: the jam goes back to where the stage just played started.
      const m = EncounterState.getMutable(entity)
      const from = m.jam
      m.jam = m.stage >= 2 ? ENCOUNTER_CONFIG.stageThresholds[m.stage - 2] : 0
      m.activationFailedAt = now
      failedActivations += 1
      clearPanels()
      enter('stage', `activation timed out; jam ${from.toFixed(1)}% -> ${m.jam.toFixed(1)}%, stage ${m.stage} again; hits now +${jamForHit(scalingPlayers(now), failedActivations, false).toFixed(2)}%`)
    } else if ((s.phase === 'victory' || s.phase === 'failure') && now - Number(s.resultAt) >= (s.phase === 'victory' ? ENCOUNTER_CONFIG.victoryShowMs : ENCOUNTER_CONFIG.resultShowMs)) {
      resetEncounter('ready', 'encounter reset')
    }
  }))

  console.log('[SERVER] encounter ready.')
}

function noPanelsHeld(): number[] {
  return ARENA_PANELS.map(() => 0)
}

function bitCount(mask: number): number {
  let n = 0
  for (let m = mask; m; m &= m - 1) n++
  return n
}

function shuffled<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const swap = a[i]
    a[i] = a[j]
    a[j] = swap
  }
  return a
}

/** Int64 fields must be whole numbers (a fraction crashes the Multiplayer Server). */
function floorFields(m: FloorMotion) {
  return { floorAngle0: m.angle0, floorSpeed0: m.speed0, floorTarget: m.target, floorAccel: m.accel, floorSince: Math.round(m.since) }
}

function initialState() {
  return {
    phase: 'ready',
    participants: [] as string[],
    floorReverseAt: 0,
    stage: 1,
    jam: 0,
    countdownEndsAt: 0,
    doomsdayEndsAt: 0,
    panelsRequired: 1,
    panelsActivated: 0,
    panelsMask: 0,
    panelsLitMask: 0,
    panelsLitAt: 0,
    panelsHeldSince: noPanelsHeld(),
    activationDoneAt: 0,
    activationEndsAt: 0,
    activationFailedAt: 0,
    startingPlayers: 0,
    burnedAt: 0,
    resultAt: 0
  }
}
