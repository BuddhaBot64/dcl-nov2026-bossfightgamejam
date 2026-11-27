import { isServer } from '@dcl/sdk/network'
// Shared components and messages must be defined at module load on both sides.
import './shared/encounterSchemas'
import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'
import { setupLobbyPrototype } from './systems/lobbyPrototype'
import { setupHeartbeatWatcher, setupServerHeartbeat } from './shared/serverHeartbeat'
import { setupEncounterServer } from './server/encounterServer'
import { setupEncounterClient } from './systems/encounterClient'
import { setupHudDriver } from './hud-driver'
import { setupUi } from './ui'

export function main() {
    // With the Multiplayer Server enabled, main() also runs on the headless
    // server. It has no player or rendering, so it only runs server code.
    if (isServer()) {
        setupServerHeartbeat()
        setupEncounterServer()
        return
    }

    // Phase 2: encounter (server-authoritative) and HUD.
    setupHeartbeatWatcher()
    setupEncounterClient()
    setupHudDriver()
    setupUi()

    // Phase 1 prototypes still used for movement, camera and hazards.
    setupCameraPrototype()
    setupAimPrototype()
    // Cover test must find the authored desk before the rotation test spawns
    // its own riding desk with the same model.
    setupHazardCollisionPrototype()
    setupRotationPrototype()
    setupLobbyPrototype()
}
