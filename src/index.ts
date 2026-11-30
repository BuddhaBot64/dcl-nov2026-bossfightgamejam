import { isServer } from '@dcl/sdk/network'
// Shared components and messages must be defined at module load on both sides.
import './shared/encounterSchemas'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupLounge } from './systems/lounge'
import { setupStrayPlayers } from './systems/strayPlayers'
import { setupHeartbeatWatcher, setupServerHeartbeat } from './shared/serverHeartbeat'
import { setupEncounterServer } from './server/encounterServer'
import { setupCombatServer } from './server/combatServer'
import { setupStatsServer } from './server/statsServer'
import { setupHealthServer } from './server/healthServer'
import { setupAttackServer } from './server/attackServer'
import { setupBasketServer } from './server/basketServer'
import { setupPlayerPositions } from './server/playerPositions'
import { setupEncounterClient } from './systems/encounterClient'
import { setupPrinterMood } from './systems/printerMood'
import { setupPrinterDefeat } from './systems/printerDefeat'
import { setupVictoryEmote } from './systems/victoryEmote'
import { setupVictoryEffects } from './systems/victoryEffects'
import { setupFireEffects } from './systems/fireEffects'
import { setupThrowing } from './systems/throwing'
import { reportDamage, setupHealth } from './systems/health'
import { setupHitBlink } from './systems/hitBlink'
import { setupAttacks } from './systems/attacks'
import { setupResults } from './systems/results'
import { setupHudDriver } from './hud-driver'
import { setupUi } from './ui'
import { setupCrosshair } from './ui/crosshair'
import { setupAudio } from './systems/audio'
import { setupSceneLighting } from './systems/sceneLighting'

export function main() {
    // With the Multiplayer Server enabled, main() also runs on the headless
    // server. It has no player or rendering, so it only runs server code.
    if (isServer()) {
        setupServerHeartbeat()
        setupPlayerPositions()
        setupStatsServer()
        setupHealthServer()
        const combat = setupCombatServer()
        setupEncounterServer({ consumeThrowForHit: combat.consumeThrowForHit })
        setupAttackServer()
        setupBasketServer()
        return
    }

    // Phase 2: encounter (server-authoritative), throwing and HUD.
    setupSceneLighting()
    setupHeartbeatWatcher()
    setupEncounterClient()
    setupAudio()
    setupThrowing()
    setupFireEffects()
    setupPrinterMood()
    setupPrinterDefeat()
    setupVictoryEffects()
    setupVictoryEmote()
    setupHealth()
    setupHitBlink()
    setupAttacks()
    setupResults()
    setupHudDriver()
    setupUi()
    setupCrosshair()

    // Phase 1 prototypes still used for camera, rotating floor/walls and lobby.
    setupCameraPrototype()
    setupRotationPrototype(() => reportDamage('fireWall'))
    setupLounge()
    setupStrayPlayers()
}
