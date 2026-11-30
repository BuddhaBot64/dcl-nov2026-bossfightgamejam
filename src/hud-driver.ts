import { engine } from '@dcl/sdk/ecs'
import { ENCOUNTER_CONFIG, HEALTH_CONFIG } from './config/encounterConfig'
import { healthView } from './systems/health'
import { displayedAmmo } from './systems/throwing'
import { serverNow } from './shared/serverHeartbeat'
import { currentEncounter, isFighting } from './systems/encounterClient'
import { VICTORY, victoryMs } from './systems/victoryTimeline'
import { hudState as hud } from './ui/hudState'

// Drives the HUD state (read by the UI Component Kit layers) from the server's
// EncounterState. All formatting lives here; the layers only display it.

const [T1, T2] = ENCOUNTER_CONFIG.stageThresholds

/** Percentage (0-100) of one jam stage segment. */
function fill(jam: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (jam - from) / (to - from)))
  return Math.round(t * 100)
}

function mmss(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

/** Show the banner page: small print, main line, optional second line. */
function banner(head: string, text: string, sub = '', red: 'text' | 'sub' = 'sub'): void {
  hud.bannerHidden = false
  hud.bannerHead = head
  hud.bannerText = text
  hud.bannerSub = sub
  hud.bannerRed = sub === '' ? 'text' : red
}

/** How long the "panel activated" flash and the stage-change messages stay up. */
const PANEL_FLASH_MS = 1_500
const MESSAGE_MS = 3_000

export function setupHudDriver(): void {
  let lastPanelsActivated = 0
  let panelFlashUntil = 0
  let lastPhase = ''
  let stageStartedAt = 0
  let justFailed = false
  engine.addSystem(() => {
    const e = currentEncounter()
    if (!e || e.phase === 'ready' || e.phase === 'joining') {
      hud.hudHidden = true
      // Join window: everyone in the lounge sees only the seconds left; the
      // participation station's screen has the rest.
      hud.bannerHidden = e?.phase !== 'joining'
      if (e?.phase === 'joining') {
        hud.bannerCompact = true
        hud.bannerHead = 'STARTS IN'
        hud.bannerText = `${Math.max(0, Math.ceil((Number(e.countdownEndsAt) - serverNow()) / 1000))}`
      }
      hud.panelSlots = []
      lastPhase = e?.phase ?? ''
      hud.ammoHidden = true
      hud.healthHidden = true
      return
    }
    // The results page has the screen to itself.
    // Spectators see no participant HUD, jam, stage, countdown or banners (GDD §13.4).
    if (!isFighting() || hud.results !== null) {
      hud.hudHidden = true
      hud.bannerHidden = true
      hud.panelSlots = []
      hud.ammoHidden = true
      hud.healthHidden = true
      lastPhase = e.phase
      return
    }
    hud.bannerCompact = false
    const health = healthView()
    hud.healthHidden = health === null || e.phase === 'countdown'
    if (health) {
      hud.healthFill = Math.round((health.hp / HEALTH_CONFIG.maxHealth) * 100)
      hud.knockedOut = health.knockedOutMs > 0
      hud.invulnerable = health.invulnerable
      hud.healthLabel = `${health.hp} / ${HEALTH_CONFIG.maxHealth}`
    }
    const ammo = displayedAmmo()
    hud.ammoHidden = ammo === null || e.phase === 'countdown'
    if (ammo !== null) hud.ammo = ammo
    const now = serverNow()
    hud.hudHidden = false
    hud.jamFill1 = fill(e.jam, 0, T1)
    hud.jamFill2 = fill(e.jam, T1, T2)
    hud.jamFill3 = fill(e.jam, T2, 100)
    hud.stage = e.stage

    // Activation panels: slots under the banner, and a short flash when one is pressed.
    if (e.panelsActivated > lastPanelsActivated && e.phase === 'activation') panelFlashUntil = now + PANEL_FLASH_MS
    lastPanelsActivated = e.panelsActivated
    if (e.phase === 'stage' && lastPhase !== 'stage') {
      stageStartedAt = now
      justFailed = now - Number(e.activationFailedAt) < MESSAGE_MS
    }
    lastPhase = e.phase
    const panelFlashing = now < panelFlashUntil
    hud.panelFlash = panelFlashing
    const showSlots = e.phase === 'activation' && Number(e.panelsLitAt) > 0
    hud.panelSlots = showSlots ? Array.from({ length: e.panelsRequired }, (_, i) => i < e.panelsActivated) : []

    const ended = e.phase === 'victory' || e.phase === 'failure'
    // Freeze the clock at the moment the encounter ended.
    const remaining =
      e.phase === 'countdown' ? ENCOUNTER_CONFIG.doomsdayMs : Number(e.doomsdayEndsAt) - (ended ? Number(e.resultAt) : now)
    hud.timerLabel = mmss(remaining)
    const urgent = e.phase !== 'countdown' && remaining < 30_000
    hud.timerUrgent = urgent

    if (health && health.knockedOutMs > 0 && (e.phase === 'stage' || e.phase === 'activation')) {
      hud.panelSlots = []
      banner('SICK LEAVE', 'KNOCKED OUT', `BACK IN ${Math.ceil(health.knockedOutMs / 1000)}`, 'text')
    } else if (e.phase === 'countdown') {
      banner('NEW PRINT JOB', 'GET READY', `${Math.max(1, Math.ceil((Number(e.countdownEndsAt) - now) / 1000))}`)
    } else if (e.phase === 'activation') {
      if (Number(e.panelsLitAt) === 0) banner('INTERNAL MEMO', 'PRINTER HALTED', 'FLOOR STOPPING')
      else if (Number(e.activationDoneAt) > 0) {
        hud.panelSlots = []
        banner('INTERNAL MEMO', 'POWER SURGE', 'HEADING FOR THE PRINTER', 'text')
      } else {
        // Every lit panel must be stood on at the same time (owner rule 2026-11-28).
        const secs = Math.max(0, Math.ceil((Number(e.activationEndsAt) - now) / 1000))
        banner('INTERNAL MEMO', e.panelsRequired === 1 ? 'STAND ON THE GLOWING PANEL' : 'ONE PLAYER PER GLOWING PANEL', `${secs}s`)
      }
    } else if (e.phase === 'stage' && now - Number(e.activationFailedAt) < MESSAGE_MS) {
      banner('INTERNAL MEMO', 'ACTIVATION FAILED', 'JAM REVERTED', 'text')
    } else if (e.phase === 'stage' && now - stageStartedAt < MESSAGE_MS && e.stage > 1 && !justFailed) {
      banner('ALL PANELS ACTIVATED', `STAGE ${e.stage}`)
    } else if (e.phase === 'victory') {
      // After the printer's death, so it isn't covered.
      if ((victoryMs() ?? 0) >= VICTORY.memoAt) banner('PRINT JOB CANCELLED', 'PAPER JAM: SYSTEM FAILURE', 'YOU WIN!')
      else hud.bannerHidden = true
    } else if (e.phase === 'failure') {
      banner('MOST INCRIMINATING EMAIL', 'INVOLUNTARY REDUNDANCY', 'COMPLETE')
    } else {
      hud.bannerHidden = true
    }
  })
}
