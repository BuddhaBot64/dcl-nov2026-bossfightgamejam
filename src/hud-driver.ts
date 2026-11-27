import { engine } from '@dcl/sdk/ecs'
import { AMMO_CONFIG, ENCOUNTER_CONFIG, HEALTH_CONFIG } from './config/encounterConfig'
import { healthView } from './systems/health'
import { displayedAmmo } from './systems/throwing'
import { serverNow } from './shared/serverHeartbeat'
import { currentEncounter } from './systems/encounterClient'
import { state as hud } from './ui/EncounterHud'

// Drives the editable EncounterHud from the server's EncounterState. All
// formatting lives here so the UI file stays editable in the UI Designer.

const SECTION_PX = 208
const [T1, T2] = ENCOUNTER_CONFIG.stageThresholds

function fill(jam: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (jam - from) / (to - from)))
  return Math.round(t * SECTION_PX)
}

function mmss(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

export function setupHudDriver(): void {
  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e || e.phase === 'ready') {
      hud.hudHidden = true
      hud.bannerHidden = true
      hud.ammoHidden = true
      hud.healthHidden = true
      return
    }
    const health = healthView()
    hud.healthHidden = health === null || e.phase === 'countdown'
    if (health) {
      hud.healthFill = Math.round((health.hp / HEALTH_CONFIG.maxHealth) * 300)
      hud.healthLabel = health.knockedOutMs > 0
        ? 'KNOCKED OUT'
        : `${health.hp} / ${HEALTH_CONFIG.maxHealth}${health.invulnerable ? '  PROTECTED' : ''}`
    }
    const ammo = displayedAmmo()
    hud.ammoHidden = ammo === null || e.phase === 'countdown'
    if (ammo !== null) hud.ammoLabel = ammo > 0 ? `${ammo} / ${AMMO_CONFIG.maxAmmo}` : `0 / ${AMMO_CONFIG.maxAmmo}  NO PAPER`
    const now = serverNow()
    hud.hudHidden = false
    hud.jamFill1 = fill(e.jam, 0, T1)
    hud.jamFill2 = fill(e.jam, T1, T2)
    hud.jamFill3 = fill(e.jam, T2, 100)
    hud.jamLabel = `JAM ${Math.floor(e.jam)}%`
    hud.stageLabel = e.phase === 'activation' ? 'ACTIVATION' : `STAGE ${e.stage}`

    const ended = e.phase === 'victory' || e.phase === 'failure'
    // Freeze the clock at the moment the encounter ended.
    const remaining =
      e.phase === 'countdown' ? ENCOUNTER_CONFIG.doomsdayMs : Number(e.doomsdayEndsAt) - (ended ? Number(e.resultAt) : now)
    hud.timerLabel = mmss(remaining)
    const urgent = e.phase !== 'countdown' && remaining < 30_000
    hud.timerColor = urgent ? { r: 1, g: 0.25, b: 0.2, a: 1 } : { r: 1, g: 1, b: 1, a: 1 }

    if (health && health.knockedOutMs > 0 && (e.phase === 'stage' || e.phase === 'activation')) {
      hud.bannerHidden = false
      hud.bannerText = `KNOCKED OUT - BACK IN ${Math.ceil(health.knockedOutMs / 1000)}`
    } else if (e.phase === 'countdown') {
      hud.bannerHidden = false
      hud.bannerText = `GET READY  ${Math.max(1, Math.ceil((Number(e.countdownEndsAt) - now) / 1000))}`
    } else if (e.phase === 'activation') {
      hud.bannerHidden = false
      hud.bannerText = `ACTIVATE THE PANEL  ${e.panelsActivated}/${e.panelsRequired}`
    } else if (e.phase === 'victory') {
      hud.bannerHidden = false
      hud.bannerText = 'PAPER JAM: SYSTEM FAILURE - YOU WIN!'
    } else if (e.phase === 'failure') {
      hud.bannerHidden = false
      hud.bannerText = 'DOOMSDAY REACHED - PRODUCTIVITY RESTORED'
    } else {
      hud.bannerHidden = true
    }
  })
}
