import { Color4 } from '@dcl/sdk/math'
import ReactEcs from '@dcl/sdk/react-ecs'

import { Column, Layer, ProgressBar, Row, Text, ZoneType, getTheme } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Aligned } from './aligned'
import { HUD } from './hudColors'


const BOSS_NAME = 'POSP, Destroyer of Workplaces'


// MARK: JamMeterLayer
/** Top-centre boss jam meter: three stage segments, JAM % and the boss name. */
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
		const theme   = getTheme()
		const segment = (id: string, value: number, color: Color4) => (
			<ProgressBar
				key             = {id}
				id              = {id}
				value           = {value}
				width           = {204}
				height          = {26}
				fillColor       = {color}
				backgroundColor = {HUD.track}
				borderColor     = {HUD.panelBorder}
				borderRadius    = {theme.border.radiusSmall}
			/>
		)

		return (
			<Column
				width           = {660}
				padding         = {{ top: 10, right: 12, bottom: 8, left: 12 }}
				backgroundColor = {theme.colors.body}
				borderColor     = {HUD.panelBorder}
				borderWidth     = {theme.border.width}
				borderRadius    = {theme.border.radiusSmall}
				spacing         = {4}
			>
				<Row justifyContent="space-between" spacing={0}>
					{segment('jam_seg_1', hudState.jamFill1, HUD.jam1)}
					{segment('jam_seg_2', hudState.jamFill2, HUD.jam2)}
					{segment('jam_seg_3', hudState.jamFill3, HUD.jam3)}
				</Row>
				<Row justifyContent="space-between" spacing={0}>
					{/* Three equal cells so the boss name sits at the panel's centre. */}
					<Aligned width={150} align="left">
						<Text value={hudState.jamLabel} fontSize={14} textWrap="nowrap" uiTransform={{ width: 'auto' }} />
					</Aligned>
					<Aligned width={336} align="center">
						<Text value={BOSS_NAME} fontSize={12} textWrap="nowrap" fontColor={HUD.stage} uiTransform={{ width: 'auto' }} />
					</Aligned>
					<Aligned width={150} align="right" />
				</Row>
			</Column>
		)
	}
}

export const jamMeterLayer = new JamMeterLayer()
