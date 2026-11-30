import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

import { Layer, ZoneType } from '@stom66/dcl-ui-component-kit'

import { AMMO_CONFIG } from '../../../config/encounterConfig'
import { hudState } from '../../../ui/hudState'
import type { HudSpriteName } from '../hudAtlas'
import { Canvas, Caption, hudScale, INK, PaperBar, Portrait, RED, Sprite } from './hudParts'


const BALLS: HudSpriteName[] = ['ball0', 'ball1', 'ball2']
const SLOTS = Array.from({ length: AMMO_CONFIG.maxAmmo }, (_, i) => i)
/** Room for the balls in the paper tray. */
const TRAY_X = 41
const TRAY_STEP = 330 / AMMO_CONFIG.maxAmmo
const NO_PAPER = Color4.fromHexString('#ff5b4eff')
const GREY = Color4.fromHexString('#777777ff')
const TINT_KO = Color4.create(0.4, 0.4, 0.45, 1)
const TINT_LOW = Color4.create(1, 0.5, 0.45, 1)


// MARK: PlayerStatusLayer
/** Bottom-right player status: paper balls in a tray above a staff badge with the health bar. */
export class PlayerStatusLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-playerStatus',
			zone       : ZoneType.BottomRight,
			canBeHidden: true,
			startHidden: true,
		})
	}

	protected body() {
		const k     = hudScale(0.84, 0.62)
		const s     = hudState
		const low   = s.healthFill <= 30 || s.knockedOut
		const strip = s.knockedOut ? 'KNOCKED OUT' : s.invulnerable ? 'PROTECTED' : 'STAFF'
		const tint  = s.knockedOut ? TINT_KO : low ? TINT_LOW : Color4.White()

		return (
			<UiEntity uiTransform={{ width: 420 * k, flexDirection: 'column', flexShrink: 0 }}>
				<UiEntity uiTransform={{ display: s.ammoHidden ? 'none' : 'flex', flexShrink: 0 }}>
					<Canvas k={k} width={420} height={118}>
						<Sprite k={k} name="tray" left={10} top={0} />
						<Canvas k={k} width={420} height={110} left={0} top={0}>
							{SLOTS.map((i) => (
								<Sprite
									key={`ball-${i}`} k={k} name={i < s.ammo ? BALLS[i % 3] : 'ballEmpty'}
									left={TRAY_X + i * TRAY_STEP} top={i < s.ammo ? -2 - (i % 2) * 3 : -4}
								/>
							))}
						</Canvas>
						<Caption k={k} value={s.ammo === 0 ? 'NO PAPER' : ''} left={10} top={8} width={400} height={48} size={36} color={NO_PAPER} shadow />
					</Canvas>
				</UiEntity>
				<UiEntity uiTransform={{ display: s.healthHidden ? 'none' : 'flex', flexShrink: 0 }}>
					<Canvas k={k} width={420} height={184}>
						<Sprite k={k} name="badge" left={0} top={0} />
						<Portrait k={k} left={31} top={55} size={107} tint={tint} />
						<Caption k={k} value={strip} left={157} top={46} width={242} height={32} size={19} color={Color4.White()} />
						<PaperBar k={k} fill={low ? 'low' : 'hp'} left={163} top={91} width={230} height={28} value={s.healthFill} />
						<Caption k={k} value="HEALTH" left={160} top={124} width={110} height={34} size={17} color={GREY} align="middle-left" />
						<Caption k={k} value={s.healthLabel} left={250} top={124} width={146} height={34} size={24} color={low ? RED : INK} align="middle-right" />
					</Canvas>
				</UiEntity>
			</UiEntity>
		)
	}
}

export const playerStatusLayer = new PlayerStatusLayer()
