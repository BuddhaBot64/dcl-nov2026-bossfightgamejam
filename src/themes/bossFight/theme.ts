import { Color4 } from '@dcl/sdk/math'
import type { ThemeCustomize } from '@stom66/dcl-ui-component-kit'


// MARK: theme
/**
 * bossFight theme overrides - "office doomsday" palette.
 * Only define values that differ from the UI Component Kit default theme.
 */
export const theme: ThemeCustomize = {
	colors: {
		body   : Color4.create(0.06, 0.03, 0.05, 0.78), // translucent panel fill
		primary: Color4.fromHexString('#ffb347'),       // printer-warning amber
		danger : Color4.fromHexString('#ff3b30'),
		success: Color4.fromHexString('#4ce35a'),
	},
}
