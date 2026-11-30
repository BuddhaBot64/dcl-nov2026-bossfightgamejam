import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

import { Layer, ZoneType } from '@stom66/dcl-ui-component-kit'

import { closeResults } from '../../../systems/results'
import { hudState, ResultsView } from '../../../ui/hudState'
import { Canvas, Caption, hudScale, INK, RED, Sprite } from './hudParts'


const GREY = Color4.fromHexString('#4a463fff')
const PALE = Color4.fromHexString('#6f6a60ff')
const LEFT = 110
const RIGHT = 810

/** Kept so the page still has its text while it slides away. */
let last: ResultsView | null = null


// MARK: Rule
function Rule(props: { k: number; top: number; thick: number; key?: string }) {
	const { k } = props
	return (
		<UiEntity
			uiTransform={{ positionType: 'absolute', position: { left: LEFT * k, top: props.top * k }, width: (RIGHT - LEFT) * k, height: props.thick * k }}
			uiBackground={{ color: INK }}
		/>
	)
}


// MARK: Row
/** A printed line: what it is on the left, the number on the right. */
function Row(props: { k: number; top: number; label: string; note: string; value: string; key?: string }) {
	const { k, top } = props
	return (
		<Canvas k={k} width={RIGHT - LEFT} height={46} left={LEFT} top={top}>
			<Caption k={k} value={props.label} left={0} top={0} width={420} height={46} size={28} align="middle-left" />
			<Caption k={k} value={props.note} left={376} top={0} width={194} height={46} size={22} color={PALE} align="middle-right" />
			<Caption k={k} value={props.value} left={580} top={0} width={120} height={46} size={34} align="middle-right" />
		</Canvas>
	)
}


// MARK: ResultsLayer
/** Performance review after the fight: the time first, then the rank and what it was made of. Click to close. */
export class ResultsLayer extends Layer {
	constructor() {
		super({
			id         : 'bossFight-results',
			zone       : ZoneType.Default,
			canBeHidden: true,
			startHidden: true,
			showFrom   : 'top',
		})
	}

	protected body() {
		const k = hudScale(1, 0.92)
		if (hudState.results) last = hudState.results
		const r = last
		if (!r) return null

		return (
			<UiEntity uiTransform={{ flexShrink: 0 }} onMouseDown={closeResults}>
				<Canvas k={k} width={920} height={690}>
					<Sprite k={k} name="report" left={0} top={0} />
					<Caption k={k} value="PERFORMANCE REVIEW" left={LEFT} top={84} width={RIGHT - LEFT} height={30} size={18} color={GREY} />
					<Rule k={k} top={116} thick={4} />

					<Caption k={k} value={r.won ? 'PRINTER JAMMED IN' : 'TIME RAN OUT'} left={LEFT} top={126} width={440} height={44} size={30} align="middle-left" color={r.won ? INK : RED} />
					<Caption k={k} value={r.time} left={LEFT} top={158} width={470} height={150} size={128} align="middle-left" color={RED} />
					<Caption k={k} value={`FASTEST POSSIBLE  ${r.fastest}`} left={LEFT} top={298} width={470} height={34} size={20} align="middle-left" color={PALE} />

					<Sprite k={k} name={`medal_${r.rank}`} left={590} top={122} scale={0.88} />

					<Rule k={k} top={352} thick={4} />
					<Row k={k} top={358} label="BALLS THROWN" note="" value={r.thrown} />
					<Row k={k} top={402} label="BALLS HIT" note={r.accuracy} value={r.hits} />
					<Row k={k} top={446} label="TIMES KNOCKED OUT" note={r.capped ? 'MAX RANK B' : ''} value={r.knockouts} />
					<Row k={k} top={490} label="DAMAGE TAKEN" note="" value={r.damage} />
					<Rule k={k} top={540} thick={4} />

					<Caption k={k} value={r.remark} left={LEFT} top={548} width={480} height={50} size={26} align="middle-left" color={RED} />
					<Caption k={k} value={`SCORE ${r.score}`} left={590} top={548} width={RIGHT - 590} height={50} size={26} align="middle-right" />
					<Caption k={k} value="CLICK TO CLOSE" left={LEFT} top={604} width={RIGHT - LEFT} height={30} size={16} color={PALE} />
				</Canvas>
			</UiEntity>
		)
	}
}

export const resultsLayer = new ResultsLayer()
