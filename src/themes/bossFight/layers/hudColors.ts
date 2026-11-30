import { Color4 } from '@dcl/sdk/math'

/** Shared HUD tints not covered by theme roles. */
export const HUD = {
	panelDone: Color4.create(0.22, 1, 0.08, 1),  // neon green, matches the lit floor panels
	panelText: Color4.create(0.02, 0.1, 0.02, 1),
}
