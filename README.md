<p align="center">
  <img src="docs/images/thumbnail.jpg" alt="The circular office maze seen from above, with the giant printer boss at its centre" width="800">
</p>

# Paper Jam Panic

**A cooperative boss fight against a malfunctioning office printer, built in Decentraland for the November 2026 Decentraland Game Jam.**

You and your co-workers are dropped into a chaotic open-plan office to face **POSP, Destroyer of Workplaces**. Your only weapon is paper: scavenge it, throw it, and jam the printer before the Involuntary Redundancy countdown runs out. The fight is designed around one player and also supports groups.

## How to play

1. **Join:** use the participation terminal in the Executive Lounge, or stay up there and watch.
2. **Collect paper:** each bundle gives three paper balls, and you can carry up to five.
3. **Fill the Jam Meter:** hit the printer with paper balls until the meter reaches 100%.
4. **Survive:** take cover, dodge attacks and stay out of the fire walls. If you are knocked out, you respawn after three seconds.
5. **Beat the clock:** you have five minutes.

| Input      | Action             |
| ---------- | ------------------ |
| WASD       | Move               |
| Mouse      | Aim                |
| Left click | Throw a paper ball |

## The fight

| Phase | What happens |
| --- | --- |
| **Stage 1** | Paper Spray and Staple Burst. The floor is still. |
| **Activation Phase** | Attacks stop. Stand on every lit floor panel at the same time to continue. |
| **Stage 2** | The floor starts to rotate, three fire walls sweep the arena, and Toner Blast joins in. |
| **Activation Phase** | The panels again. Run out of time and the previous stage is replayed. |
| **Stage 3** | Everything is faster, and the floor reverses direction at random (watch the printer's screen). |

**The printer's attacks**

- **Paper Spray:** three fans of paper. Furniture blocks it.
- **Staple Burst:** lines of staples, marked on the floor first. A hit pins you in place.
- **Toner Blast:** an expanding wave that knocks you back. Get too close to the printer and it launches you over the maze.
- **Fire walls:** 50 damage from your 100 health.

## Screenshots

| | |
| --- | --- |
| ![The printer boss towering over wrecked office furniture](docs/images/boss-portrait.jpg) | ![The office in darkness, with electricity running along the cables to the printer](docs/images/blackout.jpg) |

## Features

- Server-authoritative multiplayer: the server runs the encounter, ammunition, health and attack schedule
- A rotating office maze with desks, cubicles and a meeting room
- An angled top-down arena camera with mouse-aimed throwing
- An Executive Lounge for joining the fight or spectating from above
- Victory, failure and a full encounter reset

The [Game Design Document](docs/GDD.md) covers the full design, including ideas that are not in the current build, such as burning bins, emergency paper drops, sound and post-fight awards.

## Project structure

| Path | Contents |
| --- | --- |
| `src/index.ts` | Entry point for both the client and the server |
| `src/server/` | Server logic: encounter, combat, health, attacks |
| `src/systems/` | Client systems: camera, floor rotation, throwing, attacks, lounge, effects |
| `src/shared/` | Schemas and attack patterns used by both sides |
| `src/config/` | Game tuning and generated arena layout |
| `src/ui/`, `src/themes/` | HUD and crosshair |
| `assets/` | Models, images, fonts and asset packs |
| `blender/` | Blender sources and the scripts that build the arena and printer |
| `docs/` | Game Design Document and README images |

## Running locally

Open the project folder in the [Decentraland Creator Hub](https://decentraland.org/download/creator-hub) and press **Preview**, or use the command line:

```bash
npm install
npm run start
```

## Credits

The printer boss, activation panels, ammo piles, cables and other custom props were made for this project in Blender.

| Asset | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Furniture Kit 2.0](https://kenney.nl/assets/furniture-kit) | [Kenney](https://kenney.nl) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) ([notice](assets/kenney_furniture-kit/License.txt)) | Office furniture and walls |
| [KayKit: Furniture Bits 1.0](https://kaylousberg.itch.io/furniture-bits) | [Kay Lousberg](https://www.kaylousberg.com) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) ([notice](assets/KayKit_Furniture_Bits_1.0_FREE/License.txt)) | Cabinets and cacti |
| [DUCK UI Component Kit](https://www.npmjs.com/package/@stom66/dcl-ui-component-kit) | stom66 | MIT | HUD and stock UI textures |
| [Font Awesome Free](https://fontawesome.com) | Fonticons, Inc. | [Icons: CC BY 4.0](https://fontawesome.com/license/free) | Icon texture atlas bundled with DUCK |
| [game-icons.net](https://game-icons.net) | Lorc, Delapouite and contributors | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), some CC0 ([full credits](assets/fonts/LICENSE-game-icons.md)) | Icon font bundled with DUCK (converted from SVG) |
| [Decentraland SDK7](https://github.com/decentraland/js-sdk-toolchain) | Decentraland Foundation | Apache 2.0 | Scene runtime |

Icons made by Lorc, Delapouite and contributors. Available on https://game-icons.net (CC BY 3.0).

## License

This project is licensed under the [GNU General Public License v3.0](COPYING.txt). Third-party assets keep their own licences, listed above.
