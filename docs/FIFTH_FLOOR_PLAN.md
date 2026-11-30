# Fifth-floor test: plan

Written 2026-11-30. Nothing below is built yet.

**Goal (owner):** the arena and the lounge should appear to be on the 5th floor, with very simple buildings
in a grid around the outside on a 5 x 5 layout. The owner is not a programmer: explain in plain language.

**Where:** branch `fifth-floor-test`, folder `F:\Game Projects\dcl-nov2026-bossfight-fifth-floor` (git worktree).
`main` in `F:\Game Projects\dcl-nov2026-bossfightgamejam` stays the live published version (tag
`before-fifth-floor`, e441589). Do not edit that folder for this work. Neither branch nor tag is on GitHub.

**Do not publish** without the owner's say-so: this scene still points at `rgl35.dcl.eth`, so publishing
replaces the live jam entry. The "(TEST)" was removed from its name on 2026-11-30.
Keep `@dcl/sdk` at its exact version (multiplayer server).

## Awaiting the owner
- Go-ahead to start. The plan was presented; the owner has only asked for the branch and this handover so far.
- Height: 20 m proposed (five 4 m storeys up); 16 m if they prefer the American 5th floor.
- Whether the jam allows the submission to be updated.

## Why the game is raised
Keeping the game at 0 and building streets below would need no gameplay changes, but unity-explorer's
`ConfigureSceneMaterial.cs` sets its lower clipping height to -0.01 m. (Read from source; not tried in game.)

## Heights (20 m)
| | Now | After |
|---|---|---|
| Arena floor | 0.18 | 20.18 |
| Arena wall top | 3.8 | 23.8 |
| Lounge floor / ceiling | 12 / 16 | 32 / 36 (ceiling 45 since 2026-11-30, above the third-person camera) |
| Battle camera, approx. | 15-20 | 35-40 |
| World height limit (Explorer) | 330 | 330 |

Keep the 12 m gap between arena and lounge: the camera and the glass floor depend on it.

## Height audit
Use one shared constant (e.g. `ARENA_Y`) and one shared `isOnArenaLevel(y)`. Only WORLD positions change.
Anything parented to the floor pivot, the printer or the station is local: leave it.
`ARENA_FLOOR_Y` (0.18) is used as a local height in several files, so do not just add 20 to it.
This list came from a text search; search again before relying on it.

"In the arena" rules (`y < 6`), to replace with the shared rule:
- server: `attackServer.ts` (ARENA_MAX_Y), `encounterServer.ts` (ARENA_MAX_Y)
- client: `audio.ts`, `cameraPrototype.ts`, `health.ts`, `lounge.ts`, `loungeRoom.ts`, `throwing.ts`, `ui/crosshair.tsx`

"On the floor" rules: `attacks.ts` (`< 3`), `staples.ts` (`>= 3`), `tonerBlast.ts` (`< 3`, twice, and FLOOR_Y),
`rotationPrototype.ts` (`< 2.5`), `baskets.ts` (TOUCH_MAX_Y).

World positions:
- `cameraPrototype.ts`: ARENA_CENTER 0.6, initial position 12.6 (the in-battle height follows from the focus)
- `throwing.ts`: aim plane at y 0 (`d = -camera.y / ray.y`), targets at 0.1, `Math.max(0.1, clicked.y)`, reticle
- `rotationPrototype.ts`: physics floor 0.08, floor pivot 0, fire walls and their triggers when raised (1.55)
- `attacks.ts`: paper sheet `projectileY`; `staples.ts`: root at 0
- `tonerBlast.ts`: ring 0.6, landing teleport; `hitBlink.ts`: AREA_CENTER_Y; `fireEffects.ts`: printer fire 3.2
- `lounge.ts`: deploy spot 0.4, camera targets 1; `health.ts`: respawn spot and camera target
- `loungeRoom.ts`: LOUNGE_FLOOR_Y 12 (signs, station and avatar hider follow it)
- `baskets.ts`, `arenaEnvironment.ts`, `cableSparks.ts`: pivot-local, expected to need nothing; check
- Not imported by `src/index.ts` at the time: `hazardCollisionPrototype.ts`, `syncTestClient.ts`

Parked out of sight, keep absolute: `fireEffects.ts` OFF (-10; +20 would put it in the air at 10),
fire walls and triggers (-20), toner ring (-5).

Owned by the editor (use the scene tools, not the files): `Arena_Boss_Printer` 0.17 -> 20.17 (the head is its
child), spawn point y 12.3 -> 32.3 and its camera target 12.5 -> 32.5.

New: a safety net. Anyone who drops below the arena floor goes back to the arena or the lounge. The street
must never count as "in the arena". Also covers a player falling before the lounge has loaded.

## 5 x 5 layout
Parcels 0,0 to 4,4 (80 m). Try base **1,1** first: the zero point stays where it is, the arena stays at (24, 24)
and the bounds become -16 to 64. The Explorer measures from the base parcel, but the SDK skill says the base should be
the south-west corner, so test in Creator Hub, Explorer and the server with plain boxes. Fallback: base 0,0 and
shift every world x/z by +16 (many hard-coded 24s, lounge signs, spawn, camera clamps 0.5-47.5).
Leave the camera clamps where they are relative to the arena, so buildings never block the battle view.

Limits: 250k triangles (was about 88.1k of 90k), about 94 materials, about 47 textures.

## City
5-10k triangles (phones), one shared lit-window texture, no colliders, no shadows cast on the arena:
1. Our tower: round drum flush with the arena wall (r about 23.3), down to the street.
2. 16 buildings, one per outer parcel, roads between. Most roofs below the arena; the tall ones to the south,
   which the lounge's window faces.
3. Painted skyline around the edge (tools/gen-window-view.mjs draws one already). Grey sky is deliberate.
Nothing tall inside the middle 48 x 48 m. 7 x 7 is an option if 5 x 5 feels shallow.

Expected: big effect in the lounge and near the arena's edges; little from the arena's middle, because the
camera looks steeply down.

## Order
1. Layout test with plain boxes; stop if it fails. (45 min)
2. Raise everything, no scenery. (2-3 h)
3. Full fight, solo then two players. (1-1.5 h)
4. City, then a phone check. (2 h)

Jam deadline noted as about 23:20 on 2026-11-30. Suggested cut-off 19:00: if the raised fight is not solid by
then, leave the submission alone.

## Progress
- Owner approved the plan at 20 m (2026-11-30).
- Step 1 passed: base 1,1 works in Creator Hub, Explorer and server; no +16 shift needed.
- Owner 2026-11-30: LATER, once the environment is sorted, anyone outside the arena or the lounge must be
  teleported back to the lounge. (Replaces "back to the arena or the lounge" in the safety net above. Also covers
  walking off the open outer edge of the scene.)
- City: the south towers must rise above the raised lounge (floor 32, ceiling 36) to show in its windows.
- Step 2 done 2026-11-30: ARENA_Y = 20 and isOnArenaLevel() in src/shared/arenaHeight.ts. Physics floor widened to r 24
  and 1 m thick (an edge gap would now be a fall). Whole fight played once by script with 34% hits: all three stages,
  failed and good activation, fire walls, toner launch, staples, sheets, knockout, respawn, burning ball, victory.
  Temporary boxes (cityLayoutTest.ts) stay until the city replaces them.
- Step 3 still to do: normal-strength fight by the owner, then two players. Not checked: Stage 3 floor reversal,
  defeat by the countdown, spectating from the lounge, phone.
- Step 3, solo part done 2026-11-30: owner played a normal-strength fight to victory (1:55), incl. mouse aim and two
  Stage 3 floor reversals; server and client logs clean. Two-player part still to do.
- Server accepts throws from 0.3 s apart (AMMO_CONFIG.serverThrowCooldownMs), owner-approved; the live version still has 0.4.
- Step 3, two players done 2026-11-30 (script, 10% hits): 2-player scaling, two panels at once, victory, return to lounge;
  then one fighting while the other spectates (spectator put in the arena is sent back up) and defeat by the countdown.
  Not checked: phones, two people playing by hand. Next: step 4, the city.
- Step 4, first city 2026-11-30: blender/city.py + tools/gen-city-sheet.mjs -> assets/models/city/city.glb (4.7k triangles,
  3 materials, 1 texture; dusk light painted in, takes no light from the scene (owner)), placed as the editor entity "City" at (24, 0, 24). Skyline is flat low-poly towers, not a
  painting. Arena windows see-through: blender/cut_windows.mjs cuts the wall (run after cull_hidden.py), arena_windows.py
  makes frames and streaks; window-view.png is no longer used. Phones not checked. Next: owner's look, teleport rule.
- Painted dusk sky 2026-11-30 (owner): blender/city_sky.py + tools/gen-city-sky.mjs -> city_sky.glb (1.7k triangles), editor
  entity "City_Sky". Arena pixels measured identical with and without it.
- Teleport rule 2026-11-30: src/systems/strayPlayers.ts (0.5 s outside, at once near the scene's edge; fighters too, which
  ends a solo fight as abandoned after 3 s). Off the scene the Explorer refuses movePlayerTo. Left: phones, publishing.
- Owner played a normal round with city, sky and teleport rule 2026-11-30: works as intended.
- Victory fanfare, parts 1-3 (paper and confetti, re-timing, printer death) 2026-11-30; see TDD "Victory sequence". Then camera move, emotes and last words, same day. Owner approved; two players and a spectator checked. Phones can't be tested.
