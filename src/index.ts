import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'
import { setupLobbyPrototype } from './systems/lobbyPrototype'

export function main() {
    // Temporary Phase 1 experiments. Remove after recording their results.
    setupCameraPrototype()
    setupAimPrototype()
    // Cover test must find the authored desk before the rotation test spawns
    // its own riding desk with the same model.
    setupHazardCollisionPrototype()
    setupRotationPrototype()
    setupLobbyPrototype()
}
