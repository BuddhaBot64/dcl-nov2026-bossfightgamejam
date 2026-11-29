import ReactEcs from '@dcl/sdk/react-ecs'

import { Column, Layer, Row, Text, ZoneType, getTheme } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { Aligned } from './aligned'
import { HUD } from './hudColors'


// MARK: PanelSlots
/** One box per required activation panel: outlined while open, filled neon green once pressed. */
function PanelSlots() {
	const slots  = hudState.panelSlots
	const newest = slots.lastIndexOf(true)
	return (
		<Row justifyContent="center" padding={{ top: 12, right: 0, bottom: 0, left: 0 }} spacing={10}>
			{slots.map((done, i) => {
				const flash = done && i === newest && hudState.panelFlash
				return (
					<Row
						key             = {`panel-slot-${i}`}
						width           = {flash ? 172 : 156}
						height          = {flash ? 46 : 40}
						justifyContent  = "center"
						alignItems      = "center"
						backgroundColor = {done ? (flash ? HUD.panelFlash : HUD.panelDone) : HUD.track}
						borderColor     = {HUD.panelDone}
						borderWidth     = {2}
						borderRadius    = {6}
						spacing         = {0}
					>
						<Aligned width={flash ? 168 : 152} align="center">
							<Text
								value       = {done ? 'OCCUPIED' : `PANEL ${i + 1}`}
								fontSize    = {done ? 16 : 14}
								textWrap    = "nowrap"
								fontColor   = {done ? HUD.panelText : HUD.panelDone}
								uiTransform = {{ width: 'auto' }}
							/>
						</Aligned>
					</Row>
				)
			})}
		</Row>
	)
}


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
		const theme   = getTheme()
		const compact = hudState.bannerCompact

		return (
			<Column
				width           = {compact ? 150 : 1000}
				alignItems      = "center"
				padding         = {{ top: 20, right: 24, bottom: 20, left: 24 }}
				backgroundColor = {theme.colors.body}
				borderColor     = {HUD.panelBorder}
				borderWidth     = {theme.border.width}
				borderRadius    = {theme.border.radiusDefault}
				spacing         = {0}
			>
				<Aligned width={compact ? 100 : 950} align="center">
					<Text value={hudState.bannerText} fontSize={compact ? 56 : 32} textWrap="nowrap" uiTransform={{ width: 'auto' }} />
				</Aligned>
				{hudState.panelSlots.length > 0 ? <PanelSlots /> : <Row width={1} height={0} />}
			</Column>
		)
	}
}

export const bannerLayer = new BannerLayer()
