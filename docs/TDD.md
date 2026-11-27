# Office Apocalypse â€” Technical Development Plan

**Status:** Implementation plan derived from [`GDD.md`](GDD.md) (v0.1). This document is a handoff for contributors and AI agents; it does not supersede the GDD.

## 1. Purpose and scope

Build the GDD's cooperative office-printer encounter as an SDK7 scene. Work in small, reviewable increments, proving platform-dependent mechanics before building content around them. The first target is a reliable playable loop; secondary features can follow once that loop works.

### Phase 0 inventory (2026-11-25)

- Creator Hub reports scene **Boss Fight**, one parcel (`0,0`), base `0,0`, default spawn `SpawnArea1` (range `x/z: 0â€“3`, `y: 0`), camera target `(8,1,8)`, SDK runtime 7, and `@dcl/sdk` / `@dcl/js-runtime` set to `latest`.
- The live Creator Hub scene currently has **zero authored entities**. There are no existing scene entity names, parent groups, or asset conventions to preserve yet.
- `src/index.ts` is the SDK template: it exports `main()`, imports `engine`, and has no gameplay systems. Its `setupUi()` call is commented out. `src/ui/index.tsx` is the generated React-ECS UI entry point and currently renders an empty root.
- No additional gameplay modules exist under `src/`. Keep the existing UI entry point generated/editor-managed; put future UI components in their own files under `src/ui/` and render them from that entry point as appropriate.
- Phase 0 is complete as an inventory only. No scene graph, metadata, or source code was changed.
- **Layout update:** The owner later requested nine times the area. Creator Hub settings now define a 3Ã—3 layout: nine adjacent parcels from `(0,0)` through `(2,2)`, giving a 48Ã—48 m local scene area. Base remains `(0,0)`; the preview spawn is now centered in the arena around `(24,24)` for the rotating-floor prototype, with camera target `(24,1,24)`. The live scene graph still has no authored entities; the code's cyan printer proxy is centered at `(24,24)`.

### Proposed authored entity naming convention

Since the scene is empty, use stable, descriptive PascalCase names for authored entities, with a common prefix for repeated gameplay groups. Suggested examples: `Arena_Floor`, `Arena_Boss_Printer`, `Arena_Spawn_01`, `Arena_Pickup_01`, `Arena_Panel_01`, `Arena_Bin_01`, `Arena_FireWall_01`, `Lobby_ParticipationTerminal`. For repeated objects, use zero-padded numbers. Treat these as a proposal for upcoming scene authoring, not existing names or a GDD design decision. Code should resolve exact stable authored identifiers once and cache entity references.

### Proposed source layout

Retain `src/index.ts` and `src/ui/index.tsx`. Add modules only when the corresponding phase starts: `src/config/` for tuning, `src/game/` for encounter state/transitions, `src/systems/` for runtime behavior, and separate component files under `src/ui/`. Avoid creating empty directories or scaffolding ahead of implementation.

### Source of truth

- The GDD records player-facing intent and design decisions. A value labelled provisional or TBD must stay configurable and must not be presented as settled.
- This TDD records implementation sequencing and technical boundaries. Update it when a prototype changes the feasible approach.
- Creator Hub owns the scene graph and metadata. Never edit `assets/scene/main.composite`, `main.crdt`, or `scene.json` on disk. Use Creator Hub scene tools for static entities and metadata.
- Code lives under `src/`; `src/index.ts` must continue exporting `main()` and register systems from within `main()`.
- `bin/` is generated output. Do not edit it.

## 2. Technical direction

Use authored scene entities for static office geometry, printer, supplies, cover, panels, and lobby props. Runtime code should find and operate on those authored entities by stable names/tags, rather than recreating static scenery. Spawn transient gameplay objects (paper projectiles, hit effects, emergency drops) from code only when needed.

Keep gameplay rules independent of presentation. The encounter model should own phase, stage, timer, jam progress, active attack, panel progress, and reset state. Separate modules should handle input/aiming, combat, hazards, player state, HUD, lobby flow, and presentation. Keep tuning values in one configuration module so provisional GDD values can be adjusted without hunting through systems.

### Player input restrictions

The GDD forbids jumping (section 4.1). Enforce it with the SDK7 `InputModifier` component on `engine.PlayerEntity`, set once from `main()` (or the module it initializes):

```ts
import { engine, InputModifier } from '@dcl/sdk/ecs'

InputModifier.createOrReplace(engine.PlayerEntity, {
  mode: InputModifier.Mode.Standard({ disableJump: true })
})
```

- Disable only jump. Leave walk, jog and run enabled until the constant-speed rule (no sprint) is implemented and tested, then decide whether `disableRun` is needed.
- `InputModifier` only affects the local player, and only while they are inside the scene's parcels. Every client applies it to itself; it is not a synchronized or server-enforced rule.
- Support depends on the Explorer. Verify in the target desktop and mobile Explorers that Space no longer jumps before relying on it; do not treat a passing type check as proof. If an Explorer ignores it, record that here, and make sure no route or cover layout can be exploited by jumping.
- Do not clear the modifier on reset or between stages. If a future cutscene or respawn flow replaces it, the replacement must keep `disableJump: true`.

### Multiplayer Server and SDK branch

**Confirmed technical direction:** Use the Decentraland auth branch for multiplayer. Pin both SDK packages to the same auth-branch build so routine dependency updates cannot move the project back to a non-multiplayer branch. Do not use `latest`, `next`, or a version range for these packages.

```json
{
  "@dcl/js-runtime": "7.32.1-41691874543.commit-3063788",
  "@dcl/sdk": "7.32.1-41691874543.commit-3063788"
}
```

The project manifest must keep these exact pins. Prototype the Multiplayer Server integration with two clients before building the full encounter, including shared encounter transitions, timer and jam progress, single-claim pickups, panel activation, attack timing, disconnects, and spectators. Record any branch-specific constraints discovered during the prototype here.

## 3. Ordered development plan

### Phase 0 â€” Project and scene inventory

1. Inspect the current Creator Hub scene, project dependencies, `src/index.ts`, and UI entry point. Record existing authored entities and naming conventions before modifying anything.
2. Agree on stable names/tags for arena, boss, lobby, spawn points, panels, pickups, bins, and rotating assemblies. Keep the scene graph edits in Creator Hub.
3. Establish a small module layout under `src/` (suggested: `game/`, `systems/`, `ui/`, `config/`) without moving existing code unnecessarily.
4. Record SDK and platform constraints discovered during prototypes here; do not assume an API works in the Explorer merely because it type-checks.

**Exit:** Contributors can identify authored gameplay entities and know where their behavior belongs.

### Phase 1 â€” Risk prototypes (do these before full encounter implementation)

Run each as a small isolated scene/code experiment and record outcome, limitations, and chosen follow-up.

1. **Input, aiming, projectile:** Move/aim with the intended angled camera, map pointer position to a floor target, throw a visible arc, and confirm predictable landing and cooldown. Check cursor behavior and camera limitations in the target Explorer.
2. **Camera:** Prototype player-follow framing that keeps the player readable and printer partly visible. Confirm whether SDK camera controls can meet the GDD framing; otherwise record the closest shippable camera behavior.
3. **Rotating assembly:** Rotate a test floor and separate fire-wall assembly. Verify what happens to the live player avatar, movement direction, furniture collision, and position when the floor turns. Test rotation in both directions and at both stage speeds.
4. **Hazard collision:** Confirm dependable collision/damage against rotating walls and cover. Verify obstacle blocking for paper spray and that staples/toner can ignore cover as designed.
5. **Multiplayer Server sync:** Using the pinned auth-branch packages, test encounter start, one shared timer and jam meter, single-claim pickup behavior, panel activation, attack telegraphs, disconnect, and late spectator with two clients. Record synchronization behavior and any race conditions.
6. **Lobby deployment/return:** Test participant enrollment, coordinated start, arena deployment, spectator separation, and return to the lounge. Confirm what can be done consistently across clients.

**Gate:** Do not implement the full rotating combat or lobby flow until their prototypes establish a workable approach. For any prototype that exposes a missing or broken SDK behavior requiring a workaround, use the project's SDK issue reporting guidance before adopting that workaround.

#### Phase 1 progress log (2026-11-25)

- **Project baseline:** SDK command bundling and TypeScript checking succeeded (`sdk-commands build`, SDK Commands 7.33.0). The standard `npm run build` entry could not run because this machine's Creator Hub `npm` wrapper points to a missing bundled npm installation; calling `node_modules/.bin/sdk-commands.cmd build` directly succeeded. This is an environment issue, not a scene-code failure.
- **Explorer availability:** `launch_preview` returned that its MCP server did not answer (`fetch failed`); `preview_status` then reported no preview running. Therefore no in-world controls, movement, collision, camera, or two-client behavior has been observed yet. Do not treat the remaining prototypes as passed.
- **Input/aim implementation lead:** SDK guidance exposes `PrimaryPointerInfo.worldRayDirection` for the cursor ray and a raycast path for locating the floor. Pointer screen coordinates alone are not world aim. Desktop clicks also need a pointer-lock/UI gate. These are implementation leads only; actual aim accuracy and arc readability still require Explorer testing.
- **Camera implementation lead:** SDK guidance supports `VirtualCamera` and a camera target entity. A player-follow camera is technically plausible, but keeping both avatar and printer framed at the intended angle remains unverified.
- **Rotating-floor risk:** SDK guidance states the local avatar's `Transform` is engine-controlled and writes to it do nothing. Physics APIs provide forces/knockback, not a documented direct avatar-rotation/carry operation. Consequently, rotating the floor and assuming it carries avatars is not established; this is the highest-risk prototype and needs an in-world test before choosing a workaround.
- **Multiplayer risk:** `syncEntity` can replicate persistent shared state, but it uses CRDT last-write-wins behavior; simultaneous pickup or panel claims have no atomic arbitration guarantee in the documented serverless approach. A two-client test is needed to decide whether peer-to-peer sync can meet encounter needs. No Multiplayer Server was added or selected.
- **Current phase status:** Phase 1's single-client risk prototypes have been owner-reviewed sufficiently to begin Phase 2. Mouse aim/projectile behavior and camera framing have been observed by the owner; floor carry and checkerboard visibility are owner-approved. Basic rotating-wall blocking, local contact detection with a 50-point prototype health decrement, and desk cover/projectile collision have been observed in Explorer. Multiplayer sync and lobby deployment/return remain deferred; player-health integration, repeated wall hits, and death/respawn are not implemented by these tests.
- **Mouse-aim prototype result:** `src/systems/aimPrototype.ts` displays a yellow cursor marker and throws a white sphere along a visible arc. The owner confirmed that the marker follows the cursor and the projectile travels to the marker's position when thrown. This validates the basic input/arc feel only; it does not test perspective accuracy, cover collision, boss hits, or ammunition rules.
- **First owner observation and correction:** Owner reported that the marker stayed still and clicks produced no visible shot. Code review found both marker updates and click handling depended on a valid downward camera ray, and the click path used global input polling even though the blank scene has no floor entity to receive a pointer event. The prototype now reads root-level pointer events so empty-ground clicks are detected, fires toward the last valid target (or the center fallback), and logs camera/ray values every two seconds. Build/type check passes after this change; re-test in Explorer is pending.
- **Second owner observation and correction:** Owner confirmed the projectile arc is visible but the marker remains stationary. The prototype now maps desktop cursor screen coordinates onto the 16 m test area as an approximate fallback, then uses the camera world ray when it yields a valid ground intersection. This should make the marker respond while we isolate the ray issue. Build/type check passes; visual retest is pending. The screen mapping is a temporary responsiveness check, not a final perspective-accurate aim solution.
- **Third owner observation and correction:** Owner again confirmed the marker is stationary. Source inspection found `PrimaryPointerInfo` was being read from an object cached once at startup. It is now fetched inside the per-frame system, matching the SDK's input-reading pattern so the latest cursor coordinates and ray are used. Build/type check passes; visual retest is pending.
- **Camera prototype result:** `src/systems/cameraPrototype.ts` activates an angled `VirtualCamera`, follows a focus point midway between the player and arena center, and adds a temporary cyan printer proxy at the center. The owner confirmed the framing works and requested a little more zoom out; the camera distance and bounds were adjusted, with that latest zoom awaiting review.
- **Nine-parcel adjustment:** On the owner's request, the live layout was expanded from one parcel to a contiguous 3Ã—3 layout. Aim bounds now cover `0.5â€“47.5 m`, aim fallback and camera target/proxy center are `(24,24)`, and camera zoom grows with player-to-center distance. For the rotating-floor test, the preview spawn is now centered in a `21â€“27 m` range on both horizontal axes. Live scene metrics show zero authored entities and no out-of-bounds entities; SDK build/type check passes.
- **Rotating-assembly prototype prepared:** `src/systems/rotationPrototype.ts` creates a temporary collidable disk centered at `(24,24)`, four cyan floor markers moving counter-clockwise, and three collidable red bars rotating clockwise. The floor turns slowly while fire bars turn independently. SDK build/type check passes; runtime collision and avatar carrying remain unverified. Test by walking near a cyan marker, releasing movement for several seconds, and observing whether the marker stays beside the avatar or moves away; also watch the fire bars to confirm their opposite rotation. The bars currently block movement only; no damage behavior is included.
- **Owner rotation observation and correction:** Owner reported the floor markers turn counter-clockwise, the bars clockwise, but the avatar turns clockwise and stutters on the floor. Inspection found the floor collider's Euler yaw used the opposite sign from the marker's X/Z orbit. Corrected the collider yaw to match the counter-clockwise marker direction. This is a scene-code sign error, not yet evidence of an SDK defect; avatar carrying and the stutter need another in-world check after reload.
- **Follow-up rotation observation:** Owner confirmed the yaw correction fixed direction, but the avatar still stutters and moves slower than the cyan markers. A generic report for rotating-collider avatar carry stutter was queued with the owner's consent. The prototype now keeps the collider stationary and applies a continuous tangential force to the local player while over the arena; this is an experimental workaround and still needs an in-world speed/stability check.
- **Carry-force tuning:** Owner reports the stationary-floor approach stopped stuttering, but avatar speed remains below the cyan markers. Doubled the tangential force magnitude from 4.5 to 9 while leaving the marker speed unchanged; the next Explorer check should compare pace and confirm this stronger force remains controllable.
- **Carry-force retest:** Owner reports the avatar remained too slow at force 9. Raised it to 18, which was closer; the owner requested 20 to close the remaining speed gap. Marker speed remains unchanged; confirm pace and control in Explorer.
- **Isolated carry test:** At the owner's request, removed the three rotating red walls from the temporary prototype while leaving the floor, cyan markers, and force-based carry in place.
- **Carry-force adjustment:** Owner requested a one-point increase; set the tangential force magnitude from 20 to 21.
- **Carry-force refinement:** Owner requested reducing the force by 0.5; set it from 21 to 20.5.
- **Radial-drift observation:** Owner reports that while standing at the cyan marker, the avatar slowly slides outward. Added a damped radial correction toward the marker ring (radius 18 m) alongside the tangential carry. This control tuning needs another in-world check for ring-keeping and oscillation.
- **Carry-force refinement:** Owner confirms the avatar now stays on the ring and requested a 0.25 reduction; changed tangential force from 20.5 to 20.25, leaving radial correction unchanged.
- **Ring-speed feedback:** Owner says the ring's current spin is too fast. The markers currently rotate at 0.18 rad/s on an 18 m radius, while tangential carry force is 20.25. Recommend tuning the marker rate now, before restoring hazards, so the isolated movement test can establish a comfortable speed and matching carry.
- **Ring-speed adjustment:** Owner requested reducing ring turn speed by one third. Set angular speed to 0.12 rad/s (from 0.18); left carry force at 20.25 pending a retest against the slower markers.
- **Fire-wall test restored:** Owner requested restoring the walls, matching the ring's 0.12 rad/s angular speed in the opposite direction. Re-added three collidable red bars at radius 12; verify collision and clockwise motion in Explorer.
- **Fire-wall collision result:** Owner confirms the rotating walls successfully stop the player. This validates player blocking for the current prototype; projectile interactions with cover remain untested.
- **Cover collision prototype:** Added a Creator Hub Wooden Office Desk at `(24,0,30)` between the printer proxy and a test destination at `(24,0.55,38)`. Confirmed its GLB has a `Desk_Collider` mesh and the existing `GltfContainer` mask includes `CL_PHYSICS`. In the runtime Local Tools console, observed `Paper spray BLOCKED by the desk`, `Staples passed through the desk`, and `Toner passed through the desk`. These visual behavior probes do not apply damage or implement the full fan/wave patterns. Creator Hub's preview MCP endpoint still reports `fetch failed`; runtime verification was completed by reading the Explorer console directly.
- **Carry matched to ring-speed change:** Owner says 0.12 rad/s feels good and asked to retune carry to it. Scaled the empirically tuned 20.25 force from the old 0.18 rad/s reference by the speed ratio (0.12 / 0.18), giving 13.5. This is a proportional trial value, not a universal force-to-speed conversion; verify the avatar's pace in Explorer.
- **Carry-force trim:** Owner requested reducing the scaled carry force by 0.2; added a -0.2 trim, setting the current force to 13.3 while preserving the speed-ratio formula.
- **Radius-scaled carry:** Owner observed that the avatar was being carried too far relative to the cyan markers when closer to the center. Scaled tangential force by `playerRadius / MARKER_RADIUS`, keeping the tuned 13.3 force at the marker radius (18 m) and proportionally reducing it inward. This makes linear carry speed follow the rotating surface's radius; recheck in Explorer before moving on to the cover-collision test.
- **Radial test correction:** Owner reports the radius-scaled change did not appear to work and the avatar is pulled toward 18 m when outside that radius. Removed the spring-to-18 m term; retain radial velocity damping only. Added cyan marker sets at 6, 12, 18, and 21 m to compare carry at multiple radii, and removed the rotating walls from the temporary prototype. Retest the carry at each marker set before resuming the cover-collision test.
- **Marker-radius hold (superseded):** Owner then observed the avatar slowly drifting outward while unattended. A first correction targeted the nearest cyan marker radius (6, 12, 18, or 21 m), but this could attract the avatar toward another band based on proximity. Replaced below with a player-steered radius anchor.
- **Test-floor visibility:** Owner requested a black-and-white checkerboard so ring positions are easier to see. Added a 16Ã—16 checker image as an albedo/emissive texture on a render-only floor layer, rotating at the cyan markers' angular speed while the collision surface stays fixed; confirm appearance in Explorer.
- **Owner camera feedback:** Owner confirmed the player/center-target view works and requested a little more zoom out. Updated the camera distance/height offsets and corrected its horizontal clamp to the full 3Ã—3 area (`0.5â€“47.5 m`); the prior clamp still used the 1-parcel maximum. Allow the preview to hot-reload and confirm the framing remains comfortable.

### Phase 2 â€” Playable single-client combat slice

1. Implement an encounter state model and a single update loop with explicit states: lobby/ready, countdown, stage, activation, victory, failure, reset. Make transitions idempotent so duplicate events cannot start a stage twice.
2. Implement player health, respawn delay/invulnerability, ammunition capacity, pickup collection (three rounds per bundle, cap five), throw cooldown, projectile travel, boss hit detection, and jam progress.
3. Implement the shared timer and stage thresholds. Jam progress carries through all stages. Disable boss damage during activation phases.
4. Add the printer telegraph/recovery scheduler, initially with Paper Spray and Staple Burst; then Toner Blast in Stage 2. Attacks must not overlap in the initial build.
5. Add readable HUD: jam meter, countdown, health, ammunition, and stage/activation feedback. Keep attack warnings on the printer itself as specified.
6. Implement victory, failure, and a complete reset. Verify every mutable value returns to its initial condition.

**Exit:** One player can finish or fail one complete encounter loop locally, with all progression and reset paths working.

#### Phase 2 progress log

- Owner chose to defer Multiplayer Server enablement and continue with the local combat slice. Keep its state model isolated from networking so it can later be moved behind the selected server architecture.
- Extended the local controller with a three-second countdown, shared timer, stage thresholds, jam carry, health, ammo, throw cooldown, damage/invulnerability/respawn state, ammo bundle collection, and reset state. Kept the five-minute timer, 0.4-second cooldown, and 10% jam per hit configurable; the latter two remain provisional.
- Connected the aim prototype to this model: the first click starts the countdown, throws spend ammo, an impact near the red printer proxy adds jam, and clicks during activation advance the stage. Added a green local ammo bundle and routed rotating-wall contact damage into encounter health.
- This is an in-progress combat slice, not the Phase 2 exit: it has no HUD, printer attack scheduler/telegraphs, panel activation, or owner-played end-to-end/reset pass yet. Multiplayer Server setup and synchronization remain deferred by the owner.

### Phase 3 â€” Encounter hazards and activation

1. Add three panels at distinct bottlenecks, activated by entering their trigger areas. Track required count from the starting participant count (1 / 2 / 3 for 1 / 2 / 3+ players); never require simultaneous players.
2. Add Stage 2 floor and fire-wall assemblies using the behavior validated in Phase 1. Stop both during activation phases.
3. Add bin ignition when a wall passes and contact damage only; bins remain lit, fire does not spread, and there is no floor damage.
4. Add Stage 2 paper-ream obstacles only after their effects on navigation and collision are checked. Keep their placement and behavior data-driven.
5. Increase the existing rotation and attack pressure in Stage 3; avoid introducing a new mechanic until this escalation is readable and fair.

**Exit:** The three stages, two transitions, rotation, hazards, and activation can be played end to end.

### Phase 4 â€” Multiplayer, lobby, and spectators

1. Implement opt-in/withdrawal at the participation terminal and the pre-start countdown. Cancel the countdown if no participants remain; lock the participant list at start.
2. Use the Multiplayer Server integration on the pinned auth branch to synchronize a single encounter timeline, attack choices, jam progress, pickups, panel progress, and results. Ensure a pickup or panel cannot be credited twice.
3. Deploy participants evenly to safe positions; keep spectators in the lounge and hide combat HUD/controls from them.
4. Handle disconnects according to the GDD: do not pause, do not permit rejoin, and preserve starting-count scaling. Reconnecting players return as spectators.
5. Return all participants together after victory/failure and reset the encounter for the next opt-in.

**Exit:** Two or more clients observe consistent phase/timer/results, and spectator and disconnect behavior is coherent.

### Phase 5 â€” Content, feedback, and polish

1. Complete readable office dressing and the Executive Lounge layout, keeping arena routes and cover clear. Preserve the central glass viewing strip and solid conference-room sides from the GDD.
2. Add printer face/error states, mechanical feedback, attack telegraphs, hit feedback, and stage escalation.
3. Add sound and music layers, emergency paper drops with visible safe landing markers, awards, and humorous lobby signage.
4. Tune the countdown, hit contribution, burning bonus, cooldown, damage, drop cadence, and activation timeout through play. Keep unresolved choices labelled provisional until decided.
5. Check scene budgets and performance on desktop and mobile; simplify geometry/effects where needed without sacrificing attack readability.

**Exit:** MVP priorities are complete, remaining secondary features are explicitly listed, and performance/readability issues have owners.

## 4. Suggested code ownership boundaries

These are logical responsibilities, not a requirement to create every file up front.

| Area | Responsibility |
| --- | --- |
| `src/index.ts` | Export `main()`, initialize modules, register systems inside `main()` |
| `src/config/` | Tunable values, stage definitions, attack patterns |
| `src/game/` | Encounter state, transitions, reset, shared rules |
| `src/systems/` | Input, combat, pickups, attacks, hazards, lobby/deployment |
| `src/ui/` | HUD, participation and result screens |
| Creator Hub scene | Static models, layout, colliders, trigger areas, authored identifiers |

Prefer small modules with clear inputs over a monolithic `index.ts`. Avoid per-frame scans of all entities; cache entity references and use timers/state transitions for infrequent work.

## 5. Acceptance checklist for the MVP

- A participant can opt in; spectators can remain in the lounge.
- Countdown starts with at least one participant and is cancelled when all withdraw.
- Players collect paper up to five, throw one per click, and shots affect jam progress only on boss hit.
- Timer and jam progress persist across all stages and activation phases.
- Stage 1 attacks, Stage 2 toner/rotation, Stage 3 escalation, and both panel transitions work.
- Players cannot jump anywhere in the scene, verified in the target Explorers.
- Player health, knockout, respawn, and short invulnerability work; the fire wall applies the GDD's confirmed 50 HP hit.
- Win/loss outcomes stop attacks, show the correct result, return participants, and reset all encounter state.
- Multiplayer clients agree on phase, timer, jam meter, pickups, panels, and outcome; spectators receive no combat HUD.
- Scene remains within Decentraland limits and retains a usable route through cover on desktop and mobile.

## 6. Open decisions to preserve

Do not silently resolve these while implementing. Keep them configurable or seek a design decision when it blocks a concrete build step.

- Exact Multiplayer Server synchronization behavior and any branch-specific constraints, to be resolved by the two-client prototype; the auth-branch package choice is confirmed above.
- Maximum players and exact difficulty scaling.
- Countdown target (five minutes is an initial target), attack damages, jam per hit/burning bonus, throw cooldown, and burning-bin damage.
- Activation timeout, emergency supply cadence, paper-ream placement/behavior, and precise Stage 3 attack pattern.
- Camera framing quality and exact rotating-floor interaction, subject to prototype results.
- Awards/near-dodge tracking if it threatens MVP reliability.

## 7. Contributor handoff

Before taking a task, read this TDD and the relevant GDD sections. Check current source and live Creator Hub state first. Keep each change within its phase, update this plan with prototype findings, and report what was implemented plus what remains unverified. Never alter editor-owned scene files directly.
- **Fire-wall contact damage prototype:** Restored three clockwise-rotating red bars at radius 12, opposite the counter-clockwise floor markers. Explorer Local Tools console recorded `Fire wall test hit: 50 damage (100 -> 50/100 HP)` after contact, with `ERRORS (0)`. The bars now have no physical collider, while separate local-player triggers preserve damage contact. The 100 HP value is a local test variable only: it is not connected to a real player-health system or HUD, and repeated hits/death/respawn behavior remain untested. The earlier desk-cover probe also confirmed paper spray is blocked while staples and toner pass through.
- **Radius hold correction:** Owner clarified that the player should stay at the radius they deliberately choose and must not be attracted to a marker band by proximity. The prototype tracks the current radius while a movement input is held, then damps radial drift around that chosen radius after input is released. Owner reports this now seems to work. This is a radius hold (the conveyor still carries the player tangentially), not a fixed world-space point.
- **Multiplayer Server choice and setup blocker:** Owner selected the Multiplayer Server path for the next two-client prototype. This Creator Hub build's Scene Settings panel exposes restrictions, terrain, and skybox but no Advanced/Enable Multiplayer Server control. The project remains on stable SDK dependencies; neither dependencies nor editor-owned scene metadata were changed. The missing-control limitation was queued to the SDK team (creator-hub-multiplayer-server-toggle-missing). Resume after the Hub control is available, or switch to serverless peer-to-peer if the owner prefers.



