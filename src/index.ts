import { isServer } from '@dcl/sdk/network'
// Shared components and messages must be defined at module load on both sides.
import './shared/syncTestSchemas'
import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'
import { setupLobbyPrototype } from './systems/lobbyPrototype'
import { setupHeartbeatWatcher, setupServerHeartbeat } from './shared/serverHeartbeat'
import { setupSyncTestServer } from './server/syncTestServer'
import { setupSyncTestClient } from './systems/syncTestClient'

export function main() {
    // With the Multiplayer Server enabled, main() also runs on the headless
    // server. It has no player or rendering, so it only runs server code.
    if (isServer()) {
        setupServerHeartbeat()
        setupSyncTestServer()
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
    setupSyncTestClient()
}
