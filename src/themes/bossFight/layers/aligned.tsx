import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'


/**
 * Fixed-width slot that positions its (content-sized) child with flexbox.
 * Kit `Text` boxes shrink to their content in the explorer, so `textAlign`
 * alone can't centre or right-align them — this does.
 */
export function Aligned(props: {
	width   : number
	align   : 'left' | 'center' | 'right'
	children?: ReactEcs.JSX.Element | ReactEcs.JSX.Element[]
}) {
	const justify = props.align === 'left' ? 'flex-start' : props.align === 'right' ? 'flex-end' : 'center'
	return (
		<UiEntity
			uiTransform={{
				width         : props.width,
				flexShrink    : 0,
				flexDirection : 'row',
				justifyContent: justify,
				alignItems    : 'center',
			}}
		>
			{props.children}
		</UiEntity>
	)
}
