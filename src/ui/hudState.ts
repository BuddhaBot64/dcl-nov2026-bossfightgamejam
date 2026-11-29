// Encounter HUD state (GDD §14). Written every frame by src/hud-driver.ts and
// read by the UI Component Kit layers in src/themes/bossFight/layers.
// Fills are percentages (0-100).
export interface HudState {
  hudHidden: boolean
  jamFill1: number
  jamFill2: number
  jamFill3: number
  stageLabel: string
  timerLabel: string
  timerUrgent: boolean
  bannerHidden: boolean
  bannerText: string
  /** Small banner with just a number in it (the join countdown). */
  bannerCompact: boolean
  /** Activation panel slots under the banner: one per required panel, true = activated. Empty = hidden. */
  panelSlots: boolean[]
  /** Set briefly after a panel is pressed, so the newest slot can be highlighted. */
  panelFlash: boolean
  healthHidden: boolean
  healthFill: number
  healthLabel: string
  knockedOut: boolean
  ammoHidden: boolean
  ammoLabel: string
  ammoEmpty: boolean
}

export const hudState: HudState = {
  hudHidden: true,
  jamFill1: 0,
  jamFill2: 0,
  jamFill3: 0,
  stageLabel: 'STAGE 1',
  timerLabel: '5:00',
  timerUrgent: false,
  bannerHidden: true,
  bannerText: '',
  bannerCompact: false,
  panelSlots: [],
  panelFlash: false,
  healthHidden: true,
  healthFill: 100,
  healthLabel: '100 / 100',
  knockedOut: false,
  ammoHidden: true,
  ammoLabel: '5 / 5',
  ammoEmpty: false
}
