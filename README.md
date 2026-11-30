<p align="center">
  <img src="docs/images/itch/1-tower-at-dusk.jpg" alt="A round office maze on top of a tower in a city at dusk, with the giant printer boss at its centre" width="800">
</p>

# Paper Jam Panic

**A cooperative boss fight against a malfunctioning office printer, built in Decentraland for the November 2026 Decentraland Game Jam.**

You and your co-workers are dropped into a chaotic open-plan office to face **POSP, Destroyer of Workplaces**. Your only weapon is paper: scavenge it, throw it, and jam the printer before the Involuntary Redundancy countdown runs out. The fight is designed around one player and also supports groups.

**[Play it in Decentraland](https://decentraland.org/jump/?realm=rgl35.dcl.eth)** (World: `rgl35.dcl.eth`)

## How to play

1. **Join:** use the participation station in the Executive Lounge, or stay up there and watch.
2. **Collect paper:** each bundle gives three paper balls, and you can carry up to five.
3. **Fill the Jam Meter:** hit the printer with paper balls until the meter reaches 100%.
4. **Stand on the lit panels:** when the attacks stop, every player holds one, all at the same time.
5. **Survive:** keep moving, dodge attacks and stay out of the fire walls. Furniture won't protect you. If you are knocked out, you respawn after three seconds.
6. **Beat the clock:** you have five minutes.

New here? Read the [workplace safety briefing](docs/TUTORIAL.md).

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
| **Stage 2** | The floor starts to rotate, three fire walls sweep the arena, and the printer adds Toner Blast to its attacks. |
| **Activation Phase** | The panels again. Run out of time and the previous stage is replayed. |
| **Stage 3** | Everything is faster, and the floor reverses direction at random (watch the printer's screen). |

**The printer's attacks**

- **Paper Spray:** bursts of red-edged sheets that fly through furniture. Slip between them.
- **Staple Burst:** staples fired into the air like mortar shells, aimed at every player. Red crosshairs mark where they land, and a hit pins you in place.
- **Toner Blast:** an expanding wave that knocks you back. Get too close to the printer, in any stage, and it launches you over the maze.
- **Fire walls:** 50 damage from your 100 health. They also set the waste baskets alight: throw paper over a burning basket and the hit counts 1.5 times.

## Screenshots

| | |
| --- | --- |
| ![The angry printer boss blowing steam over wrecked office furniture](docs/images/itch/2-the-boss.png) | ![Four co-workers facing the printer boss](docs/images/itch/3-standoff.png) |
| ![The Executive Lounge, with a glass floor over the arena and the button that joins the fight](docs/images/itch/4-executive-lounge.png) | ![The office in darkness, with electricity running along the cables to the printer](docs/images/itch/5-blackout.png) |

Staged in the game with camera lighting and stand-in players.

## Features

- Server-authoritative multiplayer: the server runs the encounter, ammunition, health and attack schedule
- A rotating office maze with desks, cubicles and a meeting room, on the fifth floor of a tower
- A low-poly city and dusk sky around the arena
- An angled top-down arena camera with mouse-aimed throwing
- An Executive Lounge for joining the fight or spectating from above
- Sound effects for every attack, hit and panel, and battle music that speeds up with each stage
- A results screen with your time, throws, knockouts and a rank
- Victory, failure and a full encounter reset

The [Game Design Document](docs/GDD.md) covers the full design, including ideas that are not in the current build, such as emergency paper drops and post-fight awards.

## Project structure

| Path | Contents |
| --- | --- |
| `src/index.ts` | Entry point for both the client and the server |
| `src/server/` | Server logic: encounter, combat, health, attacks |
| `src/systems/` | Client systems: camera, floor rotation, throwing, attacks, lounge, effects, audio |
| `src/shared/` | Schemas and attack patterns used by both sides |
| `src/config/` | Game tuning and generated arena layout |
| `src/ui/`, `src/themes/` | HUD and crosshair |
| `assets/` | Models, images, fonts, sounds and asset packs |
| `blender/` | Blender sources and the scripts that build the arena and printer |
| `tools/` | Scripts that generate textures, models, sound clips and the tutorial signs |
| `docs/` | Design documents, tutorial and images |

## Running locally

Open the project folder in the [Decentraland Creator Hub](https://decentraland.org/download/creator-hub) and press **Preview**, or use the command line:

```bash
npm install
npm run start
```

## Credits

The printer boss, activation panels, ammo piles, cables, city, sky, Executive Lounge and other custom props were made for this project in Blender. The posters and safety signs were made for it too.

| Asset | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Furniture Kit 2.0](https://kenney.nl/assets/furniture-kit) | [Kenney](https://kenney.nl) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) ([notice](assets/kenney_furniture-kit/License.txt)) | Office furniture and walls |
| [KayKit: Furniture Bits 1.0](https://kaylousberg.itch.io/furniture-bits) | [Kay Lousberg](https://www.kaylousberg.com) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) ([notice](assets/KayKit_Furniture_Bits_1.0_FREE/License.txt)) | Cabinets and cacti |
| [DUCK UI Component Kit](https://www.npmjs.com/package/@stom66/dcl-ui-component-kit) | stom66 | MIT | HUD and stock UI textures |
| [Font Awesome Free](https://fontawesome.com) | Fonticons, Inc. | [Icons: CC BY 4.0](https://fontawesome.com/license/free) | Icon texture atlas bundled with DUCK |
| [game-icons.net](https://game-icons.net) | Lorc, Delapouite and contributors | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), some CC0 ([full credits](assets/fonts/LICENSE-game-icons.md)) | Icon font bundled with DUCK (converted from SVG) |
| [Archivo Black](https://github.com/Omnibus-Type/ArchivoBlack) | The Archivo Black Project Authors (Omnibus-Type) | [SIL OFL 1.1](assets/fonts/ArchivoBlack-OFL.txt) | HUD lettering |
| [beep beep](https://freesound.org/people/Kodack/sounds/258193/) | Kodack (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Attack warning |
| [Explosion (Pas)](https://freesound.org/people/studiomandragore/sounds/401628/) | studiomandragore (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Toner Blast |
| [Ball_Impact](https://freesound.org/people/Galbenshire/sounds/464574/) | Galbenshire (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Paper hitting the printer |
| [oof](https://freesound.org/people/qdo/sounds/528732/) | qdo (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Player hurt |
| [Fire Ignite](https://freesound.org/people/Jo000/sounds/687010/) | Jo000 (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Baskets catching fire, burning hits |
| [ELECTRIC_ZAP_001](https://freesound.org/people/JoelAudio/sounds/136542/) | JoelAudio (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Power surge |
| [Robotic Countdown](https://freesound.org/people/bnewton103/sounds/474474/) | bnewton103 (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Get-ready countdown |
| [Bomb Countdown Beeps](https://freesound.org/people/snakebarney/sounds/138108/) | snakebarney (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Last 30 seconds |
| [office printer](https://freesound.org/people/monotraum/sounds/212038/) | monotraum (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Printer running |
| [bell ding 1](https://freesound.org/people/5ro4/sounds/611113/) | 5ro4 (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Panel stepped on |
| [horn_fail_wahwah_1](https://freesound.org/people/TaranP/sounds/362206/) | TaranP (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: Failure |
| [Exploding washing machine](https://freesound.org/people/anderlk/sounds/618489/) | anderlk (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Sound: The printer winding down and exploding |
| [Urban Boss Battle](https://opengameart.org/content/urban-boss-battle) | MintoDog | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Battle music |
| [Win Jingle](https://opengameart.org/content/win-jingle) | Fupi | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Victory jingle |
| [Decentraland SDK7](https://github.com/decentraland/js-sdk-toolchain) | Decentraland Foundation | Apache 2.0 | Scene runtime |

The CC0 sounds were trimmed and levelled for the game.

Icons made by Lorc, Delapouite and contributors. Available on https://game-icons.net (CC BY 3.0).

## License

This project is licensed under the [GNU General Public License v3.0](COPYING.txt). Third-party assets keep their own licences, listed above.
