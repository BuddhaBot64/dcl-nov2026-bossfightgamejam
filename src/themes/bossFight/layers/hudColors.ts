import { Color4 } from '@dcl/sdk/math'

/** Shared HUD tints not covered by theme roles. */
export const HUD = {
	track      : Color4.create(0.1, 0.1, 0.12, 0.85),
	panelBorder: Color4.create(1, 1, 1, 0.12),
	jam1       : Color4.create(0.98, 0.95, 0.85, 1), // paper white
	jam2       : Color4.create(1, 0.8, 0.3, 1),      // toner amber
	jam3       : Color4.create(1, 0.4, 0.2, 1),      // overheat orange
	stage      : Color4.create(1, 0.85, 0.4, 1),
	doomsday   : Color4.create(1, 0.5, 0.4, 1),
}
