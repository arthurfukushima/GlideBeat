# Making songs with Google Flow Music

Flow Music is included in Google AI Pro. You make and choose the songs there; the importer turns them into playable levels.

## Steps

1. Open [flowmusic.app](https://www.flowmusic.app/) and sign in with the Google account that has AI Pro.
2. Paste the **style** and **lyrics** of a song below. If there is a tempo field, set the BPM there too. Or paste one of the prompts in [flow-music-songs.md](flow-music-songs.md), and Flow Music writes the words.
3. Generate a few takes. Pick one that:
   - has a clear, steady drum beat from start to end, without slowing down or stopping for long;
   - gets to the first chorus within about 45 seconds, because the game uses about 95 seconds of the song;
   - has words you can follow.
4. Download the **full song as WAV**, and the **stems** (separate vocals, drums, bass and the rest) of the same take.
5. Put the files in `music/<song-id>/`, for example:

   ```
   music/gold-shoes/full.wav
   music/gold-shoes/vocals.wav
   music/gold-shoes/drums.wav
   ```

   The names only need to contain `full`, `vocal` and `drum`. Other stems can stay there and are ignored. If you can't download stems, the full song alone also works, but the notes follow the singing less closely.
6. Run the importer with the song's id and BPM:

   ```
   npm run import-song -- gold-shoes --bpm 114
   ```

   It measures the exact tempo, refuses takes that drift, and prints the lines to paste into the song file. Useful options: `--from-bar 8` starts later in the recording, `--bars 44` sets the length, and `--downbeat 1` moves the bar lines by one beat if they are wrong. If the beats split into three (shuffle, shanty), it prints `triplet: true`; keep that line in the song file. Some takes add or drop a beat or two, for example after a calm part; from there on a section can start within a bar, such as `bar: 20.5`.
7. Copy the example at the end into `src/songs/`, add the song to the list in `src/songs/index.ts`, add a cover in `src/ui/icons.ts`, and run `npm run songs -- gold-shoes`.

The game credits these songs as AI-generated in Settings. Google's terms do not allow presenting them as made by a person.

---

## 1. Gold Shoes: funk / disco

- **Id:** `gold-shoes`
- **BPM:** 114

**Style**

> Live late-70s funk and disco at 114 BPM, steady tempo throughout, 4/4. Real drummer with tight kick, snare and open hi-hat, fingered electric bass with octave slides, clean wah rhythm guitar, Rhodes electric piano, a punchy horn section of trumpets and saxophone. Powerful, joyful soul lead singer with gospel backing vocals answering in the chorus. Warm analog recording. No synthesizers. Short 4-bar intro, first chorus before 40 seconds.

**Lyrics**

```
[Intro]
(Hey! Hey! Hey!)

[Verse 1]
Found them in the back of a second-hand store
Two gold shoes by the exit door
Little bit worn and a little bit loud
Slipped them on and I lit up the crowd

[Pre-Chorus]
Heel to the left (left!)
Toe to the right (right!)
Somebody tell the moon
We're taking the night

[Chorus]
I got my gold shoes on
And the floor starts to glow
Gold shoes on
Everywhere that I go
Step, step, shine
Let the whole street know
I got my gold shoes on
And I'm ready to go

[Verse 2]
Bus stop, back steps, supermarket line
Every little corner is a stage of mine
Rain on the pavement, clap on the two
Nobody's watching, then everyone's moving too

[Pre-Chorus]
Heel to the left (left!)
Toe to the right (right!)
Somebody tell the sun
To sleep in tonight

[Chorus]
I got my gold shoes on
And the floor starts to glow
Gold shoes on
Everywhere that I go
Step, step, shine
Let the whole street know
I got my gold shoes on
And I'm ready to go

[Outro]
Step, step, shine! (Gold shoes on!)
Step, step, shine!
```

---

## 2. Last Bell: pop-punk

- **Id:** `last-bell`
- **BPM:** 160

**Style**

> Energetic early-2000s pop-punk at 160 BPM, steady tempo throughout, 4/4. Loud acoustic drum kit played by a real drummer, two distorted electric guitars with palm-muted verses and wide open chorus chords, driving picked bass. Bright, slightly raspy young adult lead singer, gang vocals shouting in the chorus. Raw garage energy with a clean mix. No synthesizers, no electronic drums. Guitar riff intro of 4 bars, first chorus before 40 seconds.

**Lyrics**

```
[Intro]
(One, two! One, two, three, go!)

[Verse 1]
Clock on the wall has been stuck since noon
I drew your name on a paper moon
Feet on the desk and my head outside
Counting the seconds till the big front doors open wide

[Pre-Chorus]
Three, two, one
Here it comes

[Chorus]
Last bell, run like the summer's on fire
Last bell, jump every fence and wire
We've got nowhere, nowhere to be
Whoa-oh, just you and me
Last bell, louder than ever before
Last bell, kick down the classroom door

[Verse 2]
Skateboard wheels on a downhill street
Melted ice cream and a broken seat
Your brother's band in a parking lot
Playing three chords, and that's all they've got

[Pre-Chorus]
Three, two, one
Here it comes

[Chorus]
Last bell, run like the summer's on fire
Last bell, jump every fence and wire
We've got nowhere, nowhere to be
Whoa-oh, just you and me
Last bell, louder than ever before
Last bell, kick down the classroom door

[Outro]
Whoa-oh, whoa-oh
(Last bell!)
```

---

## 3. Corner Store Moon: hip-hop / R&B

- **Id:** `corner-store-moon`
- **BPM:** 92

**Style**

> Warm 90s-inspired hip-hop and R&B at 92 BPM, steady tempo throughout, 4/4. Crisp boom-bap drums with a clear kick and snare, upright bass, dusty jazz piano and soft electric guitar licks, light vinyl texture. Relaxed, confident rapper on the verses with clear words and a tight rhythm, smooth soulful singer on the chorus with stacked harmonies. No synthesizers, no trap hi-hats. Intro of 4 bars, first chorus before 45 seconds.

**Lyrics**

```
[Intro]
Yeah
Turn the streetlight up a little

[Verse 1: rap]
Ten past ten and the shutters half down
Two quarters short but he waves me round
Orange soda, bag of chips, same old seat
Got a crate for a chair and the curb for my feet
Radio low with a tune I know
Neighbors on the steps putting on a show
No big plans and nothing to prove
Just a slow night teaching us how to move

[Chorus: sung]
Corner store moon, shine on me
Little bit of light is all I need
Take it slow, sway with me
Under the corner store moon

[Verse 2: rap]
Now the whole block's leaning on a backbeat
Grandma's out dancing in her house shoes, on beat
Kid on a bike doing loops round the sign
Says he's seen the future and the future looks fine
Phone in my pocket but I let it ring
Got a front row seat to the everyday thing
Lights go out, but nobody's leaving soon
We've got our own little sun, call it corner store moon

[Chorus: sung]
Corner store moon, shine on me
Little bit of light is all I need
Take it slow, sway with me
Under the corner store moon

[Outro: sung]
Sway with me
Under the corner store moon
```

---

## Song file example

`src/songs/goldShoes.ts`. The importer prints `bpm`, `bars` and `sections`; `previewBar` must be the first bar of a section, ideally the chorus.

```ts
import type { RecordedSong } from './types.ts';

export const goldShoes: RecordedSong = {
  id: 'gold-shoes',
  title: 'Gold Shoes',
  artist: 'Made with Google Flow Music',
  style: 'Funk / disco',
  recorded: true,
  bpm: 114.002,
  bars: 44,
  levels: { easy: 2, normal: 5, hard: 7 },
  previewBar: 16,
  colors: ['#ffc94d', '#ff5f8f'],
  palettes: [
    { a: '#ffc94d', b: '#ff7a4d', light: '#ffdc8f', bg: '#3a1a10' },
    { a: '#ff5f8f', b: '#ffc94d', light: '#ff9fbb', bg: '#3f1028' },
    { a: '#ffd76b', b: '#ff4d6d', light: '#ffe7a6', bg: '#4a1420' },
    { a: '#5fd9d0', b: '#ffc94d', light: '#a6efe9', bg: '#0f3038' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.4, palette: 0 },
    // ...
  ],
};
```
