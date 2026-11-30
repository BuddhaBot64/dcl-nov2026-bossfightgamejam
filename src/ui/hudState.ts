import type { Rank } from '../shared/ranking'

// Encounter HUD state (GDD §14). Written every frame by src/hud-driver.ts and
// read by the UI Component Kit layers in src/themes/bossFight/layers.
// Fills are percentages (0-100).
/** The results page, ready to print. */
export interface ResultsView {
  won: boolean
  rank: Rank
  remark: string
  score: string
  time: string
  fastest: string
  thrown: string
  hits: string
  accuracy: string
  knockouts: string
  /** Knockouts kept the rank down to B. */
  capped: boolean
  damage: string
}

export interface HudState {
  hudHidden: boolean
  jamFill1: number
  jamFill2: number
  jamFill3: number
  /** 1-3: picks the boss's face on the jam meter. */
  stage: number
  timerLabel: string
  timerUrgent: boolean
  bannerHidden: boolean
  /** Small print at the top of the page. */
  bannerHead: string
  bannerText: string
  /** Second line; empty = one big line. With panel slots showing, the seconds beside them. */
  bannerSub: string
  /** Which line is red. */
  bannerRed: 'text' | 'sub'
  /** Small banner with just a number in it (the join countdown). */
  bannerCompact: boolean
  /** Activation panel slots under the banner: one per required panel, true = activated. Empty = hidden. */
  panelSlots: boolean[]
  /** Set briefly after a panel is pressed, so the newest slot can be highlighted. */
  panelFlash: boolean
  healthHidden: boolean
  healthFill: number
  healthLabel: string
  invulnerable: boolean
  knockedOut: boolean
  ammoHidden: boolean
  ammo: number
  /** null = results page hidden. */
  results: ResultsView | null
}

export const hudState: HudState = {
  hudHidden: true,
  jamFill1: 0,
  jamFill2: 0,
  jamFill3: 0,
  stage: 1,
  timerLabel: '5:00',
  timerUrgent: false,
  bannerHidden: true,
  bannerHead: '',
  bannerText: '',
  bannerSub: '',
  bannerRed: 'text',
  bannerCompact: false,
  panelSlots: [],
  panelFlash: false,
  healthHidden: true,
  healthFill: 100,
  healthLabel: '100 / 100',
  invulnerable: false,
  knockedOut: false,
  ammoHidden: true,
  ammo: 0,
  results: null
}
