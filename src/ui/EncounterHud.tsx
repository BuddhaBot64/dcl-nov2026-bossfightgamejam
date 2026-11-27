/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { useInteraction } from './interaction'

// Encounter HUD (GDD §14). Editable in the Creator Hub UI Designer.
// Every value is written by the driver in src/hud-driver.ts.
export interface State {
  hudHidden: boolean
  jamFill1: number
  jamFill2: number
  jamFill3: number
  jamLabel: string
  stageLabel: string
  timerLabel: string
  timerColor: { r: number; g: number; b: number; a: number }
  bannerHidden: boolean
  bannerText: string
  healthHidden: boolean
  healthFill: number
  healthLabel: string
  ammoHidden: boolean
  ammoLabel: string
}
export const state: State = {
  hudHidden: true,
  jamFill1: 0,
  jamFill2: 0,
  jamFill3: 0,
  jamLabel: 'JAM 0%',
  stageLabel: 'STAGE 1',
  timerLabel: '5:00',
  timerColor: { r: 1, g: 1, b: 1, a: 1 },
  bannerHidden: true,
  bannerText: '',
  healthHidden: true,
  healthFill: 300,
  healthLabel: '100 / 100',
  ammoHidden: true,
  ammoLabel: '5 / 5'
}

export function EncounterHud(props: {}) {
  const jamPanel = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 24, left: 640 },
          width: 640,
          height: 74,
          flexDirection: 'column',
          alignItems: 'center'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hudHidden === true
  )
  const timerPanel = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 24, right: 32 },
          width: 220,
          height: 74,
          borderRadius: 10,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        },
        uiBackground: { color: { r: 0.08, g: 0.02, b: 0.02, a: 0.75 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.hudHidden === true
  )
  const banner = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { top: 300, left: 460 },
          width: 1000,
          height: 110,
          borderRadius: 14,
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0, g: 0, b: 0, a: 0.6 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.bannerHidden === true
  )
  const healthPanel = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { bottom: 40, right: 40 },
          width: 320,
          height: 56,
          flexDirection: 'column',
          justifyContent: 'center'
        }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.healthHidden === true
  )
  const ammoPanel = useInteraction(
    {
      base: {
        uiTransform: {
          positionType: 'absolute',
          position: { bottom: 110, right: 40 },
          width: 200,
          height: 64,
          borderRadius: 10,
          justifyContent: 'center',
          alignItems: 'center'
        },
        uiBackground: { color: { r: 0, g: 0, b: 0, a: 0.6 } }
      },
      active: { uiTransform: { display: 'none' } }
    },
    state.ammoHidden === true
  )
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
      <UiEntity {...jamPanel}>
        <UiEntity uiTransform={{ width: 640, height: 30, flexDirection: 'row', justifyContent: 'space-between' }}>
          <UiEntity uiTransform={{ width: 208, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 0.1, g: 0.1, b: 0.12, a: 0.8 } }}>
            <UiEntity uiTransform={{ width: state.jamFill1, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 0.98, g: 0.95, b: 0.85, a: 1 } }} />
          </UiEntity>
          <UiEntity uiTransform={{ width: 208, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 0.1, g: 0.1, b: 0.12, a: 0.8 } }}>
            <UiEntity uiTransform={{ width: state.jamFill2, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 1, g: 0.8, b: 0.3, a: 1 } }} />
          </UiEntity>
          <UiEntity uiTransform={{ width: 208, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 0.1, g: 0.1, b: 0.12, a: 0.8 } }}>
            <UiEntity uiTransform={{ width: state.jamFill3, height: 30, borderRadius: 6 }} uiBackground={{ color: { r: 1, g: 0.4, b: 0.2, a: 1 } }} />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ width: 640, height: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label value={state.jamLabel} fontSize={22} textAlign="middle-left" color={{ r: 1, g: 1, b: 1, a: 1 }} uiTransform={{ width: 300, height: 36 }} />
          <Label value={state.stageLabel} fontSize={22} textAlign="middle-right" color={{ r: 1, g: 0.85, b: 0.4, a: 1 }} uiTransform={{ width: 300, height: 36 }} />
        </UiEntity>
      </UiEntity>
      <UiEntity {...timerPanel}>
        <Label value="DOOMSDAY" fontSize={16} textAlign="middle-center" color={{ r: 1, g: 0.5, b: 0.4, a: 1 }} uiTransform={{ width: 200, height: 22 }} />
        <Label value={state.timerLabel} fontSize={36} textAlign="middle-center" color={state.timerColor} uiTransform={{ width: 200, height: 44 }} />
      </UiEntity>
      <UiEntity {...banner}>
        <Label value={state.bannerText} fontSize={40} textAlign="middle-center" color={{ r: 1, g: 1, b: 1, a: 1 }} uiTransform={{ width: 980, height: 100 }} />
      </UiEntity>
      <UiEntity {...healthPanel}>
        <UiEntity uiTransform={{ width: 300, height: 22, borderRadius: 6 }} uiBackground={{ color: { r: 0.1, g: 0.1, b: 0.12, a: 0.8 } }}>
          <UiEntity uiTransform={{ width: state.healthFill, height: 22, borderRadius: 6 }} uiBackground={{ color: { r: 0.3, g: 0.9, b: 0.35, a: 1 } }} />
        </UiEntity>
        <Label value={state.healthLabel} fontSize={18} textAlign="middle-right" color={{ r: 1, g: 1, b: 1, a: 1 }} uiTransform={{ width: 300, height: 28 }} />
      </UiEntity>
      <UiEntity {...ammoPanel}>
        <Label value={state.ammoLabel} fontSize={30} textAlign="middle-center" color={{ r: 1, g: 1, b: 1, a: 1 }} uiTransform={{ width: 180, height: 50 }} />
      </UiEntity>
    </UiEntity>
  )
}
