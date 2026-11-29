import ReactEcs from '@dcl/sdk/react-ecs'

import { Column, Layer, Pulse, Text, ZoneType, getTheme } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Aligned } from './aligned'
import { HUD } from './hudColors'


// MARK: DoomsdayTimerLayer
/** Top-right Involuntary Redundancy countdown (called doomsday in code). Turns red and pulses under 30 s. */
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
		const theme  = getTheme()
		const urgent = hudState.timerUrgent

		return (
			<Column
				width           = {310}
				alignItems      = "center"
				padding         = {{ top: 8, right: 8, bottom: 8, left: 8 }}
				backgroundColor = {theme.colors.body}
				borderColor     = {urgent ? theme.colors.danger : HUD.panelBorder}
				borderWidth     = {theme.border.width}
				borderRadius    = {theme.border.radiusSmall}
				spacing         = {0}
			>
				<Aligned width={290} align="center">
					<Text value="INVOLUNTARY REDUNDANCY" fontSize={9} textWrap="nowrap" fontColor={HUD.doomsday} uiTransform={{ width: 'auto' }} />
				</Aligned>
				<Pulse id="doomsday_pulse" playing={urgent} duration={0.5} burstInterval={0.5} scaleMin={1} scaleMax={1.12} width={290} height={50}>
					<Text
						value       = {hudState.timerLabel}
						fontSize    = {28}
						textAlign   = "middle-center"
						textWrap    = "nowrap"
						fontColor   = {urgent ? theme.colors.danger : theme.colors.light}
						uiTransform = {{ width: 290, height: 50 }}
					/>
				</Pulse>
			</Column>
		)
	}
}

export const doomsdayTimerLayer = new DoomsdayTimerLayer()
