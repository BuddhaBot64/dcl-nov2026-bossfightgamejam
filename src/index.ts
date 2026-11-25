import { engine } from '@dcl/sdk/ecs'
import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'


export function main() {
    // Temporary Phase 1 experiments. Remove after recording their results.
    setupCameraPrototype()
    setupAimPrototype()
    setupRotationPrototype()
    setupHazardCollisionPrototype()
}

