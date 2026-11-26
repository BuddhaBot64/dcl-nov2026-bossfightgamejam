import { isServer } from '@dcl/sdk/network'
import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'
import { setupLobbyPrototype } from './systems/lobbyPrototype'
import { setupHeartbeatWatcher, setupServerHeartbeat } from './shared/serverHeartbeat'

export function main() {
    // With the Multiplayer Server enabled, main() also runs on the headless
    // server. It has no player or rendering, so it only runs server code.
    if (isServer()) {
        setupServerHeartbeat()
        return
    }

    // Temporary Phase 1 experiments. Remove after recording their results.
    setupCameraPrototype()
    setupAimPrototype()
    // Cover test must find the authored desk before the rotation test spawns
    // its own riding desk with the same model.
    setupHazardCollisionPrototype()
    setupRotationPrototype()
    setupLobbyPrototype()
    setupHeartbeatWatcher()
}
