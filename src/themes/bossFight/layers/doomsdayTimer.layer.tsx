import { Color4 } from '@dcl/sdk/math'
import ReactEcs from '@dcl/sdk/react-ecs'

import { Layer, ZoneType } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Canvas, Caption, hudScale, INK, Sprite } from './hudParts'


const TITLE = Color4.fromHexString('#8d1f35ff')


// MARK: DoomsdayTimerLayer
/** Top-right Involuntary Redundancy clock (called doomsday in code): a pink slip that turns red and throbs under 30 s. */
export class DoomsdayTimerLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-doomsdayTimer',
			zone       : ZoneType.TopRight,
			canBeHidden: true,
			startHidden: true,
		})
	}

	protected body() {
		const k      = hudScale(0.92, 0.72)
		const urgent = hudState.timerUrgent
		const throb  = urgent ? 1 + 0.1 * Math.abs(Math.sin((Date.now() / 1000) * Math.PI)) : 1

		return (
			<Canvas k={k} width={340} height={190}>
				<Sprite k={k} name={urgent ? 'slipRed' : 'slipPink'} left={0} top={0} />
				<Caption k={k} value="INVOLUNTARY REDUNDANCY" left={66} top={34} width={250} height={26} size={14} color={urgent ? Color4.White() : TITLE} />
				<Caption k={k} value={hudState.timerLabel} left={24} top={58} width={292} height={96} size={74 * throb} color={urgent ? Color4.White() : INK} />
			</Canvas>
		)
	}
}

export const doomsdayTimerLayer = new DoomsdayTimerLayer()
