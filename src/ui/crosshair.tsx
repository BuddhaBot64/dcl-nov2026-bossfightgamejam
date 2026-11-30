import { engine, PrimaryPointerInfo, Transform, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import ReactEcs, { ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { isOnArenaLevel } from '../shared/arenaHeight'

// Crosshair that follows the mouse cursor in the arena. A scene can't replace
// or hide the system cursor, so this is drawn at its hot spot instead. Nothing
// here has a pointerFilter, so clicks still reach the world.

const ARM_LENGTH = 14
const ARM_WIDTH = 3
const GAP = 8 // from the centre to the start of each arm
const OUTLINE = 1.5
const DOT = 8

const WHITE = Color4.White()
const OUTLINE_COLOR = Color4.create(0, 0, 0, 0.8)
const RED = Color4.create(1, 0.05, 0.05, 1)

/** A box centred (x, y) from the crosshair centre. */
function part(key: string, x: number, y: number, w: number, h: number, color: Color4, borderRadius = 0) {
  return (
    <UiEntity
      key={key}
      uiTransform={{
        positionType: 'absolute',
        position: { left: x - w / 2, top: y - h / 2 },
        width: w,
        height: h,
        borderRadius
      }}
      uiBackground={{ color }}
    />
  )
}

const ARM_CENTRE = GAP + ARM_LENGTH / 2
const ARMS: { x: number; y: number; w: number; h: number }[] = [
  { x: 0, y: -ARM_CENTRE, w: ARM_WIDTH, h: ARM_LENGTH },
  { x: 0, y: ARM_CENTRE, w: ARM_WIDTH, h: ARM_LENGTH },
  { x: -ARM_CENTRE, y: 0, w: ARM_LENGTH, h: ARM_WIDTH },
  { x: ARM_CENTRE, y: 0, w: ARM_LENGTH, h: ARM_WIDTH }
]

function Crosshair() {
  const player = Transform.getOrNull(engine.PlayerEntity)
  if (!player || !isOnArenaLevel(player.position.y) || isMobile()) return null
  const cursor = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.screenCoordinates
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  if (!cursor || !canvas || canvas.width <= 0 || canvas.height <= 0) return null
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        // Percentages, so the UI scale factor doesn't matter.
        position: { left: `${(cursor.x / canvas.width) * 100}%`, top: `${(cursor.y / canvas.height) * 100}%` },
        width: 0,
        height: 0
      }}
    >
      {ARMS.map((a, i) => part(`outline-${i}`, a.x, a.y, a.w + OUTLINE * 2, a.h + OUTLINE * 2, OUTLINE_COLOR))}
      {ARMS.map((a, i) => part(`arm-${i}`, a.x, a.y, a.w, a.h, WHITE))}
      {part('dot-outline', 0, 0, DOT + OUTLINE * 2, DOT + OUTLINE * 2, OUTLINE_COLOR, DOT)}
      {part('dot', 0, 0, DOT, DOT, RED, DOT)}
    </UiEntity>
  )
}

export function setupCrosshair(): void {
  // Own renderer over the whole screen: the HUD's is inset to the safe area.
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), Crosshair, { screenInset: 'none', zIndex: 10 })
}
