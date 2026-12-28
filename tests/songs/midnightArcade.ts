import { MINOR, Score } from '../../src/music/score.ts';
import type { ComposedSong } from '../../src/songs/types.ts';

const PROG = [1, 6, 4, 7];

export const midnightArcade: ComposedSong = {
  id: 'midnight-arcade',
  title: 'Midnight Arcade',
  artist: 'GlideBeat Originals',
  style: '90s Eurodance',
  bpm: 138,
  bars: 44,
  levels: { easy: 3, normal: 6, hard: 9 },
  previewBar: 16,
  colors: ['#3df5c4', '#5a6bff'],
  pumpDepth: 0.5,
  palettes: [
    { a: '#5a6bff', b: '#3df5c4', light: '#7f94ff', bg: '#0a1040' },
    { a: '#3df5c4', b: '#ff4fd0', light: '#6fffd8', bg: '#052c3c' },
    { a: '#ff4fd0', b: '#fff05a', light: '#ff8ae0', bg: '#3a0a44' },
    { a: '#fff05a', b: '#5a6bff', light: '#fff39a', bg: '#1f1450' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.35, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.55, palette: 1 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.7, palette: 3 },
    { kind: 'drop', bar: 16, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 24, bars: 8, energy: 0.4, palette: 0 },
    { kind: 'build', bar: 32, bars: 4, energy: 0.7, palette: 3 },
    { kind: 'finale', bar: 36, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(55, MINOR); // G minor
    const twice = [...PROG, ...PROG];
    const stabs = 'x--x--x--x--x-x-';

    // Intro: organ stabs over the kick.
    s.beat('kick', 0, 4, 'x---x---x---x---');
    s.beat('open', 2, 2, '--x---x---x---x-', { vel: 0.8 });
    s.chords('organ', 0, PROG, stabs, { center: 62, vel: 0.9, gate: 0.6 });
    s.cue(1, 'X-----x---x-----'.repeat(3), 0.8);
    s.hit('reverse', 3, 8, 1, 0.87);

    // Verse: off-beat bass, sampled-voice chops.
    s.hit('crash', 4, 0, 0.8);
    s.beat('kick', 4, 8, 'x---x---x---x---');
    s.beat('clap', 4, 8, '----x-------x---', { vel: 0.85 });
    s.beat('open', 4, 8, '--x---x---x---x-');
    s.beat('hat', 4, 8, 'x-oxx-oxx-oxx-ox', { vel: 0.6 });
    s.bass('houseBass', 4, twice, '--1---1---1---1-');
    s.chords('organ', 4, twice, '---x--x----x--x-', { center: 62, vel: 0.7, gate: 0.6 });
    s.mel('vox', 4, [
      '5 . 5 . - - 5 . 4 . 3 . - - - -',
      '3 . 3 . - - 3 . 1 . . . - - - -',
      '4 . 4 . - - 4 . 6 . 4 . - - - -',
      '2 . . . 4 . . . 7 . . . - - - -',
      '5 . 5 . - - 5 . 7 . 8 . - - - -',
      '8 . 8 . - - 6 . 5 . 3 . - - - -',
      '6 . 6 . - - 6 . 8 . 6 . - - - -',
      '7 . . . 7 . . . 9 . . . - - - -',
    ], { oct: 1, vel: 0.9, cue: 1, vowels: ['eh', 'oh', 'ah', 'eh'] });
    s.cue(4, 'x-------x---x---'.repeat(8), 0.4, 43);

    // Builds.
    for (const bar of [12, 32]) {
      s.chords('superSaw', bar, [6, 7, 1, 7], 'x.......x.......', { center: 62, vel: 0.55, gate: 1 });
      s.chords('piano', bar, [6, 7, 1, 7], stabs, { center: 67, vel: 0.9 });
      s.bass('houseBass', bar, [6, 7, 1, 7], '1-1-1-1-1-1-1-1-', { vel: 0.75, gate: 0.6 });
      s.beat('kick', bar, 3, 'x---x---x---x---');
      s.beat('clap', bar, 3, '----x-------x---', { vel: 0.75 });
      s.roll(bar + 1, 3);
      s.hit('riser', bar, 0, 1, (16 * 60) / 138);
      s.mel('vox', bar, [
        '6 . . . 5 . . . 3 . . . 5 . . .',
        '7 . . . 5 . . . 4 . . . 5 . . .',
        '8 . . . 7 . . . 8 . . . 10 . . .',
        '9 . . . 9 . 9 . 9 . . . - - - -',
      ], { oct: 1, vel: 0.9, cue: 1, vowels: ['ah', 'oh'] });
      s.hit('reverse', bar + 3, 12, 1, 0.43);
    }

    // Chorus: the synth hook, doubled by piano.
    const hook = [
      '8 . . 8 . . 7 . 8 . 5 . 3 . 5 .',
      '6 . . 6 . . 5 . 6 . . . - - 5 6',
      '8 . . 8 . . 6 . 4 . 6 . 8 . 6 .',
      '7 . . . 9 . . . 7 . . . - - 5 7',
      '8 . . 8 . . 7 . 8 . 10 . 8 . 5 .',
      '6 . . 6 . . 8 . 10 . . . - - 10 9',
      '8 . . 8 . . 6 . 8 . 11 . 10 . 8 .',
      '9 . . . 7 . . . 9 . 9 . 9 . - -',
    ];
    for (const [bar, last] of [[16, false], [36, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      s.beat('kick', bar, 8, 'x---x---x---x---');
      s.beat('clap', bar, 8, '----x-------x---');
      s.beat('snare', bar, 8, '----x-------x---', { vel: 0.4 });
      s.beat('snare', bar + 7, 1, '--------x-x-xxxx', { vel: 0.5 });
      s.beat('open', bar, 8, '--x---x---x---x-', { vel: 1.05 });
      s.beat('hat', bar, 8, 'xxoxxxoxxxoxxxox', { vel: 0.7 });
      s.bass('houseBass', bar, twice, '--1---1---1---18', { vel: 1.1 });
      s.chords('piano', bar, twice, stabs, { center: 62, vel: 0.95 });
      s.chords('superSaw', bar, twice, 'x.......x.......', { center: 60, vel: 0.6, gate: 1 });
      s.mel('houseLead', bar, hook, { oct: 1, vel: 1, cue: 1 });
      s.mel('organ', bar, hook, { oct: 1, vel: 0.7 });
      if (last) {
        s.mel('vox', bar, hook, { oct: 1, vel: 0.55, vowels: ['oh', 'ah', 'eh'] });
        s.arp('chip', bar, twice, [0, 4, 7, 9], { oct: 1, vel: 0.9 });
      }
      s.cue(bar, 'x---x---x---x---'.repeat(8), 0.4, 43);
    }

    // Bridge: big piano chords, the lighters-up moment.
    s.hit('crash', 24, 0, 0.6);
    s.chords('piano', 24, [6, 7, 1, 3, 6, 7, 1, 7], 'x.....x.....x...', { center: 62, vel: 1.1 });
    s.chords('pad', 24, [6, 7, 1, 3, 6, 7, 1, 7], 'x...............', { center: 60, vel: 1.1, gate: 1 });
    s.bass('subBass', 24, [6, 7, 1, 3, 6, 7, 1, 7], '1...............', { gate: 0.95 });
    s.beat('kick', 28, 4, 'x---x---x---x---', { vel: 0.8 });
    s.beat('rim', 24, 8, '----x-------x---');
    s.mel('vox', 24, [
      '8 . . . . . . . 6 . . . 5 . . .',
      '7 . . . . . . . 5 . . . 4 . . .',
      '5 . . . . . . . 3 . . . 5 . . .',
      '7 . . . . . . . . . . . - - - -',
      '8 . . . . . . . 6 . . . 8 . . .',
      '9 . . . . . . . 7 . . . 9 . . .',
      '10 . . . . . . . 8 . . . 5 . . .',
      '9 . . . . . . . . . . . - - - -',
    ], { oct: 1, vel: 0.9, cue: 1, vowels: ['oh', 'ah'] });

    s.hit('crash', 44);
    s.hit('kick', 44);
    s.hit('impact', 44);
    s.chords('superSaw', 44, [1], 'x...............', { center: 62, vel: 0.9 });
    s.mel('piano', 44, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
