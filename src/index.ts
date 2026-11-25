import { engine } from '@dcl/sdk/ecs'
import { setupAimPrototype } from './systems/aimPrototype'
import { setupCameraPrototype } from './systems/cameraPrototype'
import { setupRotationPrototype } from './systems/rotationPrototype'
import { setupHazardCollisionPrototype } from './systems/hazardCollisionPrototype'
import { createEncounterController, ENCOUNTER_CONFIG } from './game/encounter'
import { Vector3 } from '@dcl/sdk/math'
import { setupAmmoPickup } from './systems/ammoPickup'


export function main() {
    const encounter = createEncounterController()
    engine.addSystem((dt: number) => encounter.update(dt))

    // Temporary Phase 1 experiments. Remove after recording their results.
    setupCameraPrototype()
    setupAimPrototype({
        onFire: () => {
            const state = encounter.snapshot()
            if (state.phase === 'ready') {
                encounter.start()
                console.log('Encounter countdown started. Aim at the central printer proxy and click again after the countdown.')
                return false
            }
            if (state.phase === 'activation') {
                encounter.completeActivation()
                console.log(`Activation complete. Stage ${encounter.snapshot().stage} begins.`)
                return false
            }
            const fired = encounter.trySpendAmmo()
            if (!fired && state.phase === 'stage') {
                if (state.ammo <= 0) console.log('Out of paper. Collect the green bundle in the arena.')
                else if (state.throwCooldownSeconds > 0) return false
            }
            if (fired) console.log(`Paper thrown. Ammo: ${encounter.snapshot().ammo}.`)
            return fired
        },
        onImpact: (target: Vector3) => {
            const state = encounter.snapshot()
            if (state.phase !== 'stage') return
            const dx = target.x - 24
            const dz = target.z - 24
            if (dx * dx + dz * dz > 2.5 * 2.5) return
            if (encounter.addJamProgress(ENCOUNTER_CONFIG.jamPerBossHit)) {
                console.log(`Printer hit: jam ${encounter.snapshot().jamPercent.toFixed(0)}%.`)
            }
        }
    })
    setupRotationPrototype((damage: number) => {
        if (encounter.takeDamage(damage)) {
            console.log(`Encounter health: ${encounter.snapshot().health}/100.`)
        }
    })
    setupAmmoPickup(() => {
        if (!encounter.collectAmmoBundle()) return false
        console.log(`Paper bundle collected. Ammo: ${encounter.snapshot().ammo}.`)
        return true
    })
    setupHazardCollisionPrototype()
}

