import { MINOR, Score } from '../../src/music/score.ts';
import type { ComposedSong } from '../../src/songs/types.ts';

const PROG = [4, 7, 3, 1];

export const mirrorball: ComposedSong = {
  id: 'mirrorball',
  title: 'Mirrorball',
  artist: 'GlideBeat Originals',
  style: 'Disco house',
  bpm: 122,
  bars: 40,
  levels: { easy: 2, normal: 5, hard: 7 },
  previewBar: 16,
  colors: ['#ffd76b', '#b78bff'],
  pumpDepth: 0.5,
  palettes: [
    { a: '#b78bff', b: '#ffd76b', light: '#c5a6ff', bg: '#1b0f45' },
    { a: '#ff9f5a', b: '#ff5fa8', light: '#ffb988', bg: '#3a1238' },
    { a: '#ffd76b', b: '#ff6fd0', light: '#ffe09a', bg: '#43152f' },
    { a: '#6fe0ff', b: '#ffd76b', light: '#9ee9ff', bg: '#0f2150' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.35, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.55, palette: 0 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 16, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'bridge', bar: 24, bars: 4, energy: 0.4, palette: 3 },
    { kind: 'build', bar: 28, bars: 4, energy: 0.7, palette: 1 },
    { kind: 'finale', bar: 32, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(59, MINOR, 0.1); // B minor, a touch of swing
    const twice = [...PROG, ...PROG];
    const strum = 'x-xx-xx-x-xx-xxo';

    // Intro: kick and rhythm guitar, then bass.
    s.beat('kick', 0, 4, 'x---x---x---x---');
    s.beat('open', 2, 2, '--x---x---x---x-', { vel: 0.8 });
    s.chords('chop', 0, PROG, strum, { center: 66, add: [6] });
    s.bass('slapBass', 2, PROG.slice(2), '1-8-1-8-1-8-1-8-', { vel: 0.8 });
    s.cue(1, 'X---x---x---x---X--x--x-X---x---X---x---X---x---', 0.8);
    s.hit('reverse', 3, 8, 1, 0.98);

    // Verse: octave bass, piano, an easy-going tune.
    s.hit('crash', 4, 0, 0.7);
    s.beat('kick', 4, 8, 'x---x---x---x---');
    s.beat('clap', 4, 8, '----x-------x---', { vel: 0.85 });
    s.beat('open', 4, 8, '--x---x---x---x-', { vel: 0.9 });
    s.beat('hat', 4, 8, 'xo-oxo-oxo-oxo-o', { vel: 0.6 });
    s.bass('slapBass', 4, twice, '1-8-1-81-18-1-8-');
    s.chords('chop', 4, twice, strum, { center: 66, vel: 0.8, add: [6] });
    s.chords('piano', 4, twice, 'x-----x---------', { center: 60, vel: 0.8, add: [6] });
    s.mel('vox', 4, [
      '- - 6 . 6 . 8 . 6 . . 5 . . 4 .',
      '4 . . . 2 . . . - - - - - - - -',
      '- - 5 . 5 . 7 . 5 . . 4 . . 3 .',
      '3 . . . . . 1 . - - - - - - - -',
      '- - 6 . 6 . 8 . 6 . . 8 . . 9 .',
      '9 . . . 7 . . . - - - - 7 . 9 .',
      '10 . . . 9 . 7 . 5 . . 7 . . 5 .',
      '8 . . . . . . . - - - - - - - -',
    ], { oct: 0, vel: 1, cue: 1, vowels: ['oh', 'ah', 'eh'] });
    s.cue(4, ('x-------x-------'.repeat(3) + 'x---------------').repeat(2), 0.4, 47);

    // Builds: strings climb over a stuttering guitar.
    for (const bar of [12, 28]) {
      s.chords('strings', bar, [6, 7, 1, 7], 'x...............', { center: 66, vel: 0.9, gate: 1 });
      s.chords('chop', bar, [6, 7, 1, 7], 'x-x-x-x-x-x-x-x-', { center: 66, vel: 0.9, add: [6] });
      s.bass('slapBass', bar, [6, 7, 1, 7], '1-1-1-1-1-1-1-1-', { vel: 0.8, gate: 0.6 });
      s.beat('kick', bar, 3, 'x---x---x---x---');
      s.beat('clap', bar, 3, '----x-------x---', { vel: 0.8 });
      s.roll(bar + 2, 2);
      s.hit('riser', bar, 0, 1, (16 * 60) / 122);
      s.mel('strings', bar, [
        '6 . . . 8 . . . 10 . . . 8 . . .',
        '7 . . . 9 . . . 11 . . . 9 . . .',
        '8 . . 8 . . 10 . 8 . . 8 . . 10 .',
        '9 . 9 . 9 . 9 . 11 . . . - - - -',
      ], { oct: 1, vel: 1.1, cue: 1 });
      s.hit('reverse', bar + 3, 12, 1, 0.49);
    }

    // Chorus.
    const hook = [
      '8 . . 6 . . 8 . . 9 . . 8 . 6 .',
      '7 . . 9 . . 7 . . . - - 4 . 5 .',
      '7 . . 5 . . 7 . . 8 . . 7 . 5 .',
      '5 . . . 3 . . . 1 . . . 3 . 5 .',
      '8 . . 6 . . 8 . . 9 . . 8 . 6 .',
      '9 . . 11 . . 9 . . . - - - - 9 .',
      '10 . . 9 . . 7 . . 5 . . 7 . 9 .',
      '8 . . . 8 . 8 . 8 . . . - - - -',
    ];
    const discoStrings = [
      '- - - - - - - - 11 . 10 . 8 . 6 .',
      '7 . . . . . . . - - - - - - - -',
      '- - - - - - - - 10 . 9 . 7 . 5 .',
      '8 . . . . . . . - - - - - - - -',
    ];
    for (const [bar, last] of [[16, false], [32, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      s.beat('kick', bar, 7, 'x---x---x---x---');
      s.beat('kick', bar + 7, 1, 'x---x-x-x-------');
      s.beat('clap', bar, 8, '----x-------x---');
      s.beat('snare', bar, 8, '----x-------x---', { vel: 0.4 });
      s.beat('open', bar, 8, '--x---x---x---x-', { vel: 1.05 });
      s.beat('hat', bar, 8, 'xo-oxo-oxo-oxo-o', { vel: 0.75 });
      s.beat('shaker', bar, 8, 'x.o.x.o.x.o.x.o.');
      s.beat('tom', bar + 7, 1, '----------x-x-xx', { param: 4 });
      s.bass('slapBass', bar, twice, '1-8-1-81-18-1-88', { vel: 1.05 });
      s.chords('chop', bar, twice, strum, { center: 66, vel: 1, add: [6] });
      s.chords('piano', bar, twice, 'x--x--x---x--x--', { center: 60, vel: 0.85, add: [6] });
      s.mel('vox', bar, hook, { oct: 0, vel: 1.05, cue: 1, vowels: ['ah', 'oh', 'eh', 'ah'] });
      s.mel('strings', bar, [...discoStrings, ...discoStrings], { oct: 1, vel: 1 });
      if (last) s.mel('houseLead', bar, hook, { oct: 1, vel: 0.65 });
      s.cue(bar, ('x-------x-------'.repeat(2) + 'x---------------'.repeat(2)).repeat(2), 0.42, 47);
    }

    // Bridge: electric piano under the lights.
    s.hit('crash', 24, 0, 0.6);
    s.chords('piano', 24, PROG, 'x.....x.....x...', { center: 62, vel: 1.1, add: [6] });
    s.chords('pad', 24, PROG, 'x...............', { center: 60, vel: 1, gate: 1, add: [6] });
    s.bass('subBass', 24, PROG, '1...............', { gate: 0.95 });
    s.beat('rim', 24, 4, '----x-------x---');
    s.beat('shaker', 24, 4, 'x.o.x.o.x.o.x.o.');
    s.mel('bell', 24, [
      '8 . . . . . . . 6 . . . 4 . . .',
      '7 . . . . . . . 9 . . . - - - -',
      '7 . . . . . . . 5 . . . 3 . . .',
      '8 . . . . . . . 5 . . . - - - -',
    ], { oct: 1, vel: 1, cue: 1 });

    s.hit('crash', 40);
    s.hit('kick', 40);
    s.hit('impact', 40);
    s.chords('piano', 40, [1], 'x...............', { center: 60, add: [6] });
    s.chords('strings', 40, [1], 'x...............', { center: 66 });
    s.mel('bell', 40, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
