import { engine, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { encounterRoom } from '../shared/encounterSchemas'

// Where the server thinks each player is.
// The server's own copy (PlayerIdentityData + Transform) is preferred. On the
// published World (2026-11-28) the server saw nobody in the arena right after
// the deploy teleport, so the battle was abandoned within seconds. As a
// fallback, clients report their own position (reportPosition, ~3/s during a
// battle); a report is used only when the server has no fresh Transform of its
// own for that player. Client reports can be faked — acceptable for this jam
// game (nothing valuable is gated on them).

export type Pos = { x: number; y: number; z: number }
export type PlayerPos = { address: string; position: Pos; source: 'server' | 'client' }

/** A client report older than this is ignored. */
const REPORT_MAX_AGE_MS = 3_000
/** A server Transform that hasn't changed for this long while the client reports a different spot is stale. */
const SERVER_STALE_MS = 2_000

/** Clients report about 3 times a second during a battle; silence this long means the client is gone. */
const CLIENT_QUIET_MS = 5_000

const key = (a: string) => a.toLowerCase()
const reports = new Map<string, { position: Pos; at: number }>()
const serverSeen = new Map<string, { position: Pos; changedAt: number }>()
const warned = new Set<string>()

export function setupPlayerPositions(): void {
  encounterRoom.onMessage('reportPosition', (data, context) => {
    if (!context) return
    const { x, y, z } = data
    if (![x, y, z].every((v) => Number.isFinite(v))) return
    reports.set(key(context.from), { position: { x, y, z }, at: Date.now() })
  })
  // Sample continuously so "server copy hasn't moved for 2 s" is known the
  // moment the encounter asks (e.g. at Stage 1 start, 3 s after the deploy).
  let lastSample = 0
  engine.addSystem(() => {
    const now = Date.now()
    if (now - lastSample < 250) return
    lastSample = now
    playerPositions()
  })
}

function same(a: Pos, b: Pos): boolean {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.z - b.z) < 0.01
}

/** True if this player's client was reporting since `since` but has gone quiet (crashed, reloaded or disconnected). */
export function clientWentQuiet(address: string, since: number): boolean {
  const at = reports.get(key(address))?.at ?? 0
  return at >= since && Date.now() - at > CLIENT_QUIET_MS
}

/** Every connected player with a known position (server copy, else a fresh client report). */
export function playerPositions(): PlayerPos[] {
  const now = Date.now()
  const out: PlayerPos[] = []
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    const k = key(identity.address)
    const t = Transform.getOrNull(entity)?.position
    const report = reports.get(k)
    const fresh = report && now - report.at <= REPORT_MAX_AGE_MS ? report : undefined
    let serverPos: Pos | undefined
    if (t) {
      const p = { x: t.x, y: t.y, z: t.z }
      const seen = serverSeen.get(k)
      if (!seen || !same(seen.position, p)) serverSeen.set(k, { position: p, changedAt: now })
      const stale = fresh && now - (serverSeen.get(k)?.changedAt ?? now) >= SERVER_STALE_MS && !same(p, fresh.position)
      if (!stale) serverPos = p
    }
    if (serverPos) {
      out.push({ address: identity.address, position: serverPos, source: 'server' })
    } else if (fresh) {
      if (!warned.has(k)) {
        warned.add(k)
        console.log(`[SERVER] positions: ${t ? 'stale' : 'no'} server Transform for ${identity.address.slice(0, 6)}; using its client reports`)
      }
      out.push({ address: identity.address, position: fresh.position, source: 'client' })
    }
  }
  return out
}

/** A client's own report newer than this is better for aiming than the server's copy, which can trail it by a second. */
const AIM_REPORT_MS = 1_000

/** Best guess of where each player is, and when (server clock) they were there. */
export function aimPositions(now: number): { address: string; position: Pos; at: number }[] {
  return playerPositions().map(({ address, position }) => {
    const report = reports.get(key(address))
    return report && now - report.at < AIM_REPORT_MS ? { address, position: report.position, at: report.at } : { address, position, at: now }
  })
}

export function playerPosition(address: string): Pos | null {
  return playerPositions().find((p) => key(p.address) === key(address))?.position ?? null
}

/** One line describing what the server sees, for logs: "0xabcd srv(24.0,0.4,30.1); 0x1234 none". */
export function positionRoster(): string {
  const known = new Map(playerPositions().map((p) => [key(p.address), p]))
  const parts: string[] = []
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    const p = known.get(key(identity.address))
    const hasT = !!Transform.getOrNull(entity)
    const f = (v: number) => v.toFixed(1)
    parts.push(
      `${identity.address.slice(0, 6)} ` +
        (p ? `${p.source === 'server' ? 'srv' : 'cli'}(${f(p.position.x)},${f(p.position.y)},${f(p.position.z)})` : 'none') +
        (hasT ? '' : ' noTransform')
    )
  }
  return parts.length ? parts.join('; ') : 'no players listed'
}
