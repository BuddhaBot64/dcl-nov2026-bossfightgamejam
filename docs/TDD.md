# Paper Jam Panic (Working Title) - Technical Development Plan

**Status:** Implementation plan derived from [`GDD.md`](GDD.md) (v0.1). This document is a handoff for contributors and AI agents; it does not supersede the GDD.

## 1. Purpose and scope

Build the GDD's cooperative office-printer encounter as an SDK7 scene. Work in small, reviewable increments, proving platform-dependent mechanics before building content around them. The first target is a reliable playable loop; secondary features can follow once that loop works.

### Phase 0 inventory (2026-11-25)

- Creator Hub reported scene **Boss Fight**, one parcel (`0,0`), base `0,0`, default spawn `SpawnArea1`, camera target `(8,1,8)`, SDK runtime 7. The live scene had **zero authored entities**.
- `src/index.ts` was the SDK template (exports `main()`, no systems). `src/ui/index.tsx` is the generated React-ECS UI entry point and renders an empty root.
- Phase 0 was an inventory only; no scene graph, metadata, or code was changed.

### Current project state (updated 2026-11-26)

- **Layout:** 3×3 parcels, `(0,0)` to `(2,2)`, giving a 48×48 m scene. Base `(0,0)`. Arena centre `(24,24)`. Spawn `LoungeSpawn` is in the greybox lounge (x 20–28, y 12.3, z 44.5–46.5), camera target `(24,0,24)` — changed from the arena centre on 2026-11-26 for the lobby test, per GDD §13.1.
- **SDK:** stable `@dcl/sdk` / `@dcl/js-runtime` **7.34.0** (exact pins). The Multiplayer Server (auth-branch) SDK is **not** installed; see §2.
- **Authored entities:** `Arena_Boss_Printer` and `Arena_Boss_PrinterHead` (Creator Hub). The `Cover Test Desk` was removed on 2026-11-27 when the office maze replaced it. All other geometry is created in code.
- **Build:** `npm run build` fails on this machine because Creator Hub's bundled `npm`/`npx` wrapper points to a missing installation. Run `node_modules/.bin/sdk-commands.cmd build` directly; it succeeds. This is an environment issue, not a code issue.
- **Explorer MCP (cause found 2026-11-26):** Creator Hub launches Explorer with `mcp-port=<random>` as the last deep-link value, Windows appends `/` (`mcp-port=60875/`), parsing fails, and Explorer silently listens on its default `8123` while Creator Hub polls the random port — hence every "fetch failed". **Workaround:** run a local TCP relay from the requested port to `8123` before calling `launch_preview` (a watcher reads the port from the new `Decentraland.exe` command line and starts the relay). With it, `launch_preview`, `get_scene_state` and `get_scene_logs` work. Close any existing Explorer first. Real fix belongs in Creator Hub (put a harmless parameter last in the deep link).

### Proposed authored entity naming convention

Use stable, descriptive PascalCase names for authored entities, with a common prefix for repeated gameplay groups, e.g. `Arena_Floor`, `Arena_Boss_Printer`, `Arena_Spawn_01`, `Arena_Pickup_01`, `Arena_Panel_01`, `Arena_Bin_01`, `Arena_FireWall_01`, `Lobby_ParticipationTerminal`. Use zero-padded numbers for repeats. This is a proposal, not a GDD decision. Code should resolve stable authored identifiers once and cache entity references.

### Source layout

Keep `src/index.ts` and `src/ui/index.tsx`. Add modules only when the corresponding phase starts: `src/config/` for tuning, `src/game/` for encounter state/transitions, `src/systems/` for runtime behaviour, and separate component files under `src/ui/`. Current files:

| File | Purpose |
| --- | --- |
| `src/index.ts` | `main()`; starts the Phase 1 prototypes (no gameplay logic) |
| `src/systems/aimPrototype.ts` | Cursor marker and paper-ball arc |
| `src/systems/cameraPrototype.ts` | Angled follow `VirtualCamera` and cyan printer proxy |
| `src/systems/rotationPrototype.ts` | Floor pivot (checkerboard, cyan markers, riding desk), fire walls, floor-carry controller |
| `src/systems/hazardCollisionPrototype.ts` | Paper/staple/toner cover test against the authored desk |
| `src/systems/lobbyPrototype.ts` | Greybox lounge, participation terminal, synced countdown, deploy/return |

### Source of truth

- The GDD records player-facing intent and design decisions. A value labelled provisional or TBD must stay configurable and must not be presented as settled.
- This TDD records implementation sequencing and technical boundaries. Update it when a prototype changes the feasible approach.
- Creator Hub owns the scene graph and metadata. Never edit `assets/scene/main.composite`, `main.crdt`, or `scene.json` on disk. Use Creator Hub scene tools for static entities and metadata.
- Code lives under `src/`; `src/index.ts` must keep exporting `main()` and register systems inside `main()`.
- `bin/` is generated output. Do not edit it.

## 2. Technical direction

Use authored scene entities for static office geometry, printer, supplies, cover, panels, and lobby props. Runtime code should find and operate on those entities by stable names, rather than recreating static scenery. Spawn transient gameplay objects (paper projectiles, hit effects, emergency drops) from code only when needed.

Keep gameplay rules independent of presentation. The encounter model owns phase, stage, timer, jam progress, active attack, panel progress, and reset state. Separate modules handle input/aiming, combat, hazards, player state, HUD, lobby flow, and presentation. Keep tuning values in one configuration module so provisional GDD values can be adjusted easily.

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

### Multiplayer approach: Multiplayer Server — ENABLED (2026-11-26)

- **Owner choice:** Decentraland's Multiplayer Server (authoritative server) over serverless peer-to-peer sync.
- **How it was enabled without the missing Creator Hub checkbox:** Creator Hub 0.58.0 has no *Enable Multiplayer Server* control, but its code already honours `authoritativeMultiplayer` in `scene.json` (starts/restarts the server, handles server storage on publish). The server SDK was installed with the working system npm (`C:Program Files
odejs
pm.cmd`; Creator Hub's bundled npm is broken on this machine): `npm install --save-exact @dcl/sdk@auth-server @dcl/js-runtime@auth-server`. Its build step then added `"authoritativeMultiplayer": true` to `scene.json` itself (nobody hand-edited the file) plus a `server-logs` script. After closing and reopening the scene, Creator Hub reports `multiplayerServer: true`, and the flag survived Creator Hub rewriting `scene.json`.
- **Pins:** `@dcl/sdk` and `@dcl/js-runtime` = `7.34.1-45870774320.commit-456d0c1` (exact). The `upgrade-sdk` scripts were removed because they install `@latest`, which has no server APIs. To update later, reinstall from the `auth-server` tag with `--save-exact`.
- **Verified:** on Play, Creator Hub starts `@dcl-regenesislabs/bevy-headless-server` against the local preview. `src/shared/serverHeartbeat.ts`: the server writes a synced timestamp every 2 s (server-only writes enforced with `validateBeforeChange`); the client logged heartbeats arriving ~75 ms after the server sent them.
- **Code rule:** `main()` now runs on the server too. `src/index.ts` branches on `isServer()`: the server runs only server code; clients run the prototypes. Keep client-only work (camera, input, UI, player physics) out of the server path.
- **Install note:** npm 11 skips package install scripts unless approved; the skipped `@dcl/sdk-commands` postinstall only downloads AI context files, so this is harmless.
- **To undo:** check out `main` (pre-server), or reinstall `7.34.0` and set the flag back to `false` (via the Creator Hub checkbox once it exists).
- **Official checkbox:** five daily cloud checks (27 Nov–1 Dec) watch for a Creator Hub release that adds it; when it ships, prefer it for future changes.

## 3. Ordered development plan

### Phase 0 — Project and scene inventory ✅

1. Inspect the Creator Hub scene, dependencies, `src/index.ts`, and the UI entry point.
2. Agree on stable names for arena, boss, lobby, spawn points, panels, pickups, bins, and rotating assemblies.
3. Establish a small module layout under `src/`.
4. Record SDK and platform constraints discovered during prototypes; do not assume an API works in Explorer merely because it type-checks.

**Exit:** Contributors can identify authored gameplay entities and know where their behaviour belongs.

### Phase 1 — Risk prototypes

Run each as a small isolated experiment and record outcome, limitations, and follow-up.

| # | Prototype | Status |
| --- | --- | --- |
| 1 | Input, aiming, projectile | ✅ Owner-confirmed |
| 2 | Camera | ✅ Owner-confirmed |
| 3 | Rotating assembly | ✅ Verified in Explorer (carry, walking, riding furniture); two-client lag measured and accepted (see below) |
| 4 | Hazard collision | ✅ Confirmed in Explorer console |
| 5 | Multiplayer sync | ✅ Server-authoritative two-client test passed (see results) |
| 6 | Lobby deployment/return | ✅ Two-client test passed in Explorer (peer-to-peer) |

1. **Input, aiming, projectile:** move/aim with the angled camera, map the pointer to a floor target, throw a visible arc, confirm predictable landing and cooldown.
2. **Camera:** player-follow framing that keeps the player readable and the printer partly visible.
3. **Rotating assembly:** rotating floor and separate fire-wall assembly; avatar carry, movement, furniture interaction, both directions and stage speeds.
4. **Hazard collision:** dependable damage from rotating walls; paper spray blocked by cover, staples/toner ignore cover.
5. **Multiplayer sync:** encounter start, one shared timer and jam meter, single-claim pickups, panel activation, attack telegraphs, disconnect, late spectator — with two clients.
6. **Lobby deployment/return:** enrolment, coordinated start, arena deployment, spectator separation, return to the lounge.

**Gate:** Do not implement full rotating combat or lobby flow until the relevant prototype establishes a workable approach. If a prototype exposes a missing or broken SDK behaviour that needs a workaround, follow the project's SDK issue-reporting guidance first.

#### Phase 1 results

**1. Aim and projectile — ✅**
- `aimPrototype.ts` shows a yellow cursor marker and throws a white sphere along a visible arc. Owner confirmed the marker follows the cursor and the ball lands where the marker was when thrown.
- Lessons: clicks on empty ground need root-entity pointer events (there is no floor entity to receive them). `PrimaryPointerInfo` must be read inside the per-frame system — caching it at startup froze the marker. A screen-coordinate fallback remains for when the camera ray yields no ground hit.
- Not yet tested: perspective accuracy at screen edges.

**2. Camera — ✅**
- `cameraPrototype.ts` activates an angled `VirtualCamera` that follows a point midway between the player and the arena centre, with a cyan printer proxy at `(24,24)`. Zoom grows with player-to-centre distance; horizontal clamp `0.5–47.5 m`. Owner confirmed framing after one zoom-out request.

**3. Rotating assembly — ✅ single-client, ⚠️ multi-client open**
- **Rotating the floor collider does not work:** the avatar stutters and lags behind the surface. A generic report was queued (`rotating-mesh-collider-avatar-carry-stutter`).
- **Adopted approach:** the collision floor stays stationary. Everything that rides the floor (checkerboard, cyan markers at 6/12/18/21 m, furniture) is parented to one **floor pivot** entity rotated anticlockwise at **0.12 rad/s** (owner-approved; 0.18 felt too fast) — one Transform write per frame regardless of prop count. The local player is carried by `Physics.applyForceToPlayer`.
- **Carry controller (2026-11-26, replaces hand-tuned force):** the earlier version used a fixed force (hand-tuned 4.5 → … → 13.3) that had to be retuned for every ring speed. Now:
  - *Player walking* (WASD held, **or** moving > 1 m/s relative to the floor — so gamepad/mobile joystick also count): remember their spot on the floor, and add only the floor's motion at their radius (`force = 6.15 × ω × r`, the 6.15 "drag" constant derived from the old tuning).
  - *Player standing still:* their remembered spot turns with the floor; a position + velocity feedback controller holds them on it at the floor's speed. Pull-back is capped at 0.5 m/s so it never looks like walking.
  - *Displaced > 1.5 m* (teleport, respawn, knockback, a shove): adopt the new position as the spot instead of dragging them back. Found in testing — without this, a teleport dragged the avatar 15 m back to its old spot, which would also undo Toner Blast knockback.
  - Nothing needs retuning when ring speed changes (Stage speeds live in `STAGE_FLOOR_SPEEDS`, `shared/arenaFloor.ts`). Debug logging: set `DEBUG_CARRY_LOG = true`.
- **Carry controller test results (Explorer, via MCP):** standing still, error from the held floor spot was 1–3 cm at 2.2 m, 4–7 cm at 18 m, 2–8 cm at 21 m, 4 cm at 8.9 m over 40 s; measured speed matched floor speed (e.g. 2.16 vs 2.17 m/s at 18 m). Walking inward 18 → 16.2 m was detected by speed alone and the new radius was held with no pull-back. Owner feel-test still to do.
- **Radius hold history:** spring-to-18 m and nearest-marker versions were rejected by the owner; the player-chosen radius hold was approved and is preserved (now a full floor-spot hold).
- **Fire walls:** three red bars, 120° apart, centred at radius 12, rotating clockwise at 0.12 rad/s (relative speed against the floor is 0.24 rad/s, so they look faster). Per owner request they have **no physical collider**; each has a separate `CL_MAIN_PLAYER` trigger for damage. A four-wall variant was tried and reverted; not a design decision.
- **Rotating furniture — ✅ approach found:** the earlier trial wrote the *authored* desk's world Transform every frame; after ~12 s all motion stopped and the avatar slid off (likely a runtime error stopping the system). New test: a **code-spawned** desk (same GLB, `CL_PHYSICS` collider) parented to the floor pivot at 9 m. Results: it rides the floor smoothly; the player standing nearby keeps a constant gap (both carried identically); walking into the moving desk is blocked cleanly at its edge with no stutter; no errors over several minutes. The authored `Cover Test Desk` is left static for the cover test (`setupHazardCollisionPrototype` runs first so it finds the authored desk, not the riding copy). **For the real arena:** parent authored furniture, pickups, bins and panels to a floor pivot (set `Transform.parent` at startup) rather than writing world transforms per entity.
- **Multi-client mismatch (resolved: measured and accepted):** in a two-client test each player sees themself on a cyan marker, but the other player appears off it. Causes: (a) each client started the ring phase at its own load time; (b) remote avatars are displayed with network latency/interpolation — the ring moves ~2.2 m/s at 18 m, so ~0.3 s delay ≈ 0.6 m offset; (c) client clock skew.
  - **(a) fixed and tested:** ring phase is now `(Date.now() / 1000 mod period) × ω`. Verified: the floor angle carried on continuously across a scene reload (no reset to 0), and desk positions predicted from the wall clock alone matched the running scene. A true two-client check still needs two signed-in accounts.
  - **(b)** cannot be removed by scene code; plan tolerant hit/marker areas. **(c)** PC clocks can differ by up to ~1 s (≈ 2.5 m at the rim); under the Multiplayer Server the phase should come from server time.
  - **Two-client test (2026-11-26, multi-instance preview, two accounts, same PC):** `setupSyncDiagnostic` (enable `DEBUG_SYNC_LOG`) logs each player's floor-relative position once a second in each client. Both players standing still: player at 18 m — own client φ = 0.4623, other client shows 0.3898 (Δ 0.0725 rad ≈ **1.3 m behind**); player at 12 m — own 1.9879, other shows 1.9129 (Δ 0.075 rad ≈ **0.9 m behind**). Both directions show the same **≈ 0.6 s display delay** of remote avatars (Δφ / ω). Ring phase itself matched exactly (same machine, so clock skew was not tested). Conclusion: (a) is fixed; the remaining mismatch is entirely remote-avatar display delay, ≈ ω × r × 0.6 s (≈ 1.5 m at the rim at 0.12 rad/s; grows with Stage 3 speed).
  - **Options considered:** remote avatars' Transforms are engine-controlled, so the only "fix" is hiding real avatars in the arena (`AvatarModifierArea` `AMT_HIDE_AVATARS`, excluding self) and drawing an `AvatarShape` stand-in per remote player, placed 0.6 s ahead along the ring. Rejected for now: the engine walks `AvatarShape`s to their target with a walk cycle and turns them to face travel, so a player standing still on the floor would appear to walk sideways; stand-ins also lose emotes. **Owner decision (2026-11-26): accepted** — treat the lag as cosmetic (damage, pickups and panels are judged by each player's own client, so it isn't unfair), and keep hit/marker areas tolerant.
  - **Related risk found:** GDD §4.2 wants player-to-player collision. If remote avatars collide at all, they would collide at their *delayed* positions (~1 m off on the ring). Needs its own check.

**4. Hazard collision — ✅**
- Wall contact: Explorer console logged `Fire wall test hit: 50 damage (100 -> 50/100 HP)` with zero errors; still fires after colliders were removed.
- Cover: the `Cover Test Desk` GLB has a `Desk_Collider` mesh on `CL_PHYSICS`. Console logged `Paper spray BLOCKED by the desk`, `Staples passed through the desk`, `Toner passed through the desk`. These are visual probes only — no damage, fan or wave patterns.

**5. Multiplayer sync — ✅ (2026-11-27, Multiplayer Server, two clients)**
- **Build:** `src/shared/syncTestSchemas.ts` (synced components + `registerMessages`, static import), `src/server/syncTestServer.ts` (server-only writer, `validateBeforeChange` = server only, every handler/system wrapped in try/catch), `src/systems/syncTestClient.ts` (clickable red block on the printer proxy, three green pickups, one yellow panel, status label). Clients send intent only (`startEncounter`, `hitPrinter`, `claimPickup`, `activatePanel`); the server validates phase, per-player hit cooldown (0.4 s) and proximity using its own view of player positions, then writes state. Server log: Creator Hub `%APPDATA%creator-hublogsmain.log`, lines with `[Server]`.
- **Results:** start/hits: both players' hits accepted in order (5…30 %), both clients showed identical jam and end time. Attack telegraphs: seen by clients ~1.42 s before firing (1.5 s lead, ~80 ms transit). Events reach clients ~105–115 ms after the server sends them. Single-claim: both players reached the same pickup in the same second; the server granted exactly one (B) and both clients agreed on the owner. Panel: activated once, retried request succeeded. Timer expiry → `failure` on both clients; reset after 5 s returned jam, pickups and panel to initial state on both. Late join: a client reloading mid-encounter immediately received the current phase, jam, end time and owners.
- **Finding — server position lag:** the server's copy of a player's position trails the client by a few hundred ms, so a request sent the instant a player arrives can be rejected as "too far" (seen: 9.5 m, 13.1 m, 6.1 m after teleports; 2.6 m after the floor carried the player). Fix adopted: clients re-send every 0.6 s while standing on the item (max 8 tries) and the server allows 3.5 m. In the race this lag, not arrival order, decided the winner; for fairness in the real game consider a slightly larger radius or a short grace window.
- **Good news vs. the documented risk:** the server *did* receive player Transforms (the skill warns some builds don't).
- **Not tested:** a real disconnect (closing a window; a reload rejoined within 1 s so the roster never changed), the hit-cooldown rejection path, server cold start (local server starts instantly; production cold start is ~15 s), clock skew across machines.
- **Implications:** the lobby prototype still uses client-side `syncEntity` (peer-to-peer); in a server scene that pattern is discouraged — move the lobby onto the server in Phase 4. The server restarts with fresh state whenever code is rebuilt.

**6. Lobby deployment/return — ✅ (2026-11-26, two clients, peer-to-peer sync)**
- **Build:** `lobbyPrototype.ts` adds a greybox Executive Lounge 12 m up on the north side (solid sides, transparent glass strip x 18–30, glass observation window, walls) and a clickable participation terminal with a billboard status label. The arena camera and paper throwing switch on only when the player is on the arena floor (y < 6); the lounge keeps the normal camera.
- **Sync design (no server):** each player owns one synced `LobbyParticipant` record (address, joined) and only ever writes their own — so joins can't overwrite each other, and a disconnected player's record disappears automatically. One shared `LobbyState` (sync ID 1) holds two timestamps, `countdownEndsAt` and `encounterEndsAt`; every client derives the phase (idle / countdown / active) from its own clock, so no one has to broadcast transitions. The participant list locks at the countdown→active moment; each client teleports only itself (`movePlayerTo`).
- **Deployment:** participants go to radius 10 in the gaps between the three fire-wall paths (60° + 120°·i, offset by the current wall angle); more than 3 are spread evenly. Return: participants are moved back to the lounge and their join flag cleared when the encounter ends. Stand-in encounter length 20 s, countdown 10 s.
- **Results:** (1) A joined, B stayed: both clients entered countdown in the same second with the same list; at lock both logged `[0x4f5e]`; A deployed into a gap and was carried by the floor; B logged "spectating" and stayed in the lounge with the normal camera; A returned to the lounge on time. (2) Both joined (B started, A joined mid-countdown): both clients locked `[0x4f5e,0x9805]`; deployed to different gaps (1/2, 2/2); B's camera switched to the arena camera; both returned together. (3) A joined then withdrew: countdown cancelled on both clients in the same second; nobody deployed.
- **Not yet tested:** late joiner arriving mid-countdown or mid-encounter; a participant disconnecting during the countdown (code cancels after 1.5 s with zero participants); two players clicking at the exact same instant (last-write-wins on `LobbyState`; both writes are near-identical timestamps, so harmless); clock skew between different PCs (phase boundaries would differ by the skew); the GDD's central pop-up and participant-only HUD (Phase 4).
- **Note for Phase 4:** this all works peer-to-peer. The Multiplayer Server would make the lock and the timeline authoritative and remove the clock-skew issue. Fire walls currently rotate from the start; in the real game they begin in Stage 2, so spawning into a gap is only guaranteed safe at deploy time.

### Phase 2 — Playable single-client combat slice

1. Encounter state model with explicit states: lobby/ready, countdown, stage, activation, victory, failure, reset. Transitions must be idempotent.
2. Player health, respawn delay/invulnerability, ammunition (three per bundle, cap five), pickups, throw cooldown, projectile travel, boss hit detection, jam progress.
3. Shared timer and stage thresholds. Jam progress carries through all stages. No boss damage during activation.
4. Printer telegraph/recovery scheduler: Paper Spray and Staple Burst first, then Toner Blast in Stage 2. No overlapping attacks.
5. HUD: jam meter, countdown, health, ammunition, stage/activation feedback. Attack warnings stay on the printer.
6. Victory, failure, and complete reset; verify every mutable value returns to its initial value.

**Exit:** One player can finish or fail a complete encounter locally, with all progression and reset paths working.

#### Phase 2 progress log

- **Reset 2026-11-26 (owner decision):** an early Phase 2 start (encounter controller, ammo bundle, wiring into the aim and wall prototypes) was removed so Phase 2 can restart cleanly once Phase 1 is complete. Deleted `src/game/encounter.ts` and `src/systems/ammoPickup.ts`; the aim and rotation prototypes are back to standalone Phase 1 behaviour. The deleted code is in git history (commit `9457ba0`) if any of it is worth reusing; its values were 3 s countdown, 0.4 s cooldown and 10% jam per hit (all provisional).
- When restarting, build Phase 2 as its own modules (`src/game/`, `src/config/`) that *use* proven prototype pieces, rather than wiring game rules into the prototype files.
- **Phase 2 restarted 2026-11-27, server-authoritative from the start** (Multiplayer Server now enabled). Slices: **2A** encounter state machine + timer + thresholds + HUD ✅; 2B real throwing, ammo, pickups, hit detection; 2C health/knockout/respawn/invulnerability; 2D printer attacks with telegraphs (Paper Spray, Staple Burst; Toner from Stage 2); 2E full victory/failure/reset pass.
- **Slice 2A ✅ (verified in Explorer):** `src/config/encounterConfig.ts` (all tuning; provisional values labelled), `src/shared/encounterSchemas.ts` (`EncounterState` sync ID 300 + messages), `src/server/encounterServer.ts` (state machine ready → countdown → stage 1 → activation → stage 2 → activation → stage 3 → victory; failure when the Doomsday Countdown expires, including during activation; result shown 8 s then full reset; every transition guarded by the current phase), `src/systems/encounterClient.ts` (placeholder clickable printer for start/hits until 2B; placeholder panel at (24,15) with retry), `src/ui/EncounterHud.tsx` (editable UI: 3-section jam meter top centre, Doomsday timer top right — red under 30 s, centre banner; health/ammo panels present but hidden until 2B/2C), `src/hud-driver.ts` (formats the HUD; timer uses the server clock estimated from the heartbeat; freezes on result). Test run: start → countdown banner → Stage 1 → 9 hits → activation at 36 % (hits during activation ignored) → panel → Stage 2 → activation at 68 % → panel → Stage 3 → victory banner; and with a temporary 20 s countdown: failure banner at 0:00 → reset after 8 s.
- **2A notes:** panels required is capped at the number of panels that exist (1 placeholder) until Phase 3. The panel and printer placeholders are static, not on the rotating floor. The server restarts with fresh state on every rebuild. The Phase 1 sync test is no longer started from `index.ts` (files kept for reference). HUD is shown to everyone in the scene for now; hiding it from spectators is Phase 4.
- **Slice 2B ✅ (2026-11-27, verified in Explorer except real-mouse aim):** printer model placed via Creator Hub as `Arena_Boss_Printer` (body GLB, at (23.31, 0.17, 24), yaw 180° so its front faces the camera side, physics collision on visible meshes, no pointer collision so clicks pass through to throws) with child `Arena_Boss_PrinterHead` (head GLB at local y 2.68; code yaws it toward the camera). Cyan/red stand-ins removed. `src/systems/throwing.ts` replaces the aim prototype: reticle disc, root-click throws, arc flight, hit = ball inside the printer's yaw-aligned hit box (`PRINTER_HITBOX`, from the model bounds — the models have no collider meshes). `src/server/combatServer.ts`: per-player server-owned `PlayerAmmo` (start 3 PROVISIONAL, cap 5), throw approval (stage only, ammo, 0.4 s cooldown PROVISIONAL), a hit counts only if it matches an approved unused throw ≤ 6 s old (one hit per throw), six single-claim `PaperBundle`s (+3 capped, refused when full, proximity-checked, client retries while standing on them, no respawn), all reset when an encounter starts. HUD ammo panel shows predicted ammo ("n / 5", "NO PAPER"). Placeholder green start button at (24,10) while ready.
- **2B test results:** 3 throws → 3 hits → jam 12 %; further clicks refused at 0 ammo; bundle pickup took ammo 1 → 4; ammo display matched the server. **Not verifiable with preview tools:** real mouse-to-floor aim — the tools can't move the scene's cursor (`PrimaryPointerInfo`) or give root clicks a hit point, so the pipeline was tested by temporarily forcing the target onto the printer (`DEBUG_AIM_AT_PRINTER`, now off). Owner to confirm aim by hand. Throws now prefer the click's own hit point when the engine provides one, else the reticle.
- **2B notes:** paper balls don't yet stop at furniture (GDD: missed balls vanish on hitting the floor or an obstacle); bundles and printer are not on the rotating floor; emergency drops are a secondary priority; the Phase 1 cover test and aim prototype are no longer run (aim file deleted, superseded).
- **Owner decision (2026-11-27): paper bundles respawn 10 s after being taken** (`AMMO_CONFIG.bundleRespawnMs`), so a player can always find enough paper to finish. This replaces GDD §5.3 "collected bundles do not automatically respawn" — update the GDD. Owner confirmed by hand that mouse aim and throwing work as intended.
- **Slice 2C ✅ (2026-11-27, verified in Explorer):** `src/server/healthServer.ts` — server-owned `PlayerHealth` per player (hp, knockedOutUntil, invulnerableUntil, respawnCount). Clients report what touched them (`reportDamage {source}`); the server applies `HEALTH_CONFIG.damage` (fire wall 50 confirmed; paper spray 10, staples 3, toner 0, burning bin 10 PROVISIONAL) only during a stage, never while knocked out or invulnerable, and at most once per source per player per second. 0 HP → knocked out 3 s → 100 HP + 2 s invulnerability; knocked-out players can't throw (checked on server too). `src/systems/health.ts` — freezes the player with `InputModifier` while knocked out, teleports to the gap between fire-wall paths nearest the player (radius 10) on respawn, exposes the HUD view. Fire-wall triggers now call a callback wired to `reportDamage('fireWall')` (test health removed). HUD: health bar bottom-left (raised above the Explorer chat box), "KNOCKED OUT - BACK IN n" banner, "PROTECTED" while invulnerable. Test: wall hits 100 → 50 → 0, knocked out 3 s, respawned at radius 10 in a gap, next hit only after invulnerability ended; bundle 5 taken, ammo spent, retaken after the 10 s respawn.
- **2C notes:** walls still rotate in Stage 1 (prototype); the GDD only activates them from Stage 2, so a respawn gap currently stays clear ~4 s. Damage is client-detected and server-validated (a player could under-report their own hits — acceptable for a co-op game). Knocked-out players keep being carried by the floor.
- **Owner decision (2026-11-27): the health bar sits bottom-right, directly under the ammo count** (GDD §14 said bottom-left; that spot is also covered by the Explorer's chat box). Update the GDD HUD table.
- **Slice 2D (2026-11-27):** `src/server/attackServer.ts` schedules attacks only during a stage: telegraph 1.5 s → attack → recovery (3.5 / 2.8 / 1.8 s for Stages 1/2/3, PROVISIONAL), never overlapping, cancelled immediately on activation/victory/failure; random from the stage's pool (Stage 1: Paper Spray, Staple Burst; Stage 2+: + Toner Blast), no immediate repeats. The synced `AttackState` (sync ID 320) carries kind, stage, seed and server-clock times; `src/shared/attackPatterns.ts` expands the seed identically on every client. `src/systems/attacks.ts`: warning panel + text on the printer's head screen ("PAPER FEED ERROR", "STAPLE OVERLOAD", "TONER LEVELS CRITICAL"); Paper Spray = 3 fans × 9 sheets, each stopped at the first physics collider on its path (one raycast per sheet — furniture blocks it, GDD §5.2); Staple Burst = 4/5/6 radial lines (by stage) marked red on the floor during the telegraph, ignore cover, a hit reports damage and pins the player 2 s (movement frozen, aiming/throwing still allowed); Toner Blast = one expanding ring, touching it applies an outward knockback (+ damage 0, PROVISIONAL). Hits are client-detected and server-validated through `reportDamage`.
- **2D bug found and fixed:** a fractional duration written to an `Int64` field (`endsAt`) crashed the Multiplayer Server ("cannot be converted to a BigInt"); the local server does not restart on its own. Rule: round every value written to an `Int64`.
- **2D environment note:** the Creator Hub preview crashed once (`EBUSY` on `.agents/skills/...`) when something else modified the skills folder while the preview's file watcher was running; restart the preview if that happens.
- **2D fix — paper spray flew over desks:** owner saw fans pass through the desk. Cause: sheets travelled at 1.1 m but the desk collider tops out at 0.89 m. Sheets now fly at 0.6 m, and each sheet's blocking ray is cast when it launches rather than at the telegraph (furniture on the rotating floor moves up to ~3 m meanwhile). Verified: sheets stopped by both the authored Cover Test Desk and the riding desk ("blocked after … by Desk_Collider"). Rule: projectile height must stay below the lowest cover's collider top.
- **Test mode (owner request, used then switched off 2026-11-27):** `ATTACK_CONFIG.testRing` makes every attack a full ring around the printer (Paper Spray 36 sheets per fan over 360°, Staple Burst 12 lines; Toner is already a ring). **Set it back to false after owner testing** to restore the designed fans/lines.
- **Owner tuning:** Toner Blast knockback 9 → 30.
- **Slice 2E ✅ (2026-11-27, verified in Explorer) — Phase 2 exit reached for a single player.** `src/systems/lounge.ts` replaces the Phase 1 lobby flow: it builds the greybox lounge (`buildLounge` from `lobbyPrototype.ts`; the peer-to-peer lobby flow is no longer run) and makes the participation terminal start the encounter; the player who pressed it is deployed into a gap between the fire-wall paths at the countdown; when the result period ends (phase returns to ready) everyone still in the arena is moved back to the lounge (GDD §12.2-12.3). The arena start button is gone. Endings: the printer's screen shows "PAPER JAM / SYSTEM FAILURE" (victory) or "DOOMSDAY / COMPLETE" (failure) and the head shudders for 2.5 s on victory; attacks stop immediately (server cancels on any non-stage phase). Terminal sign shows ready / starting / in progress (jam %) / result.
- **2E test (temporary 34 % per hit + forced aim, both restored):** two back-to-back runs, each: terminal → deployed into a gap → hit → activation → panel → hit → activation → panel → hit → victory → returned to the lounge (y 12.1) → reset. Run 2 started clean (jam 0, ammo 3, health 100, bundles back, attacks restarted at Stage 1), and survived a fire-wall knockout + respawn mid-run.
- **Reset audit (what restores each value):** jam, stage, timer, panels — `EncounterState` replaced on reset; ammo, bundles, bundle timers, approved throws — combat server at countdown; health, knockout, invulnerability, per-source cooldowns — health server at countdown; attacks — cancelled whenever not in a stage, client visuals cleared; pins — expire within 2 s; HUD — hidden when ready; floor-carry hold — re-anchors after any teleport.
- **Arena environment v1 ✅ (2026-11-27, verified in Explorer):** `blender/arena_environment.py` (rerunnable; source `.blend` alongside) builds the office maze from the repo asset packs only and exports two GLBs to `assets/models/arena/`. `src/systems/arenaEnvironment.ts` loads them from `setupRotationPrototype`: `arena_maze.glb` is a child of the floor pivot (rides the floor); `arena_enclosure.glb` (perimeter wall r 23.3, invisible ceiling collider at 3.8 m; the visible glass sheet was removed 2026-11-28 because it muted the scene colours) is static at the arena centre. Both are yawed 180° because the glTF axis conversion should turn the Blender layout around (worked out from the axes, not checked in Explorer; the floor turns anyway, so it only sets the starting angle); both use `_collider` box meshes on `CL_PHYSICS` only (a pointer collider on the ceiling would swallow throw clicks). Layout radii: plaza < 6.5; ring corridor 8.5–11.5 (deploy/respawn r 10 stays clear); grey cubicle ring walls at 11.5 / 15.5 / 18 with staggered 2.4 m openings; ring corridor 15.5–18; dark section dividers at 30° / 150° / 270° (Blender angles) with gaps at both corridors plus the plaza, i.e. three routes past each divider. Sections follow GDD §5.1 (desks / administration / meeting and support). Chairs, monitors and small props have no collider. Removed with it: the riding test desk, the cyan floor markers and the authored `Cover Test Desk`. Bundle 4 moved from (24,15.5) to (24,14.6) so it sits in corridor 1, not on a divider stub. Explorer: loads with no errors; scene 42.5k / 90k triangles, 102 / 2,700 bodies; the perimeter wall stops the player at r 22.9 and ring wall A at r 11.1. Phase 3 still needs bundle/panel/bin spots chosen against this layout (suggested spots are empties in the `.blend`: panels at each divider's outer gap, r 16.75).
- **Arena layout pass 2 (2026-11-28, owner markup `Notes/layout.png`; verified in Explorer 2026-11-28: dumps hide on pickup, panels light/blink and activate, server rejects far claims):** six more grey cross walls in the maze (`EXTRA_WALLS`); four of them close ring corridor 2 inside each section, so each divider now has two routes past it (corridor 1 and the plaza). 19 ammo dumps (placeholder paper-ream stacks, `ammo_dump.glb`) and 6 activation panels (1.8 m rounded square with a transparent 1 m inner square, `activation_panel.glb`) are placed in Blender, nudged clear of furniture, and exported with their spots generated into `src/config/arenaLayout.ts` (floor-pivot-local x/z + yaw). `arenaEnvironment.ts` parents both kinds to the floor pivot with no collider, plus a walk-on trigger zone each and a glow plate on each panel's inner square. `src/shared/arenaFloor.ts` now holds `currentFloorAngle` (moved from `rotationPrototype.ts`, which re-exports it) and `floorToWorld` / `distanceToFloorSpot`, so the servers check claims against the turning spots (also against where the spot was 1 s earlier, since the server's player position lags). Replaces `BUNDLE_POSITIONS` and `PLACEHOLDER_PANEL`. Bundles: one per dump, sync IDs 340–358 (moved from 310 because 19 would reach `ATTACK_SYNC_ID` 320). Panels: any of the 6 counts, each once per activation; `EncounterState.panelsMask` tells clients which are done; needed panels blink in turn, done ones stay green (GDD §10.2). Owner placed six panels where GDD §10 says three; `panelsRequired` (1–3 by player count) is unchanged.
- **Panel cables (2026-11-28, verified in Explorer):** `blender/arena_environment.py` routes a cable from every activation panel to a low cable collar (r 2.45–2.95, 5 cm high) around the boss printer; the printer is a static scene entity, so the cables end on the collar, which rides the floor with the maze. Part of `arena_maze.glb`, visual only (no collider). The two panels furthest from the printer get cables draped over desks and cubicle walls (straight-ish grid route over pieces up to 1.8 m, around taller pieces and collider-less props); off the floor they drop at 5 m per m, and a build check fails if any raised span is more than 0.32 m from a support, so none hangs where a player could walk into it. The other four lie on the floor along the shortest walkable grid route (kept 0.14 m off every footprint), with slack meanders limited by the clearance around them and one or two coils of spare cable in the plaza. +8.3k triangles (scene 58.6k / 90k).
- **Not in 2E (by plan):** awards/performance screen, victory/failure sounds and music (secondary priorities); multi-player opt-in, participant list, spectator HUD hiding (Phase 4). The failure ending shares the victory return path (same code) but its return was not re-run in this slice; failure itself was verified in 2A.

### Phase 3 — Encounter hazards and activation

1. Panels activated by entering their trigger areas; required count from starting participants (owner rule: one lit panel per participant, see 3.1 below); never require simultaneous players.
2. Stage 2 floor and fire-wall assemblies using the Phase 1 approach. Stop both during activation phases.
3. Bin ignition when a wall passes; contact damage only. Bins stay lit, fire does not spread, no floor damage.
4. Stage 2 paper-ream obstacles, only after their navigation/collision effects are checked. Data-driven placement.
5. Stage 3: increase existing rotation and attack pressure; avoid new mechanics until escalation is readable and fair.

**Exit:** Three stages, two transitions, rotation, hazards, and activation can be played end to end.

- **Owner decisions for 3.1 (2026-11-28), replacing GDD §10 details — GDD updated 2026-11-28 (§5.3, §10, §13.5, §14):** keep all six panels; light one per starting player (`panelsRequired`, capped at 6), picked at random, and the lit ones move to other random panels every 7 s (`panelShuffleMs`); only lit panels count. The floor slows to a stop when an activation starts and the panels light only once it has stopped; when the last panel is pressed the next stage starts and the floor speeds back up to its designated speed. The activation times out 14 s after the panels light (`activationTimeoutMs`): the jam reverts to the start of the stage just played and that stage runs again. Lit panels pulse neon green (no blinking). The HUD shows that a panel was pressed (sound comes in Phase 5). Claim radius tightened to 1.5 m.
- **Slice 3.1 ✅ (2026-11-28, verified in Explorer; temporary 34 % per hit + forced aim, both restored):** the floor's motion is now server-owned: `EncounterState.floorAngle0 / floorSpeed0 / floorTarget / floorSince` anchor it, and `shared/arenaFloor.ts` extrapolates the angle and speed with a constant `FLOOR_ACCELERATION` (0.04 rad/s², so 3 s from 0.12 to 0, PROVISIONAL) on the server clock (`serverNow`), so the ramp is identical everywhere. The server re-anchors the floor in `enter()` (target 0 for activation, `RING_ANGULAR_SPEED` otherwise) and keeps it across resets. The fire walls follow `-floorAngle`, so they stop with the floor (GDD §8.4). Activation sub-states: `panelsLitAt` = 0 while the floor slows; then `panelsLitMask`, `nextShuffleAt`, `activationEndsAt`; `activationFailedAt` marks a timeout. The carry controller uses the live floor speed and stops pushing while the floor is still. Panel visuals in `encounterClient.ts`; the banner shows "PRINTER HALTED - FLOOR STOPPING", then "STAND ON A GLOWING PANEL n s" with one slot per required panel ("PANEL n" outlined → "ACTIVATED" filled neon green, enlarged for 1.5 s with "PANEL ACTIVATED! a/b"), then "ALL PANELS ACTIVATED - STAGE n" or "ACTIVATION FAILED - JAM REVERTED". Still always rotating outside activation (Stage 1 still / stage speeds are item 2).
- **3.1 test results:** floor stopped ~3 s after each activation began, then panels lit (masks logged by the server); lit panels moved to different panels after exactly 7 s; untouched activations timed out 14 s after lighting with jam 34 % → 0 % and Stage 1 rerun (three times, consistent); standing on the lit panels activated them (1/2, 2/2) → "stage 2 begins" and the floor sped back up (pivot rotation sampled); a Stage 2 activation then lit at jam 68 %. HUD slots showed "PANEL 1 / PANEL 2" → "ACTIVATED". Lit glow material pulsed (intensity read 1.9 then 3.9). **Fixes found:** the glow plate was a plane rotated 90° on X that faced down and was invisible from above → now a 1 cm box; neon colour changed to (0, 1, 0.1) with pulse 0.3–2.2 because (0.22, 1, 0.08) at intensity 4 clipped to pale lime. **Reload rule (owner request):** the first encounter state a client sees after (re)loading sends it to the lounge if it is in the arena, whatever the phase (`lounge.ts`); verified: reload mid-Stage-1 → lounge (26.0, 12.1, 45.0) while the encounter continued. Server counted 2 players (a stale peer from a closed duplicate Explorer), so 2 panels were required — a real 2-player-count test of the shuffle.
- **3.1 retest with photos (2026-11-28, floor halted via the test switch `DEBUG_FLOOR_HALTED` in `arenaFloor.ts`, now false):** photos in `Notes/panel-test-2026-11-28/`. **Owner rule:** only players in the arena when Stage 1 starts are in the battle; spectators in the lounge (and stale peers) don't count, so `panelsRequired` = in-arena players (min 1) — `playersInArena()` in `encounterServer.ts`, counted at the countdown → Stage 1 transition. Verified: "1 in the arena, 1 panel(s) per activation"; one press → "panel 4 activated (1/1)" → Stage 2 + "ALL PANELS ACTIVATED - STAGE 2" banner. **Found:** under the new neutral lighting (`sceneLighting.ts`) the lit glow (0,1,0.1 at up to 2.2) tone-mapped to near-white and looked the same as the idle mint glass. **Fix:** idle = opaque dark slate (hides the model's mint glass), lit = base colour and glow both pulse between dark green (0.01,0.18,0.02) and neon green (0.1,0.9,0.12), glow 0.15–0.9; done = steady mid green. Photos show dark idle panels, a clearly green lit panel, and a visible pulse between frames.
- **Empty arena + floor start (owner rules 2026-11-28; verified in Explorer, single client):** the floor is still until a battle runs: it starts from rest when the server starts, turns only in the `stage` phase and ramps (`FLOOR_ACCELERATION`, the same ramp as between stages) up when Stage 1 or a later stage begins and down for activation, victory/failure, resets and abandonment. If the arena has no players for `emptyArenaGraceMs` (3 s) during a stage or activation, the server stops the battle (`abandoned` event, full reset to ready; `resetEncounter` in `encounterServer.ts`). While at least one player is still in the arena the battle continues; anyone who reloads goes to the lounge (rule from 3.1), and spectators stay there. Lit-panel pulse: 2.5 s off → fully lit → off (owner request). Test: floor turning in Stage 1; reload mid-battle → lounge, "abandoned: no players left in the arena" ~4 s later, floor still afterwards. Not testable with one client: the battle continuing while a second player remains (same code path: abandonment only when the in-arena count is 0). A stale server-side peer standing in the arena would keep a battle alive.
- **2-player test (2026-11-28, two Explorer windows, players 0x51d1 / 0x9805) ✅:** floor still in both clients before the battle; A started, B walked into the arena during the countdown → "2 in the arena, 2 panel(s) per activation"; floor spun up. A reloaded → A in the lounge, battle continued for B (floor still turning as seen by B, no abandonment). B reloaded → B in the lounge, "abandoned: no players left in the arena" 4 s later, floor slowed to a stop and stayed still. **Bug found and fixed:** on the first run B reloaded while knocked out; when the server's knockout ended it bumped B's respawn count and B's new client teleported B from the lounge back into the arena, so the battle never stopped. `health.ts` now applies knockout freeze, pins and respawn teleports only to a player who is in the arena (same extent as the server: r < 23.5, y < 6). Re-run: B again reloaded mid-knockout and stayed in the lounge.
- **3.1 loose ends closed (2026-11-28):** GDD updated (§5.3 bundle respawn, §10 panels/timeout, §13.5 reload + empty-arena stop, §14 HUD). Explorer, two clients, temporary 34 % per hit + forced aim (restored): 2.5 s pulse confirmed on screen (off at 0 s, full neon green at 1.26 s, off at 2.52 s); "PANEL ACTIVATED! 1/2" banner with the enlarged highlighted slot captured; two players each pressed a different lit panel at the same moment → "panel 2 activated by 0x9805 (1/2)", "panel 0 activated by 0x51d1 (2/2)", Stage 2. Also seen: a lit panel moving away at 7 s while a player headed for it (correct; that activation timed out and reverted the jam). Photos 7–10 in `Notes/panel-test-2026-11-28/` (not in git).
- **Same-panel test (2026-11-28, two clients):** both players stood on the same lit panel → counted once ("panel 1 activated (1/2)"); the phase did not complete, the remaining lit panel moved at 7 s and the activation timed out (jam 34 % → 0 %). A panel can never be credited twice. Also widened the HUD panel slots (156 / 172 px) because "ACTIVATED" was clipped.
- **Simultaneous occupancy (owner rule 2026-11-28, replaces one-press-per-panel; verified with two clients):** the activation completes only while every lit panel has a player on it at the same moment, so each player must use a different panel. The server detects it from player positions every 0.2 s (`updatePanelOccupancy` in `encounterServer.ts`, `PANEL_CLAIM_RADIUS` 1.5 m); clients no longer send `activatePanel` (message kept, unused). `panelsMask` / `panelsActivated` now mean "lit panels occupied right now" and fall when a player steps off. The 7 s move keeps occupied lit panels and moves only the free ones. If participants leave mid-battle, `panelsRequired` drops to the players still in the arena (min 1) and surplus free lit panels go dark. HUD: "ONE PLAYER PER GLOWING PANEL a/b OCCUPIED n s" (solo: "STAND ON THE GLOWING PANEL n s"); slots read OCCUPIED / PANEL n. Tests: both players on one panel → 1/2, no completion; the 7 s move kept the held panel (mask 10100 → 101); B onto the other lit panel → "2/2 occupied" → Stage 2; in the Stage 2 activation B reloaded → "1 panel(s) needed" → A alone completed → Stage 3. GDD §10 updated (this reverses its earlier "never require simultaneous players" rule).
- **Slice 3.2 ✅ (2026-11-28, verified in Explorer; temporary 34 % per hit + forced aim, both restored):** stage-driven floor and fire walls (GDD §8.4, §9.2–9.6). `STAGE_FLOOR_SPEEDS` = [0, 0.12, 0.16] rad/s (Stage 3 PROVISIONAL) in `shared/arenaFloor.ts`; the server's `enter('stage')` steers to the current stage's speed, so Stage 1 is still, Stage 2 ramps up from rest, Stage 3 is faster, and activations, results and resets still ramp to 0. Fire walls (`rotationPrototype.ts`) exist only from Stage 2 (`FIRE_WALLS_FROM_STAGE`): hidden below the floor until then, they rise out of the floor over 1.5 s (`FIRE_WALL_RISE_SECONDS`, PROVISIONAL) as Stage 2 begins, the damage trigger turns on only once they are fully up, and they sink again after a reset. Relative wall-to-floor speed in Stage 3 is 0.32 rad/s (≈ 7.4 m/s at the rim).
- **3.2 test results (script `t32.sh`, floor pivot and wall found by CRDT id 518 / 578):** Stage 1 and activation 1: floor angle stayed 0, wall at y −20 (hidden). Stage 2: wall rose −1.64 → 1.55 m in ~1.5 s while the floor began turning; three orange walls photographed from above. Measured floor speed 0.133 then 0.135 rad/s in Stage 2 and 0.176 / 0.178 in Stage 3 (both read ~10 % high because the 2 s sample also includes tool-call time; the Stage 3 / Stage 2 ratio, 1.32, matches 0.16 / 0.12). Activation 2: floor speed 0, walls still up and stopped. Victory: floor speed 0; after the reset the wall sank to −1.65 (out of sight below the floor). No scene errors. **Wall rising on a player (script `t32wall.sh`):** the player held the lit panel to start Stage 2, then was teleported onto wall 0’s path at radius 5 the moment the wall began rising (y −1.53): no damage at y −0.52 or 0.93, one hit (100 → 50) at the first sample with the wall fully up (1.55), then no further fire-wall hit over the next 8 s (the wall moves on, about 1.2 m/s relative at r 5; a toner knockback also landed). Not yet tried: Stage 3 fairness at 0.16 with real players.

### Phase 4 — Multiplayer, lobby, and spectators

1. Opt-in/withdrawal at the participation terminal and pre-start countdown. Cancel if no participants remain; lock the list at start.
2. Use the Multiplayer Server to synchronise one encounter timeline, attacks, jam, pickups, panels, and results. A pickup or panel must never be credited twice.
3. Deploy participants evenly to safe positions; spectators stay in the lounge without combat HUD/controls.
4. Disconnects per GDD: no pause, no rejoin, starting-count scaling preserved; reconnecting players become spectators.
5. Return all participants together after victory/failure and reset for the next opt-in.

**Exit:** Two or more clients see consistent phase/timer/results; spectator and disconnect behaviour is coherent.

### Phase 5 — Content, feedback, and polish

1. Office dressing and Executive Lounge layout, keeping arena routes and cover clear. Preserve the central glass viewing strip and solid conference-room sides.
2. Printer face/error states, mechanical feedback, attack telegraphs, hit feedback, stage escalation.
3. Sound and music, emergency paper drops with visible landing markers, awards, lobby signage.
4. Tune countdown, hit contribution, burning bonus, cooldown, damage, drop cadence, activation timeout through play. Keep unresolved values provisional.
5. Check scene budgets and performance on desktop and mobile.

**Exit:** MVP complete, remaining secondary features listed, performance/readability issues owned.

## 4. Code ownership boundaries

| Area | Responsibility |
| --- | --- |
| `src/index.ts` | Export `main()`, initialise modules, register systems inside `main()` |
| `src/config/` | Tunable values, stage definitions, attack patterns |
| `src/game/` | Encounter state, transitions, reset, shared rules |
| `src/systems/` | Input, combat, pickups, attacks, hazards, lobby/deployment |
| `src/ui/` | HUD, participation and result screens |
| Creator Hub scene | Static models, layout, colliders, trigger areas, authored identifiers |

Prefer small modules with clear inputs over a monolithic `index.ts`. Avoid per-frame scans of all entities; cache entity references.

## 5. MVP acceptance checklist

- A participant can opt in; spectators can remain in the lounge.
- Countdown starts with at least one participant and is cancelled when all withdraw.
- Players collect paper up to five, throw one per click, and shots add jam only on a boss hit.
- Timer and jam progress persist across all stages and activation phases.
- Stage 1 attacks, Stage 2 toner/rotation, Stage 3 escalation, and both panel transitions work.
- Players cannot jump anywhere in the scene, verified in the target Explorers.
- Player health, knockout, respawn, and short invulnerability work; the fire wall applies the GDD's confirmed 50 HP hit.
- Win/loss outcomes stop attacks, show the correct result, return participants, and reset all encounter state.
- Multiplayer clients agree on phase, timer, jam meter, pickups, panels, and outcome; spectators receive no combat HUD.
- Scene remains within Decentraland limits and retains a usable route through cover on desktop and mobile.

## 6. Open decisions

Do not silently resolve these. Keep them configurable or ask for a design decision when one blocks a build step.

- Multiplayer Server sync constraints (to be found in the Phase 1 item 5 test).
- Multi-client rotation mismatch tolerance (§3, Phase 1 item 3).
- Furniture rotation is proven with a code-spawned desk on a floor pivot; parenting *authored* Creator Hub entities to the pivot at runtime is still to be confirmed.
- Maximum players and difficulty scaling.
- Countdown length, attack damage, jam per hit / burning bonus, throw cooldown, burning-bin damage.
- Activation timeout, emergency supply cadence, paper-ream placement/behaviour, Stage 3 pattern.
- Awards/near-dodge tracking if it threatens MVP reliability.

## 7. Contributor handoff

Before taking a task, read this TDD and the relevant GDD sections. Check current source and live Creator Hub state first. Keep each change within its phase, update this plan with findings, and report what was implemented and what remains unverified. Never edit editor-owned scene files directly.
