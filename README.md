# GlideBeat

A rhythm fighting game for the browser, played with one thumb or two. Shadow fighters keep coming until the song ends. You fight them directly: touch one on its beat and she leaps across the street at it, already in the blow. You watch over her shoulder while the fight moves down a neon street for as long as the music plays, faster in the wild parts.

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

| Enemy | What to do | In the fight |
|---|---|---|
| Blue or pink | Tap it when its ring closes | One blow sends it flying |
| With a ribbon | Press it, then drag it along the ribbon | A flurry of blows, then a finisher |
| Gold, with an arrow | Press, then swipe the way it points | A heavy kick throws it that way |

- You touch the lower 60% of the screen. The number on an enemy is its turn.
- **Every enemy you miss is a hit you take.** A miss costs 11% HP on Normal and 12% on Hard. Perfect wins back 3% and Great 1.8%.
- She never walks up to an enemy by herself: the touch launches her. Near ones get punches, far ones flying kicks, slides and dives. With time to spare she adds a somersault.
- With no HP left you are knocked out and the song ends. That can't happen on Easy, and Settings has a no-fail option.
- Timing: Perfect within 55 ms, Great within 100 ms, Good within 150 ms.
- Swiping a gold enemy the wrong way, or not at all, still counts as Good.
- Accurate hits fill the Fever bar. Fever lasts 10 seconds, doubles the score and makes every blow a flying one.
- On a computer, use the mouse. Z and X also tap at the pointer, and Esc pauses.

### Two hands

Pick **2 hands** above the difficulty. The screen splits down the middle: the left thumb fights the blue enemies, the right thumb the pink ones.

- A thumb only counts in the half where it touched down. If it strays over the line it lets go of its ribbon until it comes back.
- Linked enemies are a pair: tap both at once to strike them with one blow.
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

The main menu plays its own looping theme, `src/songs/menuTheme.ts`, after a "Tap to start" screen (browsers block sound until a tap). The `routine` list in that file sets which blow the fighter throws on which beat. Run `npm run songs -- menu` to render it again after a change.

### Change or add a song

1. Copy a file in `src/songs/` and edit it. Melodies are 16-step text patterns: a number is a scale note, `.` holds it, `-` is silence. Notes marked with `cue` can become playable notes.
2. Add the song to the end of the list in `src/songs/index.ts`, and optionally a cover in `src/ui/icons.ts`.
3. Run `npm run songs` (needs `ffmpeg`). It writes the audio and the beat maps for one hand (`chart.json`) and two (`duo.json`) to `public/songs/<id>/`.

`npm run charts` rebuilds only the beat maps, which is quick when tuning difficulty. The limits that keep maps playable with one thumb are in `RULES` in `src/charts/types.ts`. For two hands, tune `STYLES` in `src/charts/duo.ts` and `DUO_RULES` in `src/charts/types.ts`.

## Change the fight

- HP lost and won back: `HURT` and `HEAL` in `src/game/scoring.ts`.
- Which blow answers which note, by distance (`NEAR` and `LONG`, in metres): `src/fight/strikes.ts`.
- How fast she crosses the stage (`leap`) and when she somersaults (`plan`): `src/fight/brawl.ts`.
- Where enemies come from, where she lands and how they fly off: `src/fight/floor.ts`.
- Trails of light behind her: `src/stage/trail.ts`.
- How fast the fight moves down the street in each part of a song: `SLOW` and `FAST` in `src/fight/road.ts`. **Reduced flashing** halves it, and stops the camera from swaying after her. The camera, the fighters and the targets all move together, so beat maps and touches work as if everything stood still.
- How the street looks: `src/stage/street.ts`. A side street crosses wherever a new section of the song begins.
- The camera: `src/fight/shoulder.ts` (`HIGH` and `BACK` in metres, `FOV` in degrees). The stage and the rules share it, so an enemy is always exactly where it is touched. The touched part of the screen is set in `src/game/layout.ts`.
- Where she waits, and on which side of the next target: `PLACES` and `home` in `src/fight/floor.ts`. How fast the camera catches up with her after a blow: `fallBack` in `src/fight/brawl.ts`. She darkens while a target lies over her (`uShaded` in `src/dancer/materials.ts`).
- How enemies look: `src/fight/shadows.ts`. They stay dark until their turn is near (`heat` in `src/fight/brawl.ts`).
- How targets look: `src/game/playfield.ts`. During play the street turns down its light and colour (`quiet` in `src/stage/shaders.ts`), so that only targets are bright.

## Change the fighter

**Style your fighter** on the title screen changes hair, face, clothes, shoes and accessories. The choice is saved on the device.

- Items and colours: `src/dancer/wardrobe.ts`. Add a line to a list and it appears on the style screen. Clothes, hairstyles and colours are pure data; new headwear and glasses also need a shape in `wear()` in `src/dancer/dancer.ts`.
- Every item is unlocked. To lock some, change `isUnlocked` in the same file: locked items can't be picked, and a saved look that uses one goes back to the default.
- Poses: `src/dancer/poses.ts`. Write the left version; the right one is mirrored for you.
- Moves (pose sequences, jumps, spins): `src/dancer/moves.ts`.
- Open `/dev-poses.html` while the dev server runs to see every pose at once. `?only=jab,roundhouse` enlarges some of them, `?style=hair:bob,top:hoodie` dresses the fighter, and `?each=hair` shows every item of one kind.

## Tests

```
npm test                         # rules, every map, the fight, audio alignment, song importer (under a minute)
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
| `src/fight` | Enemies: where they stand, what they do, how they look |
| `src/dancer`, `src/stage` | The player's fighter, set, lights, camera |
| `src/ui` | Menus and overlay |
