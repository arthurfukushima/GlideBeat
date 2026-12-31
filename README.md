# GlideBeat

A rhythm game for the browser, played with one thumb. Every note you hit is a move. There are three ways to play each song:

- **Dance:** the dancer performs at the top of the screen, you play below, and every note is a dance move.
- **Street:** every note is a blow. Shadow fighters keep coming, and she leaps at them on a neon street until the song ends. New players start with this one.
- **Boss:** one opponent for the whole song, a giant shadow. The two trade blows until the last note, and you have to beat him.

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

The first tap of a new player starts a 40-second warm-up. **Skip** ends it, and **How to play** on the title screen brings it back.

Pick **Dance**, **Street** or **Boss** above the difficulty. All three have the same notes. Best scores are kept apart.

### Dance

| Note | What to do |
|---|---|
| Blue or pink circle | Tap it when the ring closes |
| Wide track with a white knob | Press the knob, then drag it along the arrows to the end |
| Gold arrow | Press, then swipe the way it points |

- Timing: Perfect within 55 ms, Great within 100 ms, Good within 150 ms.
- Swiping a gold note the wrong way, or not at all, still counts as Good.
- Accurate hits fill the Fever bar. Fever lasts 10 seconds and doubles the score.
- Running out of energy ends the song on Normal and Hard. Easy never fails.
- Phones that can vibrate let you feel every hit and miss. Settings has a switch for it. iPhones don't support it.
- On a computer, use the mouse. Z and X also tap at the pointer, and Esc pauses. In the menus, drag the lists or use the wheel.

### Fights

- **A miss is a hit you take.** It costs 11% HP on Normal and 12% on Hard. Perfect wins back 3% and Great 1.8%.
- With no HP left you are knocked out and the song ends. That can't happen on Easy, and Settings has a no-fail option.
- Fever also makes her blows flying ones.
- A dress is not made for kicks. For a fight she changes into the clothes she wore before it, and gets the dress back afterwards.

### Street

| Enemy | What to do | In the fight |
|---|---|---|
| Blue or pink | Tap it when its ring closes | One blow sends it flying |
| With a wide track and a white knob | Press the knob, then drag it along the arrows to the end | A flurry of blows, then a finisher |
| Gold, with an arrow | Press, then swipe the way it points | A heavy kick throws it that way |

- You touch the lower 60% of the screen. The number on an enemy to tap is its turn.
- She never walks up to an enemy by herself: the touch launches her. Near ones get punches, far ones flying kicks, slides and dives. With time to spare she adds a somersault.
- The end of a wide track, every 25th hit in a row and the last enemy of a song get a special blow, unless the next note is too close.
- Swiping a gold enemy the wrong way, or not at all, still counts as Good.

### Boss

The fight fills the screen behind the targets, like on the street. To have it above the targets instead, turn off **Boss fight in the background** in Settings. The colour of a target says whose turn it is.

| Target | What to do | In the fight | If you miss |
|---|---|---|---|
| Blue | Tap it when its ring closes | Her blow lands. On a Good, he blocks it | He blocks and hits back |
| Pink | Tap it when its ring closes | She blocks his blow. On a Good, it pushes her back | His blow lands |
| Gold, with an arrow | Press, then swipe the way it points | She dodges that way, and hits back if there is time | His blow lands |
| Wide track with a white knob, blue or pink | Press the knob, then drag it along the arrows to the end | A flurry of her blows, or she keeps her guard up against his | The flurry breaks off |

- His health bar runs out on the last note, which knocks him out, if your accuracy is 60% or more. With less he is still standing: he wins, and the result isn't saved as a best score. This also goes for Easy.
- Turns are about four notes long. He winds up before each of his blows. In some turns they step apart and throw spells instead. The targets work the same way.
- The battle follows the song. It starts on the street, rises above the clouds at the first drop, crashes back down when the song calms, and for the finale the sky itself breaks.
- With two hands, colours mean attack and defence as well, not left and right. Linked targets are double blows and double blocks.

### Two hands

Switched off for now: `TWO_HANDS` in `src/core/store.ts` brings the choice back to the menu, above the difficulty. Until then, `?hands=2` in the address plays it.

The screen splits down the middle: the left thumb plays the left half, the right thumb the right half. In a dance and on the street, blue notes are on the left and pink ones on the right.

- A thumb only counts in the half where it touched down. If it strays over the line it lets go of its ribbon until it comes back.
- Linked notes are a pair: tap both at once.
- Easy mostly alternates between hands. Normal adds pairs, and taps for one hand while the other holds a ribbon. Hard adds ribbons for both hands.
- Best scores are kept apart from one-thumb scores.
- On a computer, Z plays the left half and X the right. They aim by themselves; hold the key to follow a ribbon.

## Levels, gold and the shop

- Every enemy beaten gives 1 XP and drops a coin; a gold one that is swiped the right way drops three. In a dance, moves count the same.
- Finishing a stage adds more: for accuracy, the difficulty, a beaten boss, the rank, a full combo, and a first clear or new best score. After a knockout or against a boss who is still standing, only what the enemies gave is kept. Quitting gives nothing.
- A new level opens songs, puts clothes, hairstyles and colours in the shop, and brings 100 gold.
- "Style your dancer" is the shop. Anything can be tried on; buying it takes gold and the right level. A piece brings one colour, the others are bought one by one. Taking clothes off is free.
- Locked songs can be heard in the list, but not played.
- **Today's song:** one of the open songs each day, on the title screen and marked in the list. Finishing it with a C or better, in any mode and difficulty, pays 100 gold, and 25 more for every day in a row, up to 250. A day without it starts the count again. The day turns at the player's midnight, and no server is involved.

To tune it:

- Rewards, XP per level and which level opens which song: `src/meta/progress.ts`. A new song needs a line in `SONG_LEVELS`, or it is open from the start.
- Prices and levels of clothes, hairstyles and colours: `src/meta/shop.ts`. What a new player has is `starterOutfit` in `src/dancer/wardrobe.ts`.
- The bonus of today's song, and which song it is: `src/meta/daily.ts`.
- The show after a song: `src/ui/rewards.ts`; the coins and sparks over the menus: `src/ui/loot.ts`; the coins during a song: `coins` in `src/game/playfield.ts`.
- On the development server, `/?xp=5000&gold=9000` starts with that much and saves it. `&auto=perfect&song=gold-shoes&from=80` goes almost straight to a reward; the test player only shows it and earns nothing.

## Sharing

The share button on the results has two ways:

- **Challenge a friend** sends a link with the song, mode, difficulty and score: `/?beat=gold-shoes.street.hard.123456`. Whoever opens it gets a card with the score to beat, new players after the warm-up. It opens the song even if it is still locked for them, but only for the challenge. The results say how it went.
- **Share a video** makes an MP4 of the whole run, 720 pixels wide, which ends with the score and the address of the game. Nothing is recorded while playing. The game only keeps a log of the touches, plays the run again from it afterwards, and records that. It takes as long as the song, and the tab has to stay open. Browsers that can't record an MP4, such as Firefox, only offer the link.

To tune it:

- Width, frames per second, size and bitrates of the video: the top of `src/share/film.ts`. The size is worked out for about 22 MB, so the longest song gets 1 Mbit/s. `src/share/mp4.ts` encodes a file above 30 MB once more.
- Score, health, combo and banners in the video are drawn by `film.ts`, not by the overlay of the game. A change to `src/ui/hud.ts`, `#veil` or `#shade` has to be made there as well.
- The video is as loud as the settings are at first, whatever the player's are. The beep before the song tells `mp4.ts` how far the sound is behind the picture, which it then puts right.
- What a link says and which ones are ignored: `src/meta/challenge.ts`. What chat apps show of it: the `og:` lines in `index.html` and `public/preview.jpg`.

## Songs

| Song | Style | BPM |
|---|---|---|
| Gold Shoes | Funk / disco, sung | 114 |
| Last Bell | Pop-punk, sung | 160 |
| Corner Store Moon | Hip-hop / R&B, rap and sung | 92 |
| Checkerboard Sunday | Ska-punk, sung | 148 |
| Raise the Roof Off | Gospel / soul, sung | 124 |
| Lanterns on the Harbor | Sea shanty, sung | 132 |
| Copy My Move | Dance-pop / hip-hop, sung | 128 |
| Neon Saloon | Country rock, sung | 120 |
| Heartbeat in the Machine | 80s synth-pop, sung | 110 |
| Dance, Tyrant, Dance | Balkan folk metal, sung | 156 |
| Lightning Feet | Irish dance, sung | 118 |
| Hold the Bridge | Irish folk punk, sung | 130 |
| The Crooked Crown | Tavern brawl folk, sung | 142 |

These songs were AI-generated with Google Flow Music. The warm-up and the menu theme are synthesised by the code in `src/music`, which can also make whole songs.

### Add a recorded song

Make the song in Google Flow Music, put the files in `music/<id>/`, and run `npm run import-song -- <id> --bpm <tempo>`. [docs/flow-music.md](docs/flow-music.md) has the full steps, with ready-made prompts and lyrics for three songs. The importer needs `ffmpeg` and a recording with a steady tempo. Shuffles and shanties, whose beats split into three, work too.

The main menu plays its own looping theme, `src/songs/menuTheme.ts`, after a "Tap to start" screen (browsers block sound until a tap). For new players that tap starts the warm-up instead. The `dance` list in that file sets which move the dancer does on which beat, and `boxing` what she does while Street or Boss is picked. Run `npm run songs -- menu` to render it again after a change.

### Change or add a song

1. Copy `src/songs/warmUp.ts`, take out `tutorial`, and edit it; `tests/songs/` has four whole songs to learn from. Melodies are 16-step text patterns: a number is a scale note, `.` holds it, `-` is silence. Notes marked with `cue` can become playable notes.
2. Add the song to the list in `src/songs/index.ts`, its level to `SONG_LEVELS` in `src/meta/progress.ts`, and optionally a cover in `src/ui/icons.ts`.
3. Run `npm run songs` (needs `ffmpeg`). It writes the audio and the beat maps for one hand (`chart.json`) and two (`duo.json`) to `public/songs/<id>/`.

`npm run charts` rebuilds only the beat maps, which is quick when tuning difficulty. The limits that keep maps playable with one thumb are in `RULES` in `src/charts/types.ts`. For two hands, tune `STYLES` in `src/charts/duo.ts` and `DUO_RULES` in `src/charts/types.ts`.

## Change the dancer

**In the game:** "Style your dancer" on the title screen. Six hairstyles, a T-shirt, a sports top, a sundress, pants, shorts with suspenders, sneakers, sandals, boots and fingerless gloves, each in ten colours; every piece of clothing can come off. A dress takes the place of the top, and pants can go under it. The T-shirt hangs loose over pants and is tucked into the shorts. The choice is saved on the device. What she wears the first time is `starterOutfit` in `src/dancer/wardrobe.ts`. To give everybody new defaults once, raise `defaults` in `src/core/store.ts` and add a step to `restore`.

**In the code:** she is a 3D model, built by a script that follows the drawings in `art/dancer`.

| To change | Edit |
|---|---|
| Colours, and which clothes and hairstyles exist | `src/dancer/wardrobe.ts` |
| How each hairstyle swings | `src/dancer/hair.ts` |
| How each skirt swings | `src/dancer/skirt.ts` |
| Eyes, mouth, expressions (painted while the game runs) | `src/dancer/face.ts` |
| Shading, outline, stage light on her | `src/dancer/materials.ts` |
| Poses. Write the left version; the right one is mirrored for you. What is different in a skirt is at the end | `src/dancer/poses.ts` |
| Moves (pose sequences, jumps, spins) | `src/dancer/moves.ts` |
| Which notes trigger which moves | `src/charts/moveNames.ts`, then `npm run charts` |
| Her shape, clothes, hair | `art/dancer`, then rebuild |

None of these need [Blender](https://www.blender.org) except the last one, which needs version 5.3:

```
blender -b --factory-startup -P art/dancer/build.py     # under a minute, longer the first time
```

**[docs/dancer.md](docs/dancer.md) is the guide for new clothes, hairstyles and colours.** It has a recipe for each, how to measure a new drawing, the physics settings, tools for checking, and fixes for everything that went wrong so far.

While the dev server runs, `/dev-poses.html` shows every pose at once. `?only=point,kick` enlarges some of them, `&yaw=90` turns the camera, `?dance` shows all hairstyles dancing, `?colours` every hair colour, and `?turnaround` the views of the drawings.

### Look at her animations

```
npm run moves
```

This opens a viewer with everything she can do: idling, dance moves, street fight blows, all pairs of the boss battle and every still pose. It is not part of the game. Drag to turn the camera, scroll to zoom, drag with the right button to move it. Space plays, left and right go frame by frame, up and down change the animation. Tempo, timing, Fever, hairstyle and clothes can be changed at the bottom.

**Copy for Claude** copies one line with the animation, frame, pose, angle and outfit, to paste with what should change. When the code changes, the page reloads at the same frame. New moves, blows and poses appear by themselves (`src/dev/clips.ts`). Street fight blows are shown on the spot, without the leap to the enemy.

## Change the street fight

- HP lost and won back: `HURT` and `HEAL` in `src/game/scoring.ts`.
- Which blow answers which note, by distance (`NEAR` and `LONG`, in metres): `src/fight/strikes.ts`.
- How fast she crosses the stage (`leap`) and when she somersaults (`plan`): `src/fight/brawl.ts`.
- Where enemies come from, where she lands and how they fly off: `src/fight/floor.ts`.
- What a blow does (`style` in `BLOWS`), and the special ones (`FINALES`): `src/fight/strikes.ts`. How an enemy reacts to each style (`STRUCK`, `FLOWN`), how it strikes back (`ATTACKS`) and how it gets to the street (`arrive`): `src/fight/brawl.ts`.
- Rings, slashes, dust, shards, her aura and the wave when Fever starts: `src/stage/flair.ts`. They get smaller and dimmer next to targets that are still to come (`room` in `src/fight/floor.ts`), so that nothing takes the attention from those. **Reduced flashing** halves them and goes without afterimages and the wave.
- Trails of light behind her: `src/stage/trail.ts`.
- The fight stays in one place. With `PACE` at 1 in `src/fight/road.ts` it moves down the street instead, at `SLOW` to `FAST` metres per second depending on the part of the song. **Reduced flashing** halves that, and stops the camera from swaying after her. The camera, the fighters and the targets would all move together, so beat maps and touches stay the same.
- How the street looks: `src/stage/street.ts`. `ROOMY` in `src/fight/shoulder.ts` makes it wider, and `HOUSES` the houses lower. One side street crosses it in sight; on a moving street there is one wherever a new section of the song begins.
- The camera: `src/fight/shoulder.ts` (`HIGH`, `BACK` and `NEAREST` in metres, `FOV` in degrees). Move all three together: further back without going up, the far enemies end up out of reach. The stage and the rules share it, so an enemy is always exactly where it is touched. The touched part of the screen is set in `src/game/layout.ts`.
- Where she waits, and on which side of the next target: `PLACES` and `home` in `src/fight/floor.ts`. How she steps back there after a blow: `settle` and `fallBack` in `src/fight/brawl.ts`. She darkens while a target lies over her (`uShaded` in `src/dancer/materials.ts`).
- How enemies look: `src/fight/shadows.ts`. They stay dark until their turn is near (`heat` in `src/fight/brawl.ts`).
- How targets look: `src/fight/targets.ts`, which changes what a dance draws (`src/game/playfield.ts`). During play the street turns down its light and colour (`quiet` in `src/stage/shaders.ts`), so that only targets are bright.

## Change the sounds

`src/music/sfx.ts` has every sound that isn't music. Hits and misses are short, dull knocks, 15 dB or more below the music and without treble, so that they don't take the attention from it. How loud all of them are: **Effects volume** in Settings.

How long the phone vibrates for each kind of hit, and for a miss: `LENGTHS` in `src/core/haptics.ts`.

## Change the boss battle

- Moves: `src/fight/exchanges.ts` lists every blow together with its answer: both poses, the part of the body it meets, how hard it hits and how far it pushes. `DODGES` has the way out for each swipe. The distance between the two is worked out from their poses (`src/fight/contact.ts`), and the fist or foot is led to the exact spot in the last moments (`src/stage/spar.ts`).
- Whose turn it is, and which move answers which note: `src/fight/bout.ts`.
- Timing of wind-ups, contacts and pushes, how far apart they stand, and the ending: `src/fight/duel.ts`.
- Accuracy it takes to beat him: `BEATS_BOSS` in `src/game/scoring.ts`.
- Where the battle goes: `src/fight/saga.ts`. It starts on the street, takes off with the first `drop` of a song, comes back down when the song calms, and breaks through the sky for its `finale`.
- The camera: `src/fight/director.ts`. `SHOTS` has the angles and `PICKS` says which of them suit which moment. It cuts on the beat, and always keeps both whole in the picture. Behind the targets, their feet go down to `LOW`; otherwise the fight stays above the targets. How much the fight is dimmed there: `.behind #veil` in `src/ui/styles.css`. Where the targets begin: `src/game/layout.ts`.
- Spells: the entries with a `spell` in `src/fight/exchanges.ts`. How often they fly: `planSpells` in `src/fight/bout.ts`.
- How spells, auras, wings and explosions look: `src/stage/spectacle.ts` decides what appears and when, `src/stage/fx.ts` draws it all in one go. Afterimages and flames are in `src/stage/body.ts`, shared with the street. Sky, clouds, floating rocks and the black hole: `src/stage/heavens.ts`.
- Shock waves, speed lines and the frames in two colours when a heavy blow lands: `src/stage/lens.ts`. **Reduced flashing** turns those frames off and calms the camera. Low graphics quality goes without all three.
- How he looks: `src/fight/boss.ts`.
- Open `/dev-duets.html` while the dev server runs to see every pair of moves frame by frame, with the measured distance between the two at contact. `?only=her.jab,his,dodge.up` picks some of them, `&judge=good` shows a sloppy tap and `&judge=miss` a miss.

## Tests

```
npm test                         # rules, every map, the fights, audio alignment, song importer (about two minutes)
npm run build && npm run e2e     # dances every map and fights some in Microsoft Edge (about 20 minutes)
```

Set `BROWSER_CHANNEL=chrome` to use Chrome instead. The check of a shared video needs `ffprobe`, which comes with `ffmpeg`.

To watch the game play itself, open `/?auto=perfect&song=last-bell&diff=hard`. Add `&mode=street` or `&mode=boss` for a fight, `&hands=2` for two hands, and `&from=40` to start 40 seconds in.

## Record a video

```
npm run record                                        # Gold Shoes, street, hard
npm run record -- last-bell --mode boss --diff normal
npm run record -- copy-my-move --mode dance --from 40 --seconds 20
```

The game plays a song perfectly and the result goes to `recordings/` as an MP4 with sound, 1080 × 1920 at 60 frames per second. Needs `ffmpeg` and Microsoft Edge (or `BROWSER_CHANNEL=chrome`).

- It does not run live: each frame is drawn, photographed and given its sound before the clock moves on. So nothing stutters on a busy computer, but a whole song takes several times its length.
- `--root ../other-copy` records another worktree, `--fps 30` halves the time, and `--out` names the file. All options are at the top of `scripts/record.ts`.

## Libraries

The game is built with [three.js](https://threejs.org) (MIT), the [Kanit](https://fontsource.org/fonts/kanit) typeface (OFL-1.1) and, for shared videos, [mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0, used unchanged). The build writes the licences of the two script libraries to `licenses.md`, next to the game. The font files carry their own.

## Code map

| Folder | Contents |
|---|---|
| `src/core` | Audio playback, song clock, vibration, saved data |
| `src/music`, `src/songs` | Synth, mixer, compositions |
| `src/charts` | Beat-map generators and validators, for one thumb and two |
| `scripts` | Song renderer, recorded-song importer, browser tests, video recorder, tools for checking the dancer |
| `art/dancer` | Drawings of the dancer and the script that builds her model |
| `music` | Source files of recorded songs, not part of the built game |
| `src/meta` | Levels, rewards, challenges, and what the shop sells |
| `src/share` | Replay of a run, the video of it, and the ways out of the game |
| `src/game` | Rules, scoring, playfield drawing, play session |
| `src/fight` | Enemies and the boss: where they stand, what they do, how they and the targets look |
| `src/dancer`, `src/stage` | The dancer, set, street, lights, camera |
| `src/ui` | Menus and overlay |
