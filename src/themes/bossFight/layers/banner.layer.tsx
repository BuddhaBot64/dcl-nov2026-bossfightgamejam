import ReactEcs from '@dcl/sdk/react-ecs'

import { Column, Layer, Text, ZoneType, getTheme } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Aligned } from './aligned'
import { HUD } from './hudColors'


// MARK: BannerLayer
/** Centre-screen announcement (countdown, activation, KO, victory / failure). */
export class BannerLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-banner',
			zone       : ZoneType.Default,
			canBeHidden: true,
			startHidden: true,
			showFrom   : 'top',
			// Sit in the upper part of the centred zone so the arena stays visible.
			uiTransform: { alignItems: 'center', justifyContent: 'flex-start' },
		})
	}

	protected body() {
		const theme = getTheme()

		return (
			<Column
				width           = {1000}
				alignItems      = "center"
				padding         = {{ top: 20, right: 24, bottom: 20, left: 24 }}
				backgroundColor = {theme.colors.body}
				borderColor     = {HUD.panelBorder}
				borderWidth     = {theme.border.width}
				borderRadius    = {theme.border.radiusDefault}
				spacing         = {0}
			>
				<Aligned width={950} align="center">
					<Text value={hudState.bannerText} fontSize={32} textWrap="nowrap" uiTransform={{ width: 'auto' }} />
				</Aligned>
			</Column>
		)
	}
}

export const bannerLayer = new BannerLayer()
