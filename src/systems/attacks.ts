import {
  ColliderLayer,
  Entity,
  engine,
  Material,
  MeshRenderer,
  Physics,
  Raycast,
  RaycastQueryType,
  RaycastResult,
  TextShape,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, ATTACK_CONFIG, ENCOUNTER_CONFIG, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { floorReversingNow } from '../shared/arenaFloor'
import { sprayFanAngles, stapleLineAngles } from '../shared/attackPatterns'
import { AttackState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { healthView, pinPlayer, reportDamage } from './health'
import { currentEncounter } from './encounterClient'

// Client side of the printer's attacks (GDD §7). The server picks the attack,
// its timing and a seed; this file draws the identical pattern on every client
// and reports hits on the local player (the server validates the damage).

const SCREEN_TEXT: Record<string, string> = {
  paperSpray: 'PAPER FEED\nERROR',
  stapleBurst: 'STAPLE\nOVERLOAD',
  toner: 'TONER LEVELS\nCRITICAL',
  floorReverse: 'FLOOR\nREVERSING',
  victory: 'PAPER JAM\nSYSTEM FAILURE',
  failure: 'DOOMSDAY\nCOMPLETE'
}
const SCREEN_COLOR: Record<string, Color4> = {
  paperSpray: Color4.create(1, 1, 1, 1),
  stapleBurst: Color4.create(1, 0.75, 0.1, 1),
  toner: Color4.create(0.6, 0.2, 1, 1),
  floorReverse: Color4.create(1, 0.45, 0.05, 1),
  victory: Color4.create(1, 0.2, 0.15, 1),
  failure: Color4.create(0.2, 1, 0.4, 1)
}
const PRINTER_FRONT_R = 2.8 // projectiles start just outside the printer body
const TONER_SEGMENTS = 32
const DEBUG_ATTACKS = false // log attack geometry for testing

type SprayProjectile = { entity: Entity; ray: Entity; angle: number; launchAt: number; maxDist: number | null; rayCast: boolean; done: boolean }

type ActiveAttack = {
  seq: number
  kind: string
  stage: number
  seed: number
  telegraphAt: number
  executeAt: number
  endsAt: number
  entities: Entity[]
  spray: SprayProjectile[]
  stapleLines: number[]
  stapleResolved: boolean
  tonerHit: boolean
}

function makeBox(position: Vector3, scale: Vector3, rotation: Quaternion, color: Color4, glow = 0.8): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, scale, rotation })
  MeshRenderer.setBox(e)
  Material.setPbrMaterial(e, { albedoColor: color, emissiveColor: color, emissiveIntensity: glow })
  return e
}

function yawToward(angle: number): Quaternion {
  // A box's local +X points along `angle` (x = cos, z = sin).
  return Quaternion.fromEulerDegrees(0, (-angle * 180) / Math.PI, 0)
}

export function setupAttacks(): void {
  let active: ActiveAttack | null = null
  let screen: Entity | null = null
  let screenText: Entity | null = null
  let lastScreen = ''

  function clear(): void {
    if (!active) return
    for (const e of active.entities) engine.removeEntity(e)
    for (const p of active.spray) {
      engine.removeEntity(p.entity)
      engine.removeEntity(p.ray)
    }
    active = null
  }

  function begin(a: { seq: number; kind: string; stage: number; seed: number; telegraphAt: number; executeAt: number; endsAt: number }): void {
    clear()
    const attack: ActiveAttack = { ...a, entities: [], spray: [], stapleLines: [], stapleResolved: false, tonerHit: false }
    if (a.kind === 'stapleBurst') {
      // Floor markers show where staples will land, during the telegraph (GDD §7.2).
      const s = ATTACK_CONFIG.stapleBurst
      attack.stapleLines = stapleLineAngles(a.seed, a.stage)
      if (DEBUG_ATTACKS) console.log(`[CLIENT] staple lines at ${attack.stapleLines.map((x) => x.toFixed(3)).join(',')} execute in ${a.executeAt - serverNow()} ms`)
      const length = s.maxR - s.minR
      for (const angle of attack.stapleLines) {
        const mid = (s.minR + s.maxR) / 2
        attack.entities.push(makeBox(
          Vector3.create(ARENA_CENTER.x + Math.cos(angle) * mid, 0.22, ARENA_CENTER.z + Math.sin(angle) * mid),
          Vector3.create(length, 0.04, s.halfWidth * 2),
          yawToward(angle),
          Color4.create(1, 0.15, 0.1, 0.8),
          1.2
        ))
      }
    }
    if (a.kind === 'paperSpray') {
      const p = ATTACK_CONFIG.paperSpray
      const fans = sprayFanAngles(a.seed)
      const perFan = ATTACK_CONFIG.testRing ? p.ringPerFan : p.perFan
      fans.forEach((centre, fanIndex) => {
        for (let i = 0; i < perFan; i++) {
          const spread = ATTACK_CONFIG.testRing
            ? (i / perFan) * Math.PI * 2
            : ((p.spreadDeg * Math.PI) / 180) * (i / (perFan - 1) - 0.5)
          const angle = centre + spread
          const start = Vector3.create(ARENA_CENTER.x + Math.cos(angle) * PRINTER_FRONT_R, p.projectileY, ARENA_CENTER.z + Math.sin(angle) * PRINTER_FRONT_R)
          const sheet = makeBox(start, Vector3.create(0, 0, 0), yawToward(angle), Color4.create(1, 1, 1, 1), 0.5)
          // The ray that finds blocking furniture is cast when the sheet
          // launches (furniture on the rotating floor moves meanwhile).
          const ray = engine.addEntity()
          Transform.create(ray, { position: start })
          attack.spray.push({ entity: sheet, ray, angle, launchAt: a.executeAt + fanIndex * p.gapMs, maxDist: null, rayCast: false, done: false })
        }
      })
    }
    if (a.kind === 'toner') {
      for (let i = 0; i < TONER_SEGMENTS; i++) {
        attack.entities.push(makeBox(Vector3.create(ARENA_CENTER.x, -5, ARENA_CENTER.z), Vector3.create(0, 0, 0), Quaternion.Identity(), Color4.create(0.25, 0.05, 0.45, 1), 1.5))
      }
    }
    active = attack
  }

  engine.addSystem(() => {
    // Warning screen on the printer's head (created once the head exists).
    if (!screen) {
      const head = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
      if (head) {
        screen = engine.addEntity()
        Transform.create(screen, { parent: head, position: Vector3.create(0, 0.58, 0.19), scale: Vector3.create(0, 0, 0) })
        MeshRenderer.setBox(screen)
        screenText = engine.addEntity()
        Transform.create(screenText, { parent: screen, position: Vector3.create(0, 0, 0.6), rotation: Quaternion.fromEulerDegrees(0, 180, 0) })
        TextShape.create(screenText, { text: '', fontSize: 2.2, textColor: Color4.create(0.05, 0.02, 0.02, 1) })
      }
    }

    const state = [...engine.getEntitiesWith(AttackState)][0]?.[1]
    const now = serverNow()
    if (state && state.kind !== '' && state.seq !== active?.seq) {
      begin({ seq: state.seq, kind: state.kind, stage: state.stage, seed: state.seed, telegraphAt: Number(state.telegraphAt), executeAt: Number(state.executeAt), endsAt: Number(state.endsAt) })
    }
    if (active && (!state || state.kind === '' || now > active.endsAt + 300)) clear()

    // Screen: warning text during telegraph and attack.
    // The result takes over the screen; otherwise show the current attack's warning.
    // A Stage 3 floor reversal warning outranks the attack warning: it shows
    // warningMs before the reversal and until the floor is back to full speed.
    const encounter = currentEncounter()
    const phase = encounter?.phase
    const reverseAt = Number(encounter?.floorReverseAt ?? 0)
    const reversing = phase === 'stage' &&
      ((reverseAt > 0 && now >= reverseAt - ENCOUNTER_CONFIG.stage3Reversal.warningMs) || floorReversingNow(now))
    const showing = phase === 'victory' || phase === 'failure'
      ? phase
      : reversing ? 'floorReverse'
      : active && now >= active.telegraphAt && now <= active.endsAt ? active.kind : ''
    if (screen && screenText && showing !== lastScreen) {
      lastScreen = showing
      Transform.getMutable(screen).scale = showing ? Vector3.create(1.5, 0.75, 0.02) : Vector3.create(0, 0, 0)
      if (showing) Material.setPbrMaterial(screen, { albedoColor: SCREEN_COLOR[showing], emissiveColor: SCREEN_COLOR[showing], emissiveIntensity: 1.5 })
      TextShape.getMutable(screenText).text = showing ? SCREEN_TEXT[showing] ?? '' : ''
    }
    if (!active) return

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const px = player ? player.x - ARENA_CENTER.x : 0
    const pz = player ? player.z - ARENA_CENTER.z : 0
    const onFloor = !!player && player.y < 3
    const vulnerable = (() => {
      const h = healthView()
      return !!h && h.knockedOutMs === 0 && !h.invulnerable
    })()

    if (active.kind === 'paperSpray') {
      const p = ATTACK_CONFIG.paperSpray
      for (const sheet of active.spray) {
        if (!sheet.rayCast && now >= sheet.launchAt) {
          // Furniture blocks paper spray completely (GDD §5.2): find the first
          // solid thing along this sheet's path, right as it launches.
          sheet.rayCast = true
          Raycast.create(sheet.ray, {
            direction: { $case: 'globalDirection', globalDirection: Vector3.create(Math.cos(sheet.angle), 0, Math.sin(sheet.angle)) },
            maxDistance: p.range - PRINTER_FRONT_R,
            queryType: RaycastQueryType.RQT_HIT_FIRST,
            collisionMask: ColliderLayer.CL_PHYSICS,
            continuous: false
          })
        }
        if (sheet.rayCast && sheet.maxDist === null) {
          const result = RaycastResult.getOrNull(sheet.ray)
          if (result) {
            const hit = result.hits[0]
            sheet.maxDist = hit ? Math.max(0, hit.length) : p.range - PRINTER_FRONT_R
            if (hit && DEBUG_ATTACKS) console.log(`[CLIENT] sheet at ${((sheet.angle * 180) / Math.PI).toFixed(0)} deg blocked after ${hit.length.toFixed(1)} m by entity ${hit.entityId} (${hit.meshName ?? '?'})`)
          }
        }
        if (sheet.done || now < sheet.launchAt) continue
        const travelled = ((now - sheet.launchAt) / 1000) * p.speed
        const limit = sheet.maxDist ?? p.range - PRINTER_FRONT_R
        const t = Transform.getMutable(sheet.entity)
        if (travelled >= limit) {
          sheet.done = true
          t.scale = Vector3.create(0, 0, 0)
          continue
        }
        const r = PRINTER_FRONT_R + travelled
        t.scale = Vector3.create(0.45, 0.06, 0.32)
        t.position = Vector3.create(ARENA_CENTER.x + Math.cos(sheet.angle) * r, p.projectileY, ARENA_CENTER.z + Math.sin(sheet.angle) * r)
        if (onFloor && vulnerable && Math.hypot(t.position.x - player!.x, t.position.z - player!.z) < p.hitRadius) {
          sheet.done = true
          t.scale = Vector3.create(0, 0, 0)
          reportDamage('paperSpray')
          console.log('[CLIENT] hit by paper spray')
        }
      }
    }

    if (active.kind === 'stapleBurst' && !active.stapleResolved && now >= active.executeAt) {
      // Staples land: ignore cover; a hit pins for 2 s (GDD §7.2).
      active.stapleResolved = true
      const s = ATTACK_CONFIG.stapleBurst
      for (const e of active.entities) Material.setPbrMaterial(e, { albedoColor: Color4.create(0.75, 0.75, 0.8, 1), emissiveColor: Color4.create(0.9, 0.9, 1, 1), emissiveIntensity: 2 })
      if (onFloor && vulnerable) {
        const r = Math.hypot(px, pz)
        const playerAngle = Math.atan2(pz, px)
        const hit = active.stapleLines.some((angle) => {
          const along = r * Math.cos(playerAngle - angle)
          const across = Math.abs(r * Math.sin(playerAngle - angle))
          return along >= s.minR && along <= s.maxR && across <= s.halfWidth
        })
        if (hit) {
          reportDamage('stapleBurst')
          pinPlayer(s.pinMs)
          console.log('[CLIENT] hit by staples: pinned')
        }
      }
    }

    if (active.kind === 'toner' && now >= active.executeAt) {
      // One expanding ring; touching it knocks the player outward (GDD §7.3).
      const tn = ATTACK_CONFIG.toner
      const progress = Math.min(1, (now - active.executeAt) / tn.durationMs)
      const ringR = tn.startR + (tn.endR - tn.startR) * progress
      active.entities.forEach((e, i) => {
        const a = (i / TONER_SEGMENTS) * Math.PI * 2
        const t = Transform.getMutable(e)
        t.position = Vector3.create(ARENA_CENTER.x + Math.cos(a) * ringR, 0.6, ARENA_CENTER.z + Math.sin(a) * ringR)
        t.rotation = yawToward(a + Math.PI / 2)
        t.scale = Vector3.create((Math.PI * 2 * ringR) / TONER_SEGMENTS + 0.1, 1.1, 0.35)
      })
      if (!active.tonerHit && onFloor && vulnerable && Math.abs(Math.hypot(px, pz) - ringR) < tn.thickness) {
        active.tonerHit = true
        Physics.applyKnockbackToPlayer(Vector3.create(ARENA_CENTER.x, 0, ARENA_CENTER.z), tn.knockback)
        reportDamage('toner')
        console.log('[CLIENT] hit by toner wave: knocked back')
      }
    }
  })
}
