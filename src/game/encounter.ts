export type EncounterPhase = 'ready' | 'countdown' | 'stage' | 'activation' | 'victory' | 'failure' | 'reset'
export type EncounterStage = 1 | 2 | 3

export interface EncounterSnapshot {
  phase: EncounterPhase
  stage: EncounterStage
  jamPercent: number
  doomsdaySeconds: number
  countdownSeconds: number
  health: number
  ammo: number
  respawnSeconds: number
  invulnerabilitySeconds: number
  throwCooldownSeconds: number
}

export const ENCOUNTER_CONFIG = {
  countdownSeconds: 3,
  doomsdaySeconds: 5 * 60, // GDD starting target; tune through playtesting.
  maxHealth: 100,
  maxAmmo: 5,
  ammoPerBundle: 3,
  respawnDelaySeconds: 3,
  respawnInvulnerabilitySeconds: 2,
  throwCooldownSeconds: 0.4, // Provisional until owner playtest.
  jamPerBossHit: 10 // Provisional; tune with combat pacing.
} as const

const STAGE_THRESHOLDS = [100 / 3, (100 * 2) / 3]

/** Local encounter state for the single-client combat slice. */
export function createEncounterController() {
  let state: EncounterSnapshot = initialState()

  function snapshot(): EncounterSnapshot {
    return { ...state }
  }

  function update(dt: number): void {
    if (state.phase === 'reset') {
      state.phase = 'ready'
      return
    }
    if (state.phase === 'countdown') {
      if (!Number.isFinite(dt) || dt <= 0) return
      state.countdownSeconds = Math.max(0, state.countdownSeconds - dt)
      if (state.countdownSeconds === 0) state.phase = 'stage'
      return
    }
    if (state.phase !== 'stage' && state.phase !== 'activation') return
    if (!Number.isFinite(dt) || dt <= 0) return

    state.doomsdaySeconds = Math.max(0, state.doomsdaySeconds - dt)
    state.throwCooldownSeconds = Math.max(0, state.throwCooldownSeconds - dt)
    state.invulnerabilitySeconds = Math.max(0, state.invulnerabilitySeconds - dt)
    if (state.health <= 0) {
      state.respawnSeconds = Math.max(0, state.respawnSeconds - dt)
      if (state.respawnSeconds === 0) {
        state.health = ENCOUNTER_CONFIG.maxHealth
        state.invulnerabilitySeconds = ENCOUNTER_CONFIG.respawnInvulnerabilitySeconds
      }
    }
    if (state.doomsdaySeconds === 0 && state.jamPercent < 100) {
      state.phase = 'failure'
    }
  }

  function start(): boolean {
    if (state.phase !== 'ready') return false
    state = {
      phase: 'countdown',
      stage: 1,
      jamPercent: 0,
      doomsdaySeconds: ENCOUNTER_CONFIG.doomsdaySeconds,
      countdownSeconds: ENCOUNTER_CONFIG.countdownSeconds,
      health: ENCOUNTER_CONFIG.maxHealth,
      ammo: ENCOUNTER_CONFIG.maxAmmo,
      respawnSeconds: 0,
      invulnerabilitySeconds: 0,
      throwCooldownSeconds: 0
    }
    return true
  }

  function addJamProgress(amount: number): boolean {
    if (state.phase !== 'stage' || !Number.isFinite(amount) || amount <= 0) return false

    state.jamPercent = Math.min(100, state.jamPercent + amount)
    if (state.jamPercent >= 100) {
      state.phase = 'victory'
      return true
    }

    const threshold = STAGE_THRESHOLDS[state.stage - 1]
    if (threshold !== undefined && state.jamPercent >= threshold) {
      state.phase = 'activation'
    }
    return true
  }

  function completeActivation(): boolean {
    if (state.phase !== 'activation' || state.stage >= 3) return false
    state.stage = (state.stage + 1) as EncounterStage
    state.phase = 'stage'

    const threshold = STAGE_THRESHOLDS[state.stage - 1]
    if (threshold !== undefined && state.jamPercent >= threshold) {
      state.phase = 'activation'
    }
    return true
  }

  function takeDamage(amount: number): boolean {
    if (state.phase !== 'stage' || state.health <= 0 || state.invulnerabilitySeconds > 0 || !Number.isFinite(amount) || amount <= 0) return false
    state.health = Math.max(0, state.health - amount)
    if (state.health === 0) state.respawnSeconds = ENCOUNTER_CONFIG.respawnDelaySeconds
    return true
  }

  function collectAmmoBundle(): boolean {
    if (state.phase !== 'stage' || state.health <= 0 || state.ammo >= ENCOUNTER_CONFIG.maxAmmo) return false
    state.ammo = Math.min(ENCOUNTER_CONFIG.maxAmmo, state.ammo + ENCOUNTER_CONFIG.ammoPerBundle)
    return true
  }

  function trySpendAmmo(): boolean {
    if (state.phase !== 'stage' || state.health <= 0 || state.ammo <= 0 || state.throwCooldownSeconds > 0) return false
    state.ammo -= 1
    state.throwCooldownSeconds = ENCOUNTER_CONFIG.throwCooldownSeconds
    return true
  }

  function reset(): void {
    state = { ...initialState(), phase: 'reset' }
  }

  return { snapshot, update, start, addJamProgress, completeActivation, takeDamage, collectAmmoBundle, trySpendAmmo, reset }
}

function initialState(): EncounterSnapshot {
  return {
    phase: 'ready',
    stage: 1,
    jamPercent: 0,
    doomsdaySeconds: ENCOUNTER_CONFIG.doomsdaySeconds,
    countdownSeconds: 0,
    health: ENCOUNTER_CONFIG.maxHealth,
    ammo: ENCOUNTER_CONFIG.maxAmmo,
    respawnSeconds: 0,
    invulnerabilitySeconds: 0,
    throwCooldownSeconds: 0
  }
}
