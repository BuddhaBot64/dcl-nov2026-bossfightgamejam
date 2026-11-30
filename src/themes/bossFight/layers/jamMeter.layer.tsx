import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

import { Layer, ZoneType } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import type { HudSpriteName } from '../hudAtlas'
import { Canvas, Caption, hudScale, PaperBar, Sprite } from './hudParts'


const BOSS_NAME = 'POSP, DESTROYER OF WORKPLACES'
const NAME_COLOR = Color4.fromHexString('#ffd77aff')
const PLATE = Color4.fromHexString('#1d1a26ff')
const FACES: HudSpriteName[] = ['head_neutral', 'head_annoyed', 'head_angry']
/** Left edge and spacing of the three windows in the printer front. */
const WINDOW_X = 202
const WINDOW_STEP = 208


// MARK: JamMeterLayer
/** Top-centre boss jam meter: a printer front whose three windows fill with paper, and the boss's face for the stage. */
export class JamMeterLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-jamMeter',
			zone       : ZoneType.TopCenter,
			canBeHidden: true,
			startHidden: true,
		})
	}

	protected body() {
		const k    = hudScale(0.92, 0.76)
		const s    = hudState
		const face = FACES[Math.max(0, Math.min(2, s.stage - 1))]

		return (
			<Canvas k={k} width={910} height={170}>
				<Sprite k={k} name="jambar" left={150} top={2} />
				<PaperBar k={k} fill="1" left={WINDOW_X} top={43} width={202} height={36} value={s.jamFill1} />
				<PaperBar k={k} fill="2" left={WINDOW_X + WINDOW_STEP} top={43} width={202} height={36} value={s.jamFill2} />
				<PaperBar k={k} fill="3" left={WINDOW_X + WINDOW_STEP * 2} top={43} width={202} height={36} value={s.jamFill3} />
				<Sprite k={k} name={face} left={0} top={0} />
				{/* The boss's name makes room for banners. */}
				<UiEntity
					uiTransform={{
						display: s.bannerHidden ? 'flex' : 'none', positionType: 'absolute',
						position: { left: 260 * k, top: 124 * k }, width: 540 * k, height: 34 * k, borderRadius: 8 * k,
					}}
					uiBackground={{ color: PLATE }}
				>
					<Caption k={k} value={BOSS_NAME} left={0} top={0} width={540} height={34} size={21} color={NAME_COLOR} />
				</UiEntity>
			</Canvas>
		)
	}
}

export const jamMeterLayer = new JamMeterLayer()
