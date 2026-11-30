import { engine } from '@dcl/sdk/ecs'
import type { Layer } from '@stom66/dcl-ui-component-kit'
import { SetupUiComponentKit } from '@stom66/dcl-ui-component-kit'
import { bossFight } from '../themes/bossFight'
import { bannerLayer, doomsdayTimerLayer, jamMeterLayer, playerStatusLayer, resultsLayer } from '../themes/bossFight/layers'
import { hudState } from './hudState'

export function setupUi() {
  // UI Component Kit (DUCK) owns the UI renderer. HUD surfaces are Layers in
  // src/themes/bossFight/layers; their content reads hudState every frame.
  SetupUiComponentKit({
    theme: bossFight.theme,
    layers: bossFight.layers,
    screenInset: 'device'
  })

  // Slide layers in/out only when their visibility flag flips.
  const shown = new Map<Layer, boolean>()
  const sync = (layer: Layer, visible: boolean) => {
    if (shown.get(layer) === visible) return
    shown.set(layer, visible)
    if (visible) layer.show()
    else layer.hide()
  }
  engine.addSystem(() => {
    sync(jamMeterLayer, !hudState.hudHidden)
    sync(doomsdayTimerLayer, !hudState.hudHidden)
    sync(bannerLayer, !hudState.bannerHidden)
    sync(playerStatusLayer, !hudState.healthHidden || !hudState.ammoHidden)
    sync(resultsLayer, hudState.results !== null)
  })
}
