import { engine, PlayerIdentityData } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'

import { HUD_ATLAS, HUD_SPRITES, HudSprite, HudSpriteName } from '../hudAtlas'

// Building blocks of the low-poly HUD: pictures from the atlas and text in the
// cover's lettering, placed by left/top inside a fixed-size Canvas. All sizes
// are in mock-up pixels (docs/ui-mockup); k scales a whole surface.

// Archivo Black: the free twin of the cover's Arial Black. Mobile ignores it
// and shows plain sans-serif, so every text box has room to spare.
const FONT_SRC = 'assets/fonts/ArchivoBlack-Regular.ttf'

export const INK = Color4.fromHexString('#222222ff')
export const RED = Color4.fromHexString('#d42a20ff')
const SKY = Color4.fromHexString('#8fb6dfff')
const SHADOW = Color4.fromHexString('#1d1a26ff')

/** A surface's scale: phones have a virtual screen only 720 high. */
export function hudScale(desktop: number, mobile: number): number {
	return isMobile() ? mobile : desktop
}

type Children = ReactEcs.JSX.Element | ReactEcs.JSX.Element[]

/** Fixed box that its parts are placed in. With left/top it is itself placed in another one. */
export function Canvas(props: { k: number; width: number; height: number; left?: number; top?: number; key?: string; children?: Children }) {
	const { k } = props
	const placed = props.left !== undefined || props.top !== undefined
	return (
		<UiEntity
			uiTransform={{
				width: props.width * k,
				height: props.height * k,
				flexShrink: 0,
				...(placed ? { positionType: 'absolute' as const, position: { left: (props.left ?? 0) * k, top: (props.top ?? 0) * k } } : {}),
			}}
		>
			{props.children}
		</UiEntity>
	)
}

/** UV corners (bottom-left, top-left, top-right, bottom-right) of a sprite, or of its left part. */
function spriteUvs(s: HudSprite, fraction = 1): number[] {
	const inset = s.pad === 0 ? 0.5 : 0 // keep bar fills off their neighbours
	const u0 = (s.x + inset) / HUD_ATLAS.width
	const u1 = (s.x + inset + (s.w - 2 * inset) * fraction) / HUD_ATLAS.width
	const v0 = 1 - (s.y + s.h - inset) / HUD_ATLAS.height
	const v1 = 1 - (s.y + inset) / HUD_ATLAS.height
	return [u0, v0, u0, v1, u1, v1, u1, v0]
}

/** A picture from the atlas; left/top is where its drawing starts, outline excluded. */
export function Sprite(props: { k: number; name: HudSpriteName; left: number; top: number; scale?: number; key?: string }) {
	const s: HudSprite = HUD_SPRITES[props.name]
	const { k } = props
	const z = k * (props.scale ?? 1)
	return (
		<UiEntity
			uiTransform={{
				positionType: 'absolute',
				position: { left: props.left * k - s.pad * z, top: props.top * k - s.pad * z },
				width: (s.pw + 2 * s.pad) * z,
				height: (s.ph + 2 * s.pad) * z,
			}}
			uiBackground={{ textureMode: 'stretch', texture: { src: HUD_ATLAS.src[s.sheet] }, uvs: spriteUvs(s) }}
		/>
	)
}

type FillName = '1' | '2' | '3' | 'hp' | 'low'
const CAP = 12

/** Crumpled-paper bar fill with a ragged leading edge. value is 0-100. */
export function PaperBar(props: { k: number; fill: FillName; left: number; top: number; width: number; height: number; value: number }) {
	const { k, left, top, width, height } = props
	const full = (width * Math.max(0, Math.min(100, props.value))) / 100
	const cap = full >= width ? 0 : Math.min(CAP, full)
	const body = full - cap
	const part = (key: string, name: HudSpriteName, x: number, w: number, fraction: number) => (
		<UiEntity
			key={key}
			uiTransform={{
				display: w > 0 ? 'flex' : 'none',
				positionType: 'absolute',
				position: { left: x * k, top: 0 },
				width: w * k,
				height: height * k,
			}}
			uiBackground={{ textureMode: 'stretch', texture: { src: HUD_ATLAS.src[HUD_SPRITES[name].sheet] }, uvs: spriteUvs(HUD_SPRITES[name], fraction) }}
		/>
	)
	return (
		<UiEntity uiTransform={{ positionType: 'absolute', position: { left: left * k, top: top * k }, width: width * k, height: height * k }}>
			{part('body', `fill_${props.fill}`, 0, body, body / width)}
			{part('cap', `cap_${props.fill}`, body, cap, 1)}
		</UiEntity>
	)
}

/** One line of text in a box. */
export function Caption(props: {
	k: number
	value: string
	left: number
	top: number
	width: number
	height: number
	size: number
	color?: Color4
	align?: 'middle-left' | 'middle-center' | 'middle-right'
	shadow?: boolean
}) {
	const { k } = props
	const line = (key: string, shift: number, color: Color4) => (
		<Label
			key={key}
			value={props.value}
			fontSize={props.size * k}
			font="sans-serif"
			fontSrc={FONT_SRC}
			color={color}
			textAlign={props.align ?? 'middle-center'}
			textWrap="nowrap"
			uiTransform={{
				positionType: 'absolute',
				position: { left: (props.left + shift) * k, top: (props.top + shift) * k },
				width: props.width * k,
				height: props.height * k,
			}}
		/>
	)
	if (!props.shadow) return line('text', 0, props.color ?? INK)
	return (
		<UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: 0, height: 0 }}>
			{line('shadow', 2.5, SHADOW)}
			{line('text', 0, props.color ?? INK)}
		</UiEntity>
	)
}

/** The player's own picture. */
export function Portrait(props: { k: number; left: number; top: number; size: number; tint: Color4 }) {
	const { k } = props
	const userId = PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
	return (
		<UiEntity
			uiTransform={{ positionType: 'absolute', position: { left: props.left * k, top: props.top * k }, width: props.size * k, height: props.size * k }}
			uiBackground={{ color: SKY }}
		>
			<UiEntity
				uiTransform={{ display: userId ? 'flex' : 'none', width: '100%', height: '100%' }}
				uiBackground={{ textureMode: 'stretch', avatarTexture: { userId: userId ?? '' }, color: props.tint }}
			/>
		</UiEntity>
	)
}
