import { engine, Schemas } from '@dcl/sdk/ecs'
import { isServer, syncEntity } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

// Phase 1 Multiplayer Server smoke test: the server pulses a timestamp into a
// synced component; clients log when they observe it change.

const HEARTBEAT_MS = 2000
const HEARTBEAT_SYNC_ID = 100

export const ServerHeartbeat = engine.defineComponent('pjp:serverHeartbeat', {
  at: Schemas.Int64,
  count: Schemas.Int
})

export function setupServerHeartbeat(): void {
  // Only the server may write it.
  ServerHeartbeat.validateBeforeChange((change) => change.senderAddress === AUTH_SERVER_PEER_ID)

  const entity = engine.addEntity()
  ServerHeartbeat.create(entity, { at: Date.now(), count: 0 })
  syncEntity(entity, [ServerHeartbeat.componentId], HEARTBEAT_SYNC_ID)
  console.log('Server: heartbeat started.')

  let lastAt = 0
  engine.addSystem(() => {
    const now = Date.now()
    if (now - lastAt < HEARTBEAT_MS) return
    lastAt = now
    const beat = ServerHeartbeat.getMutable(entity)
    beat.at = now
    beat.count += 1
  })
}

let serverClockOffsetMs = 0
const offsetSamples: number[] = []

/** Best estimate of the server's clock, for countdowns that end at a server time. */
export function serverNow(): number {
  return Date.now() + serverClockOffsetMs
}

export function setupHeartbeatWatcher(): void {
  let lastSeenCount = -1
  let lastChangeObservedAt = 0
  let reportedSilence = false
  let logged = 0
  engine.addSystem(() => {
    const now = Date.now()
    for (const [, beat] of engine.getEntitiesWith(ServerHeartbeat)) {
      if (beat.count === lastSeenCount) continue
      lastSeenCount = beat.count
      lastChangeObservedAt = now
      reportedSilence = false
      // server clock - local clock. Transit delay only ever makes a sample
      // smaller, so the largest recent sample is the best estimate. Keep a
      // short window so a real clock change is picked up.
      offsetSamples.push(Number(beat.at) - now)
      if (offsetSamples.length > 10) offsetSamples.shift()
      serverClockOffsetMs = Math.max(...offsetSamples)
      // Log the first few, then every 15th, so the console stays readable.
      if (logged < 3 || beat.count % 15 === 0) {
        logged++
        console.log(`Client: server heartbeat #${beat.count} received (server clock ${beat.at}, local clock ${now}, diff ${now - Number(beat.at)} ms).`)
      }
    }
    if (lastChangeObservedAt > 0 && !reportedSilence && now - lastChangeObservedAt > 3 * HEARTBEAT_MS) {
      reportedSilence = true
      console.log('Client: no server heartbeat for 6 s - server may be down.')
    }
  })
}

export { isServer }
