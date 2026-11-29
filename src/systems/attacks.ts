import {
  Entity,
  engine,
  Material,
  Physics,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, ATTACK_CONFIG, ENCOUNTER_CONFIG, PRINTER_HEAD_ENTITY_NAME } from '../config/encounterConfig'
import { floorReversingNow } from '../shared/arenaFloor'
import { spraySheets, stapleLineAngles } from '../shared/attackPatterns'
import { AttackState } from '../shared/encounterSchemas'
import { serverNow } from '../shared/serverHeartbeat'
import { healthView, pinPlayer, reportDamage } from './health'
import { currentEncounter } from './encounterClient'
import { box, paperSheet, yawToward } from './attackShapes'
import { createPrinterScreen, PrinterScreen } from './printerScreen'
import { createTonerRing, isLaunched, placeTonerRing, setupTonerBlast, tonerBlastActive } from './tonerBlast'

// Client side of the printer's attacks (GDD §7). The server picks the attack,
// its timing and a seed; this file draws the identical pattern on every client
// and reports hits on the local player (the server validates the damage).

const SCREEN_TEXT: Record<string, string> = {
  paperSpray: 'PAPER FEED\nERROR',
  stapleBurst: 'STAPLE\nOVERLOAD',
  toner: 'TONER LEVELS\nCRITICAL',
  floorReverse: 'FLOOR\nREVERSING',
  victory: 'PAPER JAM\nSYSTEM FAILURE',
  failure: 'INVOLUNTARY\nREDUNDANCY'
}
const SCREEN_COLOR: Record<string, Color4> = {
  paperSpray: Color4.create(1, 1, 1, 1),
  stapleBurst: Color4.create(1, 0.75, 0.1, 1),
  toner: Color4.create(0.6, 0.2, 1, 1),
  floorReverse: Color4.create(1, 0.45, 0.05, 1),
  victory: Color4.create(1, 0.2, 0.15, 1),
  failure: Color4.create(0.2, 1, 0.4, 1)
}
const PRINTER_FRONT_R = 3.1 // projectiles start just outside the printer body (finisher corner: 3.0 m at scale 1.44)
const DEBUG_ATTACKS = false // log attack geometry for testing

type SprayProjectile = { entity: Entity; angle: number; launchAt: number }

type ActiveAttack = {
  seq: number
  kind: string
  stage: number
  seed: number
  telegraphAt: number
  executeAt: number
  endsAt: number
  entities: Entity[]
  stapleLines: number[]
  stapleResolved: boolean
  tonerHit: boolean
}

export function setupAttacks(): void {
  setupTonerBlast()

  let active: ActiveAttack | null = null
  // Sheets outlive their attack: the last ones are still flying when the next
  // attack's telegraph starts.
  let spray: SprayProjectile[] = []
  let lastBegun = '' // so an attack that is over isn't begun again
  let screen: PrinterScreen | null = null
  let lastScreen = ''

  function clear(): void {
    if (!active) return
    for (const e of active.entities) engine.removeEntity(e)
    active = null
  }

  function clearSpray(): void {
    for (const s of spray) engine.removeEntity(s.entity)
    spray = []
  }

  function begin(a: { seq: number; kind: string; stage: number; seed: number; telegraphAt: number; executeAt: number; endsAt: number }): void {
    clear()
    const attack: ActiveAttack = { ...a, entities: [], stapleLines: [], stapleResolved: false, tonerHit: false }
    if (a.kind === 'stapleBurst') {
      // Floor markers show where staples will land, during the telegraph (GDD §7.2).
      const s = ATTACK_CONFIG.stapleBurst
      attack.stapleLines = stapleLineAngles(a.seed, a.stage)
      if (DEBUG_ATTACKS) console.log(`[CLIENT] staple lines at ${attack.stapleLines.map((x) => x.toFixed(3)).join(',')} execute in ${a.executeAt - serverNow()} ms`)
      const length = s.maxR - s.minR
      for (const angle of attack.stapleLines) {
        const mid = (s.minR + s.maxR) / 2
        attack.entities.push(box(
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
      for (const { angle, delayMs } of spraySheets(a.seed, a.stage)) {
        const start = Vector3.create(ARENA_CENTER.x + Math.cos(angle) * PRINTER_FRONT_R, p.projectileY, ARENA_CENTER.z + Math.sin(angle) * PRINTER_FRONT_R)
        const entity = paperSheet(start, Vector3.create(0, 0, 0), yawToward(angle))
        spray.push({ entity, angle, launchAt: a.executeAt + delayMs })
      }
    }
    if (a.kind === 'toner') {
      attack.entities = createTonerRing()
    }
    active = attack
  }

  engine.addSystem(() => {
    // Warning screen on the printer's head (created once the head exists).
    if (!screen) {
      const head = engine.getEntityOrNullByName(PRINTER_HEAD_ENTITY_NAME)
      if (head) screen = createPrinterScreen(head)
    }

    const state = [...engine.getEntitiesWith(AttackState)][0]?.[1]
    const now = serverNow()
    if (state && state.kind !== '') {
      const id = `${state.seq}:${state.seed}`
      if (id !== lastBegun) {
        lastBegun = id
        begin({ seq: state.seq, kind: state.kind, stage: state.stage, seed: state.seed, telegraphAt: Number(state.telegraphAt), executeAt: Number(state.executeAt), endsAt: Number(state.endsAt) })
      }
    }
    // The server blanks the attack when the stage ends: everything in flight goes.
    if (!state || state.kind === '') clearSpray()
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
      : tonerBlastActive(now) ? 'toner'
      : active && now >= active.telegraphAt && now <= active.endsAt ? active.kind : ''
    if (screen && showing !== lastScreen) {
      lastScreen = showing
      if (showing) screen.show(SCREEN_TEXT[showing] ?? '', SCREEN_COLOR[showing])
      else screen.hide()
    }

    const player = Transform.getOrNull(engine.PlayerEntity)?.position
    const px = player ? player.x - ARENA_CENTER.x : 0
    const pz = player ? player.z - ARENA_CENTER.z : 0
    const onFloor = !!player && player.y < 3
    const vulnerable = (() => {
      const h = healthView()
      return !!h && h.knockedOutMs === 0 && !h.invulnerable
    })()

    if (spray.length > 0) {
      // Sheets pass through everything (owner 2026-11-29); only a player stops one.
      const p = ATTACK_CONFIG.paperSpray
      spray = spray.filter((sheet) => {
        if (now < sheet.launchAt) return true
        const r = PRINTER_FRONT_R + ((now - sheet.launchAt) / 1000) * p.speed
        const x = ARENA_CENTER.x + Math.cos(sheet.angle) * r
        const z = ARENA_CENTER.z + Math.sin(sheet.angle) * r
        const hit = onFloor && vulnerable && Math.hypot(x - player!.x, z - player!.z) < p.hitRadius
        if (hit) {
          reportDamage('paperSpray')
          console.log('[CLIENT] hit by paper spray')
        }
        if (hit || r >= p.range) {
          engine.removeEntity(sheet.entity)
          return false
        }
        const t = Transform.getMutable(sheet.entity)
        t.scale = Vector3.create(0.45, 0.06, 0.32)
        t.position = Vector3.create(x, p.projectileY, z)
        return true
      })
    }

    if (!active) return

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
      placeTonerRing(active.entities, ringR)
      if (!active.tonerHit && !isLaunched() && onFloor && vulnerable && Math.abs(Math.hypot(px, pz) - ringR) < tn.thickness) {
        active.tonerHit = true
        Physics.applyKnockbackToPlayer(Vector3.create(ARENA_CENTER.x, 0, ARENA_CENTER.z), tn.knockback)
        reportDamage('toner')
        console.log('[CLIENT] hit by toner wave: knocked back')
      }
    }
  })
}
