# PAPER JAM PANIC

## Game Design Document

**Version:** 0.1 — Initial Design Draft
**Platform:** Decentraland
**Development approach:** Decentraland Creator Hub with AI-assisted TypeScript development
**Game type:** Cooperative multiplayer boss encounter
**Visual style:** Bright, colourful, cartoon-style low-poly 3D

**Decision status:** Explicitly agreed design decisions are treated as confirmed. Values identified as provisional remain subject to playtesting; items marked TBD or as open questions remain unresolved. Technical prototypes are feasibility checks, not confirmed implementation details.

---

# 1. Game Overview

## 1.1 Concept

Paper Jam Panic is a cooperative boss-fight game set inside a chaotic open-plan office.

Players are tasked with defeating an enormous, malfunctioning commercial office printer. Rather than using conventional weapons, players collect loose paper, turn it into paper balls and throw them at the printer to fill its Jam Meter.

The printer fights back using paper sprays, staple attacks, toner blasts and increasingly dangerous environmental hazards.

Players must work together, avoid attacks, collect ammunition and manage their time to jam the printer before its Involuntary Redundancy countdown runs out.

The game is designed primarily for solo play, with multiplayer support making the encounter easier overall while introducing additional coordination and chaos.

## 1.2 Design Pillars

1. **Simple to understand:** Players should understand the basic objective within moments.
2. **Easy to pick up:** Movement, aiming and throwing should feel intuitive.
3. **Chaotic but fair:** Attacks should be clearly telegraphed and avoidable through good movement.
4. **Cooperative:** Players benefit from working together, but no mechanic should require multiple players to progress.
5. **Humorous:** The office setting, printer personality, signage and awards should create a consistent comedic tone.
6. **Manageable scope:** Prioritise a functional game-jam submission over unnecessary complexity.

## 1.3 Target Player Count

- Designed around one player.
- Supports multiple simultaneous participants.
- Larger groups should make the fight easier overall, with difficulty scaling preventing the encounter from becoming trivial.
- Spectators can watch without participating.

Exact player limits remain subject to technical and gameplay testing. Scaling: see 6.4.

---

# 2. Setting and Visual Direction

## 2.1 Overall Environment

The game takes place inside a single office building.

The building contains two main areas:

- An elevated Executive Lounge.
- A large open-plan office floor that serves as the boss arena.

The Executive Lounge overlooks the arena through large observation windows.

This creates a deliberate contrast between the luxurious executives watching comfortably above and the employees dealing with the chaos below.

## 2.2 Visual Style

The game uses a bright, colourful, cartoon-like low-poly 3D aesthetic.

The office should remain recognisable and believable, with exaggerated proportions and playful details.

### Arena

The arena is a circular office floor arranged around the central printer.

Visual elements include:

- Light-coloured walls and flooring.
- Blue and grey cubicle partitions.
- Wooden or laminate desks.
- Colourful office chairs.
- Filing cabinets and storage.
- Meeting tables.
- Photocopiers and other office equipment.
- Office bins and paper supplies.

Furniture is arranged to create a small, easily navigable maze with corridors, cover and bottlenecks.

The arena should remain visually clear, prioritising gameplay readability over decorative clutter.

### Executive Lounge

The lounge is an elevated observation room with large windows overlooking the arena. It retains a luxurious executive-lounge aesthetic, with polished fittings, a corporate message board and humorous notices, posters and internal memos. Most environmental humour will be concentrated here rather than scattered throughout the arena.

**Confirmed layout:** The room has solid flooring along both sides, forming a conference-room area around a full-length central glass viewing strip. The glass is transparent, not frosted, and creates a large platform for looking down into the arena. The solid side areas contain a long conference table, comfortable executive chairs, a small self-service bar and plants. These furnishings are spaced to keep the room comfortable and uncluttered. The room is enclosed and reaches halfway over the arena; the solid sides are half the width of the glass. From the spawn, with closed elevators behind it, the conference table and a closed corner executive office are on the left, the bar and lounging chairs on the right, and telescopes stand at the far window so executives can keep an eye on their employees. Large observation windows remain part of the room.

At the far end of the lounge, toward the windows, sits the central participation station. It is clearly visible at a glance and large enough for the group to use, while remaining proportionate to the room and not dominating it.

---

# 3. The Boss: Office Printer

## 3.1 Appearance

The boss is an oversized commercial multifunction office photocopier.

It should resemble a large floor-standing office machine, with exaggerated cartoon proportions.

Features include:

- Large front-facing display acting as its face.
- Multiple paper trays.
- Output and finishing sections.
- Mechanical moving parts.
- Paper-feed mechanisms.
- Expressive screen animations.

The printer should remain recognisable as a printer rather than becoming a humanoid robot.

It is stationary in the centre of the arena.

## 3.2 Personality

The printer has no spoken dialogue.

Its personality is communicated through:

- Expressive facial animations.
- Humorous error messages.
- Warning symbols.
- Mechanical whirring and rattling.
- Electronic beeps and error tones.
- Increasingly frantic movements and sounds.

Example messages:

- `PAPER FEED ERROR`
- `UNAUTHORISED PAPER HANDLING DETECTED`
- `EMPLOYEE PRODUCTIVITY BELOW ACCEPTABLE LEVEL`
- `TONER LEVELS CRITICAL`
- `HUMAN INTERFERENCE DETECTED`
- `PAPER JAM: SYSTEM FAILURE`

Its expressions become increasingly angry as the encounter progresses.

---

# 4. Player Controls and Camera

## 4.1 Controls

| Input            | Action               |
| ---------------- | -------------------- |
| WASD             | Move                 |
| Mouse movement   | Aim                  |
| Left mouse click | Throw one paper ball |

Players can move and throw simultaneously.

Movement speed is constant. There is no sprint, stamina system or speed button.

Players cannot jump in the arena (jumping still works in the Executive Lounge), so dodging relies on movement only. Attacks, cover and obstacles are designed around ground-level movement and must never require or reward a jump.

## 4.2 Movement

Movement is world-relative, even while the arena floor rotates.

W always moves towards the top of the arena view, with A, S and D retaining their corresponding directions.

Players can move independently against the rotating floor.

Player-to-player collision is enabled, allowing players to obstruct one another and creating additional coordination pressure.

## 4.3 Camera

The game uses a slightly angled top-down camera.

The camera follows the player while attempting to keep the printer partially visible.

The intention is to show the nearest edge of the printer up to approximately its centre without losing the player's position.

The camera should not be fully vertical or isometric.

**Technical prototype required:** Custom camera framing and tracking behaviour.

## 4.4 Player Appearance

Players use their own Decentraland avatars.

There is no enforced clothing requirement.

An optional matching office suit wearable may be considered in future development, but is not part of the initial scope.

---

# 5. Arena Layout

## 5.1 General Arrangement

The arena is circular, with the printer at its centre.

The surrounding office furniture is arranged radially to create a recognisable office layout with several navigable work areas.

Proposed areas:

1. **North — Desk Department:** Two banks of desks, rows, shared walkways and cubicle dividers.
2. **South-East — Administration:** Filing cabinets, desks and storage, with tighter passages.
3. **South-West — Meeting and Support:** Meeting tables, photocopier and additional workstations.

These areas should create natural routes around the arena without making navigation unnecessarily complicated.

## 5.2 Obstacles

Desks, cubicle walls and designated solid furniture are obstacles.

- Furniture is permanent.
- Furniture does not move independently.
- Furniture is not destructible.
- Furniture remains in the same relative positions throughout all three stages.
- Furniture rotates with the floor during Stages 2 and 3.

Nothing gives cover from the printer's attacks: Paper Spray, Staple Burst and Toner Blast all pass through furniture (owner decision, 29 Nov 2026).

## 5.3 Paper Supplies

Loose paper bundles are scattered around predefined positions in the arena.

Each bundle provides three paper balls.

A collected bundle reappears 10 seconds after it is taken, so players can always find enough paper (owner decision, 27 Nov 2026).

When arena supplies run low, emergency paper bundles fall from above at randomly selected predefined safe positions.

Emergency drops have visible landing markers or shadows.

They replenish the arena supply rather than automatically giving ammunition to every player.

## 5.4 Trash Cans

Trash cans are ordinary unlit office bins at the beginning of the encounter.

From Stage 2 onwards, they ignite when the rotating fire walls pass over them.

Once ignited, they remain alight for the rest of the encounter.

- Fire remains confined to the bin.
- Fire does not spread.
- There is no floor damage.
- Players take damage only when physically touching a burning bin.

Damage from touching a burning bin: 15 HP (owner decision 2026-11-29).

---

# 6. Core Combat Mechanics

## 6.1 Objective

Players must fill the printer's Jam Meter to 100%.

The Jam Meter represents the printer becoming increasingly obstructed by paper.

It is not a conventional boss health bar.

Progress carries across all three stages. It only drops back, to the start of the stage just played, when an Activation Phase times out (see 10.3).

## 6.2 Paper Ammunition

Each player can carry a maximum of five paper balls.

- Each paper bundle provides three paper balls.
- Maximum ammunition capacity is five.
- One paper ball is consumed per throw.
- Missed paper balls disappear when they hit the floor or an obstacle.
- Paper balls cannot be recovered after being thrown.

## 6.3 Aiming and Throwing

Players aim by moving the mouse cursor over the arena floor.

A simple circular reticle appears beneath the cursor.

Each left mouse click throws one paper ball towards the cursor position.

Paper balls follow a visible arc so players can track their trajectory.

Shots should land exactly where aimed, without random inaccuracy or homing.

A short firing cooldown prevents continuous rapid throwing.

The exact cooldown duration remains to be determined.

## 6.4 Successful Hits

Every successful paper ball hit increases the Jam Meter.

A paper ball thrown over a burning bin, at any height, catches fire; no precise aim is needed (owner 2026-11-29).

Burning paper balls provide additional Jam Meter progress and briefly trigger a burning visual effect on the printer.

There is no separate damage-over-time mechanic.

Contribution per hit (owner, 29 Nov 2026): with one player, a normal hit adds 1.75%. Each extra player in the arena raises the number of hits needed by 75% of the solo number, so a hit adds 1.75% / (1 + 0.75 x (players - 1)). It is the same in every stage. A burning ball adds 1.5 times as much as a normal one.

After a failed Activation Phase the 1.75% becomes 2.75%, then 3.75% and at most 4.75% for further failures in a row (before the player scaling), so players get back to the Activation Phase sooner. It returns to 1.75% once an Activation Phase succeeds. Players are not told.

---

# 7. Boss Attacks

All attacks are based on predetermined patterns rather than targeting individual players.

Every attack displays a warning on the printer's screen before execution.

The warning period is 1.5 seconds.

There are no separate HUD attack indicators.

## 7.1 Paper Spray

**Role:** Primary damaging attack.

The printer displays a paper-feed warning before firing.

It then releases three consecutive directional fans of paper.

- Each fan is 1 arc of sheets in Stage 1, 2 arcs in Stage 2 and 3 arcs in Stage 3, one close behind the other and slightly offset (owner decision, 29 Nov 2026).
- The sheets are slow, and there is room for a player to pass between them and between the arcs.
- Each fan follows a predetermined direction.
- Different directions are used between bursts.
- Brief pauses separate the bursts.
- Players must dodge; there is no cover.

The sheets pass through furniture, walls and everything else (owner decision, 29 Nov 2026).

Damage: 15 HP per hit (owner decision 2026-11-29).

## 7.2 Staple Burst

The printer displays a staple warning.

The printer fires staples up like mortar shots. It aims at the players: one line of staples runs from the printer to the edge of the arena through each player's position (owner decision, 29 Nov 2026).

A pulsing red crosshair shows where each staple will land. The lines turn with the floor, so a player who stands still is hit.

Staples land one after another, outwards. Each hurts only players in its crosshair as it lands. Players must move off the line.

- Staples ignore furniture cover.
- Players hit by staples are pinned for two seconds.
- Pinned players can still aim and throw.

Damage: 10 HP (owner decision 2026-11-29).

## 7.3 Toner Blast

Introduced in Stage 2.

The printer displays a toner warning before releasing a single expanding circular wave.

Players caught by the wave are thrown backwards through the maze walls, less far the further out the wave reaches them (owner decision 2026-11-29): from inside the first ring wall to about the third, from the second only to just past the third. The wave stops at the third ring wall.

There are no persistent toner puddles or slowing effects in the initial version.

Damage: 5 HP for the scheduled wave; none for the purple circle (owner decision 2026-11-29).

**Purple circle (owner decision 2026-11-29):** in every stage, in addition to the scheduled attacks, any player inside the purple circle around the printer (radius 10.4 m, not drawn) sets off a Toner Blast that stops at the circle. Players it reaches are launched through the air through the maze walls and come down between the second and third ring walls, with controls disabled until they land. It may overlap a scheduled attack.

## 7.4 Attack Recovery

Paper Spray comes every 9 / 8.5 / 8 s in Stages 1 / 2 / 3, with one other attack starting halfway between two of them (owner decision 2026-11-29; replaces the recovery period).

Attacks start one at a time, but Paper Spray's last sheets may still be flying when the next attack lands.

More aggressive combinations may be considered as a future enhancement if testing shows that the fight is too easy.

---

# 8. Rotating Arena and Fire Walls

## 8.1 Introduction

The rotating hazards are introduced at the beginning of Stage 2.

Three fire walls extend radially from equally spaced points around the printer to the outer edge of the arena.

They are always separated by 120 degrees.

## 8.2 Rotation

- Fire walls rotate clockwise around the stationary printer.
- The entire arena floor rotates anticlockwise.
- The office furniture, paper supplies, bins and activation panels rotate with the floor.
- Players standing on the floor are automatically carried by its rotation.
- Players can move independently against the rotation.

The floor and fire walls are separate rotating assemblies.

## 8.3 Fire Wall Damage

Contact with a fire wall causes heavy instant damage.

Confirmed damage: 50 HP from a 100 HP player health pool.

There is no damage-over-time effect.

## 8.4 Stage Progression

Stage 2 introduces slow rotation.

Stage 3 increases the rotation speed of both the floor and fire walls, and the floor randomly reverses direction (the fire walls reverse with it; see §9.6).

The fire walls stop during Activation Phases.

**Technical prototype required:**

- Rotating floor carrying player avatars correctly.
- Independent floor and fire-wall rotation.
- Collision between players and fire walls.
- Interaction between player movement and rotating furniture.
- Accurate collision around the rotating assembly.

---

# 9. Encounter Structure

The encounter consists of three boss stages separated by two Activation Phases.

## 9.1 Jam Meter Progression

The Jam Meter is divided into three equal sections.

| Progress     | Encounter phase    |
| ------------ | ------------------ |
| 0–33.33%     | Stage 1            |
| 33.33%       | Activation Phase 1 |
| 33.33–66.67% | Stage 2            |
| 66.67%       | Activation Phase 2 |
| 66.67–100%   | Stage 3            |
| 100%         | Printer defeated   |

The meter remains continuous throughout the encounter.

The printer cannot be damaged during Activation Phases.

## 9.2 Stage 1 — Initial Malfunction

- Printer uses Paper Spray and Staple Burst.
- Arena floor remains stationary.
- No fire walls are active.
- Trash cans remain unlit.
- Printer has its least aggressive screen expression.

## 9.3 Activation Phase 1

Players must activate the required number of panels.

All boss attacks and environmental hazards stop.

The floor and fire walls stop rotating.

## 9.4 Stage 2 — Escalation

- Three radial fire walls appear.
- Fire walls rotate clockwise.
- Arena floor rotates anticlockwise.
- Both begin slowly.
- Trash cans ignite as fire walls pass over them.
- Toner Blast is introduced.
- Printer looks annoyed on its screen and shakes a little (owner decision, 29 Nov 2026).
- Paper reams drop at predefined points, creating additional obstacles in a grid formation.

## 9.5 Activation Phase 2

The same panel activation mechanic is used.

All attacks and rotating hazards stop.

## 9.6 Stage 3 — Full Office Meltdown

- Floor rotation increases.
- Fire-wall rotation increases.
- The floor reverses direction at random moments (owner decision 2026-11-28): a short, quick slowdown to a stop, then a quick build-up to full speed the other way, much faster than the normal stop/start ramp (about 1.3 s in all). The printer screen warns "FLOOR REVERSING" just before. The fire walls reverse with it, so they always turn opposite to the floor.
- Trash cans lit in Stage 2 stay lit, so the burning hazards add up.
- Existing attacks become more frequent.
- Attack patterns become more hectic.
- Printer looks angry on its screen, fumes (steam from both sides of its head) and shakes violently (owner decision, 29 Nov 2026).

The exact additional Stage 3 mechanics remain open, with a preference for increasing the intensity of existing mechanics rather than adding entirely new systems.

---

# 10. Activation Phases

Activation Phases are short transitions between boss stages.

Six activation panels are positioned around the arena (owner layout, 28 Nov 2026).

Panels are attached to the rotating floor.

When an Activation Phase begins, the floor and fire walls slow to a stop. Panels light only once the floor has stopped.

## 10.1 Required Panels

One panel is lit per participant — a player in the arena when Stage 1 starts. Spectators in the lounge do not count. With one participant, one panel is needed.

Only a lit panel counts. A panel is held while a player stands on it; no button press or hold is needed.

## 10.2 Panel Behaviour

During an Activation Phase:

- The lit panels are chosen at random.
- Lit panels pulse neon green, taking about 2.5 seconds to go from off to fully lit and back to off.
- The lit panels stay the same for the whole Activation Phase (owner decision, 29 Nov 2026).
- A lit panel with a player on it glows steady green; stepping off releases it.
- While panels are lit, electricity keeps running along the cable from the printer to every lit panel, and the panel crackles, so players can find it. This includes panels already held (owner decision, 29 Nov 2026).
- It stops once every lit panel is occupied. Electricity then runs back from all of them to the printer at the same time (owner decision, 29 Nov 2026).
- The HUD shows one slot per required panel; a slot turns green and reads "OCCUPIED" while that many panels are held.

The Activation Phase succeeds only when every lit panel is occupied at the same moment, so each player must stand on a different panel (owner decision, 28 Nov 2026). From then it can no longer fail by timeout or by stepping off. The next boss stage begins, with its announcement, only when the last electricity reaches the printer (owner decision, 28 Nov 2026), and the floor speeds back up to its stage speed.

With one participant a single panel is needed, so solo play never needs a second player. If participants leave the arena during the battle, the number of lit panels drops to the players still in the arena.

## 10.3 Timeout

An Activation Phase times out 9 seconds after the panels light (owner decision, 29 Nov 2026). The Jam Meter then reverts to the start of the stage just played, and that stage runs again, with each hit adding more (see 6.4).

---

# 11. Player Health and Respawning

## 11.1 Health

Initial player health pool: 100 HP.

Health is displayed as a simple HUD bar.

There are no health pickups, passive regeneration, armour or equipment statistics in the initial version.

## 11.2 Damage

| Source       |                                  Damage |
| ------------ | --------------------------------------: |
| Fire wall    |                       50 HP — confirmed |
| Paper Spray  |                       15 HP — confirmed |
| Staple Burst |                       10 HP — confirmed |
| Toner Blast  | 5 HP — confirmed (purple circle: none) |
| Burning bin  |           15 HP on contact — confirmed |

## 11.3 Knockout and Respawn

When health reaches zero:

1. Player is knocked out.
2. Player waits three seconds.
3. Player respawns at a designated spawn point.
4. Health is restored to 100 HP.
5. Player receives two seconds of invulnerability.

Respawns are unlimited.

There is no lives system.

The respawn location should be a designated safe position between fire-wall paths.

The precise relationship between the respawn point and rotating floor requires testing.

Players cannot take damage during Activation Phases because attacks and environmental hazards are paused.

---

# 12. Involuntary Redundancy Countdown and Win/Lose Conditions

## 12.1 Countdown

A single Involuntary Redundancy countdown governs the entire encounter.

Initial target duration: five minutes.

The countdown:

- Starts when the encounter begins.
- Continues through all three stages.
- Continues during Activation Phases.
- Never pauses.

The five-minute duration is a starting point for playtesting.

## 12.2 Victory

Players win if the Jam Meter reaches 100% before the countdown expires.

Victory sequence:

1. Printer performs its final malfunction animation.
2. Shutdown sound plays.
3. Screen displays `PAPER JAM` or a similar system failure message.
4. Victory message appears.
5. Post-fight awards and performance screen appears.
6. Players have a short period to view their results.
7. Everyone returns automatically to the Executive Lounge.

## 12.3 Failure

Players lose if the countdown reaches zero before the Jam Meter reaches 100%.

Failure sequence:

1. Printer completes its Involuntary Redundancy sequence.
2. Printer stops attacking.
3. Dramatic failure animation and sound effect play.
4. Humorous corporate failure message appears.
5. All participants return to the Executive Lounge.
6. Encounter resets.

There is no restart button on the failure screen. Players can opt into a new encounter at the participation station.

The printer's actual Involuntary Redundancy objective and narrative explanation remain open for future design.

---

# 13. Lobby and Participation

## 13.1 Executive Lounge

All players initially enter the Executive Lounge.

They can:

- Explore the room.
- Read the message board.
- View the arena through the observation windows and the transparent glass viewing platform.
- Join the next encounter.
- Remain as spectators.

## 13.2 Participation Station

The central participation station, a small machine in the printer's style with a big red button, sits at the far end of the lounge toward the windows. It is easy to spot from across the room without dominating the space, and invites players to participate in the next encounter.

Participation is voluntary.

Entering the lounge does not automatically enrol a player.

Once somebody joins, the station's screen shows who is in and the countdown ("You're in - starts in 10" to a player who has joined); on the HUD only the seconds left appear.

Players can opt in or withdraw during the pre-start countdown.

At least one participant is required for the countdown to proceed.

If everyone withdraws, the countdown is cancelled.

When the countdown reaches zero:

- Participant list locks.
- No new players can join the active encounter.
- Participants are deployed together into the arena.
- The Involuntary Redundancy countdown begins.

## 13.3 Deployment

Players spawn at positions between the three eventual fire-wall paths.

With multiple participants, players are distributed evenly around the central printer.

The fire walls are inactive during Stage 1, but their future paths determine the intended spawn positions.

## 13.4 Spectators

Players who do not participate remain in the Executive Lounge.

Spectators can watch through the observation windows.

They cannot:

- See participant HUD information.
- See the Jam Meter or stage information.
- See the Involuntary Redundancy countdown.
- Interact with the encounter.
- Influence the fight.

## 13.5 Disconnects

If a participant disconnects:

- The encounter continues.
- Difficulty scaling drops to the participants still in the arena (after about 3 seconds); it affects only later hits (owner, 29 Nov 2026).
- Disconnected players cannot rejoin the active encounter.
- Reconnecting players return to the lounge as spectators.
- A participant who reloads the scene also returns to the lounge.
- If no participants remain in the arena (all disconnected, reloaded or left) for about 3 seconds, the encounter stops and resets for the next opt-in.

Outside an encounter the arena floor is stationary; it only starts turning once the battle begins.

---

# 14. HUD and User Interface

The HUD should be minimal and unobtrusive.

| Position     | Information             |
| ------------ | ----------------------- |
| Top centre   | Three-section Jam Meter |
| Top right    | Involuntary Redundancy countdown      |
| Bottom right | Paper ammunition        |
| Bottom right | Player health, directly under the ammunition (the bottom left is covered by the Explorer chat) |
| Top centre, under the Jam Meter | Announcements and, during Activation Phases, panel slots and the activation countdown |

The HUD is drawn as low-poly office objects in the cover's lettering (30 Nov 2026; mock-ups in `docs/ui-mockup/`):

- Jam Meter: a printer front whose three windows fill with crumpled paper, beside the printer's face for the current stage.
- Countdown: a pink slip that turns red for the last 30 seconds.
- Ammunition: paper balls in a tray, one per sheet, and "NO PAPER" when it is empty.
- Health: a staff badge with the player's own picture.
- Announcements: a page feeding out of a printer slot, just under the Jam Meter. The boss's name hides while one is showing.
- Join countdown: a sticky note.

The Jam Meter remains visible throughout the encounter and fills continuously across its three sections. It shows no percentage (owner, 29 Nov 2026).

The HUD should not obscure the arena or interfere with mouse aiming.

---

# 15. Sound Design

The game includes both background music and sound effects.

## 15.1 Background Music

Quirky, upbeat, office-themed music plays during combat.

The music becomes progressively more frantic in Stages 2 and 3.

## 15.2 Printer Sounds

- Mechanical whirring.
- Paper feeding.
- Staple firing.
- Warning beeps.
- Error tones.
- Rattling and grinding.
- Increasingly frantic mechanical noises.

## 15.3 Combat Sounds

- Paper ball throws and impacts.
- Staple impacts.
- Toner blast.
- Fire-wall effects.
- Burning bin effects.

## 15.4 Interface Sounds

- Paper collection.
- Panel activation.
- Countdown warnings.
- Participation station.
- Award notifications.

## 15.5 Victory and Failure

Victory and failure each have distinctive musical stings and printer shutdown/failure sounds.

No spoken dialogue is required.

---

# 16. Post-Fight Awards

After victory, players receive a short performance and awards screen.

The awards are purely for recognition and have no gameplay effect.

## 16.0 Results Screen (owner, 30 Nov 2026)

Every participant gets a printed performance review after victory or failure. The time taken is the most prominent thing on it. It also shows balls thrown, balls hit (with accuracy), times knocked out, damage taken, a score and a rank. A ball that reaches the printer after a stage has ended doesn't count as thrown.

The score is out of 100:

- **Time, 50 points:** all of them at the fastest win the rules allow (about 32 seconds solo), counting down evenly to none at five minutes.
- **Accuracy, 30 points:** share of balls thrown that hit.
- **Damage, 20 points:** all of them with no damage, none at 300.

| Rank | S | A | B | C | D | F |
| --- | --- | --- | --- | --- | --- | --- |
| Score | 90+ | 75+ | 60+ | 45+ | below 45 | any failure |

Two or more knockouts cap the rank at B, whatever the score; the page then says "MAX RANK B" beside the knockouts (owner, 30 Nov 2026).

The fastest win assumes nobody misses, waits for paper or runs to a panel. Time is shared by the team; the other numbers are the player's own. The awards below are not built.

## 16.1 Competitive Awards

These are awarded to the player with the highest result in each category.

- **Heavy Hitter:** Most Jam Meter contribution.
- **Office Athlete:** Most distance travelled.
- **Close Shave:** Most near-dodges.
- **Untouchable:** Least damage received.
- **Paper Pusher:** Most successful paper-ball hits.
- **Team Player:** Most paper collected for the team.

## 16.2 Solo Performance

Solo players receive a personal performance report instead of competing against other players.

Near-dodge detection is optional if it proves too difficult to implement reliably.

There are no unlockable titles, cosmetics, badges or gameplay rewards.

---

# 17. Restart and Reset Behaviour

Every encounter must reset fully before the next attempt.

Reset includes:

- Boss state and animations.
- Jam Meter.
- Involuntary Redundancy countdown.
- Player health.
- Player ammunition.
- Paper bundles.
- Emergency paper drops.
- Rotating floor.
- Fire walls.
- Burning bins.
- Activation panels.
- Stage progression.
- Paper-ream obstacles.

Victory and failure both return participants to the Executive Lounge before the next encounter.

---

# 18. Development Approach and Technical Considerations

## 18.1 Development Tools

The game will be developed using:

- Decentraland Creator Hub.
- Decentraland SDK7 functionality where required.
- AI assistance for generating and modifying TypeScript.
- Existing Decentraland assets initially.

The user is not expected to write code manually.

## 18.2 Multiplayer Synchronisation

The game requires a shared source of truth for:

- Boss state.
- Jam Meter.
- Encounter countdown.
- Stage progression.
- Attack timing.
- Paper pickups.
- Ammunition-related events.
- Activation panels.
- Victory and failure states.

The implementation must ensure all participants see consistent encounter behaviour.

## 18.3 Technical Prototypes

The following mechanics should be tested early before committing to the full implementation:

1. Custom angled top-down camera.
2. Mouse-to-world aiming and projectile trajectory.
3. Rotating arena carrying player avatars.
4. Player movement against rotating floor.
5. Player-to-player collision.
6. Independent rotation of fire walls and floor.
7. Collision and damage from rotating fire walls.
8. Multiplayer synchronisation of boss and encounter state.
9. Spectator visibility and participant-only HUD.
10. Returning all participants to the lobby together.

Technical feasibility should be established through small prototypes before building the complete encounter.

---

# 19. Open Questions and Provisional Values

The following items require further decisions or playtesting.

| Item                               | Current position                  |
| ---------------------------------- | --------------------------------- |
| Involuntary Redundancy countdown                 | Five minutes — initial target     |
| Player-count scaling               | 75% more hits per extra player — confirmed |
| Jam Meter contribution             | 1.75% per hit solo, +1% per failed activation — confirmed |
| Burning paper bonus                | 1.5x — confirmed                  |
| Paper throw cooldown               | TBD                               |
| Paper Spray damage                 | 15 HP — confirmed                 |
| Staple Burst damage                | 10 HP — confirmed                 |
| Toner Blast damage                 | 5 HP — confirmed                  |
| Burning bin damage                 | 15 HP — confirmed                 |
| Activation Phase timeout           | 9 s, Jam Meter reverts — confirmed |
| Emergency paper drop frequency     | TBD                               |
| Paper ream placement and behaviour | Needs refinement                  |
| Exact Stage 3 escalation           | Needs refinement                  |
| Maximum player count               | TBD                               |
| Optional office suit wearable      | Future consideration              |

---

# 20. Development Priorities

The initial build should prioritise a playable and reliable core experience.

## Minimum Viable Product

1. Executive Lounge layout, transparent full-length glass viewing platform, solid-sided conference area and observation windows.
2. Participation station and deployment.
3. Basic arena layout and central printer.
4. Player movement and camera.
5. Paper collection and throwing.
6. Jam Meter and Involuntary Redundancy countdown.
7. Basic printer attacks.
8. Player health and respawning.
9. Three-stage encounter progression.
10. Activation panels.
11. Rotating floor and fire walls.
12. Victory and failure sequences.
13. Return-to-lobby and full encounter reset.

## Secondary Priorities

- More detailed printer animations.
- Additional sound effects.
- Emergency paper drops.
- Paper ream obstacles.
- Full awards system.
- More elaborate lobby signage.
- Near-dodge tracking.

## Future Enhancements

Any additional mechanics, cosmetics, unlockables or more complex attack combinations should be considered only after the core game is stable and fun.

---

**End of Draft v0.1**
