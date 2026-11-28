import ReactEcs from '@dcl/sdk/react-ecs'

import { Column, Layer, ProgressBar, Row, Text, ZoneType, getTheme } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Aligned } from './aligned'
import { HUD } from './hudColors'


// MARK: PlayerStatusLayer
/** Bottom-right player status: ammo (paper) counter above the health bar. */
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
		const theme = getTheme()
		const s     = hudState
		const hpLow = s.healthFill <= 30
		const panel = {
			backgroundColor: theme.colors.body,
			borderColor    : HUD.panelBorder,
			borderWidth    : theme.border.width,
			borderRadius   : theme.border.radiusSmall,
		}

		return (
			<Column width={320} alignItems="flex-end" spacing={8}>
				<Row
					{...panel}
					width          = {220}
					display        = {s.ammoHidden ? 'none' : 'flex'}
					justifyContent = "center"
					padding        = {{ top: 8, right: 10, bottom: 8, left: 10 }}
					spacing        = {0}
				>
					<Aligned width={200} align="center">
						<Text
							value       = {s.ammoLabel}
							fontSize    = {s.ammoEmpty ? 14 : 22}
							textWrap    = "nowrap"
							fontColor   = {s.ammoEmpty ? theme.colors.danger : theme.colors.light}
							uiTransform = {{ width: 'auto' }}
						/>
					</Aligned>
				</Row>
				<Column
					{...panel}
					width   = {320}
					display = {s.healthHidden ? 'none' : 'flex'}
					padding = {{ top: 10, right: 10, bottom: 6, left: 10 }}
					spacing = {2}
				>
					<ProgressBar
						id              = "player_health"
						value           = {s.healthFill}
						height          = {22}
						fillColor       = {hpLow ? theme.colors.danger : theme.colors.success}
						backgroundColor = {HUD.track}
						borderColor     = {HUD.panelBorder}
						borderRadius    = {6}
					/>
					<Aligned width={300} align="right">
						<Text
							value       = {s.healthLabel}
							fontSize    = {11}
							textWrap    = "nowrap"
							fontColor   = {s.knockedOut ? theme.colors.danger : theme.colors.light}
							uiTransform = {{ width: 'auto' }}
						/>
					</Aligned>
				</Column>
			</Column>
		)
	}
}

export const playerStatusLayer = new PlayerStatusLayer()
