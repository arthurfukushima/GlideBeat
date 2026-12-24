# GlideBeat

A dance rhythm game for the browser, played with one thumb or two. The dancer performs at the top of the screen, you play below, and every note you hit is a dance move.

**[Play it in your browser](https://arthurfukushima.github.io/GlideBeat/)**, on a phone or a computer.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev
```

**On your phone:** run `npm run dev -- --host` and open the "Network" address on a phone in the same Wi-Fi. If hits feel early or late, use Settings → Calibrate by tapping, especially with Bluetooth headphones.

`npm run build` writes a static site to `dist/` that any web host can serve. Every push to `main` builds and publishes the game to GitHub Pages (`.github/workflows/deploy.yml`).

## How to play

| Note | What to do |
|---|---|
| Blue or pink circle | Tap it when the ring closes |
| Ribbon | Press the circle, then keep your thumb on the ball |
| Gold arrow | Press, then swipe the way it points |

- Timing: Perfect within 55 ms, Great within 100 ms, Good within 150 ms.
- Swiping a gold note the wrong way, or not at all, still counts as Good.
- Accurate hits fill the Fever bar. Fever lasts 10 seconds and doubles the score.
- Running out of energy ends the song on Normal and Hard. Easy never fails.
- On a computer, use the mouse. Z and X also tap at the pointer, and Esc pauses.

### Two hands

Pick **2 hands** above the difficulty. The play area grows to 60% of the screen and splits down the middle: the left thumb plays the blue notes, the right thumb the pink ones.

- A thumb only counts in the half where it touched down. If it strays over the line it lets go of its ribbon until it comes back.
- Linked circles are a pair: tap both at once.
- Easy mostly alternates between hands. Normal adds pairs, and taps for one hand while the other holds a ribbon. Hard adds ribbons for both hands.
- Best scores are kept apart from one-thumb scores.
- On a computer, Z plays the left half and X the right. They aim by themselves; hold the key to follow a ribbon.

## Songs

| Song | Style | BPM |
|---|---|---|
| Candy Static | Bubbly pop | 104 |
| Neon Skyline | Dance / house | 128 |
| Hyperglide | Electro-pop / drum & bass | 170 |
| Dial-Up Heart | Y2K teen pop | 100 |
| Velvet Rope | 2000s R&B club | 96 |
| Verano 04 | Latin pop / reggaeton | 98 |
| Mirrorball | Disco house | 122 |
| Midnight Arcade | 90s Eurodance | 138 |
| Gold Shoes | Funk / disco, sung | 114 |
| Last Bell | Pop-punk, sung | 160 |
| Corner Store Moon | Hip-hop / R&B, rap and sung | 92 |

Gold Shoes, Last Bell and Corner Store Moon were AI-generated with Google Flow Music. All other songs are synthesised by the code in `src/music`.

### Add a recorded song

Make the song in Google Flow Music, put the files in `music/<id>/`, and run `npm run import-song -- <id> --bpm <tempo>`. [docs/flow-music.md](docs/flow-music.md) has the full steps, with ready-made prompts and lyrics for three songs. The importer needs `ffmpeg` and a recording with a steady tempo.

The main menu plays its own looping theme, `src/songs/menuTheme.ts`, after a "Tap to start" screen (browsers block sound until a tap). The `dance` list in that file sets which move the dancer does on which beat. Run `npm run songs -- menu` to render it again after a change.

### Change or add a song

1. Copy a file in `src/songs/` and edit it. Melodies are 16-step text patterns: a number is a scale note, `.` holds it, `-` is silence. Notes marked with `cue` can become playable notes.
2. Add the song to the end of the list in `src/songs/index.ts`, and optionally a cover in `src/ui/icons.ts`.
3. Run `npm run songs` (needs `ffmpeg`). It writes the audio and the beat maps for one hand (`chart.json`) and two (`duo.json`) to `public/songs/<id>/`.

`npm run charts` rebuilds only the beat maps, which is quick when tuning difficulty. The limits that keep maps playable with one thumb are in `RULES` in `src/charts/types.ts`. For two hands, tune `STYLES` in `src/charts/duo.ts` and `DUO_RULES` in `src/charts/types.ts`.

## Change the dancer

She is a 3D model, `src/dancer/dancer.glb`, built by a script that follows the drawing in `art/dancer/sheet.jpg`. To rebuild it after a change you need [Blender](https://www.blender.org) 5.3; nothing else depends on it.

```
blender -b --factory-startup -P art/dancer/build.py     # under a minute, longer the first time
```

| File in `art/dancer` | Contents |
|---|---|
| `build.py` | Puts everything together, colours, export |
| `body.py`, `head.py`, `hair.py` | Shapes, measured on the sheet in its own pixels |
| `ink.py` | Drawn lines, blush, folds and highlights |
| `rig.py` | Bones, and which bone moves which part of the surface |
| `shapes.py`, `pack.py` | Geometry helpers and mesh thinning |

- Face (eyes, mouth, expressions): `src/dancer/face.ts`. It is painted while the game runs, so it needs no rebuild.
- Shading, outline and stage light on her: `src/dancer/materials.ts`.
- Poses: `src/dancer/poses.ts`. Write the left version; the right one is mirrored for you.
- Moves (pose sequences, jumps, spins): `src/dancer/moves.ts`.
- Which notes trigger which moves: `src/charts/moveNames.ts`, then `npm run charts`.
- Open `/dev-poses.html` while the dev server runs to see every pose at once. `?only=point,kick` enlarges some of them, `&yaw=90` turns the camera, `&zoom=5&bone=handL` looks at one part, and `?turnaround` shows her like the sheet does.

## Tests

```
npm test                         # rules, every map, audio alignment, song importer (under a minute)
npm run build && npm run e2e     # plays every map in Microsoft Edge (about 5 minutes)
```

Set `BROWSER_CHANNEL=chrome` to use Chrome instead.

To watch the game play itself, open `/?auto=perfect&song=neon-skyline&diff=hard`. Add `&hands=2` for two hands, and `&from=40` to start 40 seconds in.

## Code map

| Folder | Contents |
|---|---|
| `src/core` | Audio playback, song clock, saved data |
| `src/music`, `src/songs` | Synth, mixer, compositions |
| `src/charts` | Beat-map generators and validators, for one thumb and two |
| `scripts` | Song renderer, recorded-song importer, browser tests |
| `music` | Source files of recorded songs, not part of the built game |
| `src/game` | Rules, scoring, playfield drawing, play session |
| `src/dancer`, `src/stage` | Character, set, lights, camera |
| `src/ui` | Menus and overlay |
