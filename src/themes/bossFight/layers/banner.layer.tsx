import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

import { Layer, ZoneType } from '@stom66/dcl-ui-component-kit'

import { hudState } from '../../../ui/hudState'
import { HUD } from './hudColors'
import { Canvas, Caption, hudScale, INK, RED, Sprite } from './hudParts'


const HEAD = Color4.fromHexString('#4a463fff')
const NOTE = Color4.fromHexString('#7a5a00ff')
const PANEL_W = 196
/** Width kept for the seconds, right of the panels. */
const SECS_W = 120

/** The panels shrink when there are too many for the page. */
const slotScale = (n: number) => Math.min(1, (880 - SECS_W) / (n * PANEL_W))
/** Left edge of the row of panels, with the seconds after them. */
const slotsLeft = (n: number) => 520 - (n * PANEL_W * slotScale(n) + SECS_W) / 2


// MARK: PanelSlots
/** One floor panel per required activation panel: dark while open, neon green once occupied. */
function PanelSlots(props: { k: number }) {
	const { k } = props
	const slots  = hudState.panelSlots
	const newest = slots.lastIndexOf(true)
	const z      = slotScale(slots.length)
	const kz     = k * z
	return (
		<Canvas k={k} width={1040} height={90} left={0} top={168}>
			{slots.map((done, i) => {
				const flash = done && i === newest && hudState.panelFlash
				return (
					<Canvas key={`panel-slot-${i}`} k={kz} width={190} height={90} left={slotsLeft(slots.length) / z + i * PANEL_W} top={(45 * (1 - z)) / z}>
						<Sprite k={kz} name={done ? 'panelOn' : 'panelOff'} left={flash ? -8 : 0} top={flash ? -4 : 0} scale={flash ? 1.08 : 1} />
						<Caption
							k={kz} value={done ? 'OCCUPIED' : `PANEL ${i + 1}`} left={14} top={26} width={162} height={38} size={flash ? 22 : 20}
							color={done ? HUD.panelText : HUD.panelDone}
						/>
					</Canvas>
				)
			})}
		</Canvas>
	)
}


// MARK: MemoPage
/** A printed page feeding out of a printer slot. */
function MemoPage(props: { k: number }) {
	const { k } = props
	const s     = hudState
	const n     = s.panelSlots.length
	const two   = s.bannerSub !== ''
	const one   = s.bannerText.length > 20 ? 44 : 72
	return (
		<Canvas k={k} width={1040} height={268}>
			<Sprite k={k} name="sheet" left={0} top={0} />
			<Caption k={k} value={s.bannerHead} left={90} top={88} width={860} height={28} size={18} color={HEAD} />
			<UiEntity
				uiTransform={{ positionType: 'absolute', position: { left: 120 * k, top: 118 * k }, width: 800 * k, height: 3 * k }}
				uiBackground={{ color: INK }}
			/>
			<Caption
				k={k} value={s.bannerText} left={60} top={n > 0 ? 119 : two ? 124 : 132} width={920} height={two ? 54 : 96} size={n > 0 ? 40 : two ? 44 : one}
				color={s.bannerRed === 'text' ? RED : INK}
			/>
			<Caption
				k={k} value={s.bannerSub} left={n > 0 ? slotsLeft(n) + n * PANEL_W * slotScale(n) : 60} top={n > 0 ? 186 : 178} width={n > 0 ? SECS_W : 920} height={54} size={44}
				color={s.bannerRed === 'sub' ? RED : INK}
			/>
			<PanelSlots k={k} />
		</Canvas>
	)
}


// MARK: BannerLayer
/** Announcement under the jam meter (countdown, activation, KO, victory / failure), or the join countdown's sticky note. */
export class BannerLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-banner',
			zone       : ZoneType.TopCenter,
			canBeHidden: true,
			startHidden: true,
			showFrom   : 'top',
		})
	}

	protected body() {
		const k       = hudScale(0.8, 0.64)
		const compact = hudState.bannerCompact
		return (
			<UiEntity uiTransform={{ flexShrink: 0, margin: { top: hudScale(100, 80) } }}>
				<UiEntity uiTransform={{ display: compact ? 'flex' : 'none', flexShrink: 0 }}>
					<Canvas k={k} width={240} height={250}>
						<Sprite k={k} name="sticky" left={0} top={0} />
						<Caption k={k} value={hudState.bannerHead} left={25} top={38} width={190} height={30} size={18} color={NOTE} />
						<Caption k={k} value={hudState.bannerText} left={25} top={66} width={190} height={130} size={104} />
					</Canvas>
				</UiEntity>
				<UiEntity uiTransform={{ display: compact ? 'none' : 'flex', flexShrink: 0 }}>
					<MemoPage k={k} />
				</UiEntity>
			</UiEntity>
		)
	}
}

export const bannerLayer = new BannerLayer()
