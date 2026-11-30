import type { Layer } from '@stom66/dcl-ui-component-kit'
import { toastHostLayer } from '@stom66/dcl-ui-component-kit'

import { bannerLayer } from './banner.layer'
import { doomsdayTimerLayer } from './doomsdayTimer.layer'
import { jamMeterLayer } from './jamMeter.layer'
import { playerStatusLayer } from './playerStatus.layer'
import { resultsLayer } from './results.layer'

export { bannerLayer, doomsdayTimerLayer, jamMeterLayer, playerStatusLayer, resultsLayer }


/**
 * bossFight layer list (later entries render on top).
 * Keep `toastHostLayer` if you use toasts.
 * `exampleLayer` (./example.layer.tsx) is a reference sample only.
 */
export const layers: Layer[] = [
	jamMeterLayer,
	doomsdayTimerLayer,
	playerStatusLayer,
	bannerLayer,
	resultsLayer,
	toastHostLayer,
]
