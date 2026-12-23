import { MINOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

const PROG = [1, 6, 3, 7];

export const neonSkyline: ComposedSong = {
  id: 'neon-skyline',
  title: 'Neon Skyline',
  artist: 'GlideBeat Originals',
  style: 'Dance / house',
  bpm: 128,
  bars: 44,
  levels: { easy: 2, normal: 5, hard: 8 },
  previewBar: 20,
  colors: ['#45d9ff', '#ff4fb8'],
  pumpDepth: 0.62,
  palettes: [
    { a: '#5ad8ff', b: '#8f7bff', light: '#7f8cff', bg: '#070f33' },
    { a: '#38f0ff', b: '#ff5cc0', light: '#4fd6ff', bg: '#06203d' },
    { a: '#ffb347', b: '#ff5f8f', light: '#ffbf6a', bg: '#3a1230' },
    { a: '#ff5cc8', b: '#7c6bff', light: '#ff7bd8', bg: '#2b0b40' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.3, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.5, palette: 1 },
    { kind: 'build', bar: 12, bars: 8, energy: 0.65, palette: 3 },
    { kind: 'drop', bar: 20, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 28, bars: 4, energy: 0.35, palette: 0 },
    { kind: 'build', bar: 32, bars: 4, energy: 0.7, palette: 3 },
    { kind: 'finale', bar: 36, bars: 8, energy: 1, palette: 1 },
  ],
  compose() {
    const s = new Score(57, MINOR); // A minor
    const twice = [...PROG, ...PROG];

    // Intro: four-on-the-floor and filtered stabs.
    s.beat('kick', 0, 4, 'x---x---x---x---');
    s.beat('hat', 0, 4, '--o---o---o---o-');
    s.beat('shaker', 2, 2, 'x.o.x.o.x.o.x.o.');
    s.chords('stab', 0, PROG, 'x--x--x---x--x--', { center: 60, vel: 0.8 });
    s.cue(2, 'X-----x---x-----X-----x---x-----', 0.8);
    s.hit('reverse', 3, 8, 1, 0.94);

    // Verse: rolling off-beat bass with a question-and-answer vocal chop.
    s.hit('crash', 4, 0, 0.8);
    s.beat('kick', 4, 8, 'x---x---x---x---');
    s.beat('clap', 4, 8, '----x-------x---', { vel: 0.85 });
    s.beat('open', 4, 8, '--x---x---x---x-');
    s.beat('hat', 4, 8, 'x-oxx-oxx-oxx-ox', { vel: 0.6 });
    s.bass('houseBass', 4, twice, '--1.--1.--1.-18-');
    s.chords('stab', 4, twice, '---x--x----x--x-', { center: 60, vel: 0.75 });
    s.mel('vox', 4, [
      '5 . . 5 . . 3 . . . - - - - - -',
      '- - - - 1 . 3 . 4 . . . 3 . - -',
      '5 . . 5 . . 7 . . . - - - - - -',
      '- - - - 4 . 5 . 4 . . . 2 . - -',
      '5 . . 5 . . 3 . . . - - - - 3 4',
      '5 . . . 8 . 7 . 5 . . . 3 . - -',
      '5 . . 5 . . 7 . . . - - - - 7 8',
      '9 . . . 7 . 5 . 4 . . . - - - -',
    ], { oct: 1, vel: 0.85, cue: 1, vowels: ['ah', 'eh', 'oh'] });
    s.cue(4, 'x---x---x---x---'.repeat(8), 0.35, 45);

    // Build 1: chords open up, the arp climbs.
    s.chords('superSaw', 12, [6, 7, 1, 3, 6, 7, 1, 7], 'x.......x.......', { center: 62, vel: 0.55, gate: 1 });
    s.arp('pluck', 12, [6, 7, 1, 3, 6, 7, 1, 7], [0, 4, 7, 4, 9, 7, 4, 7], { oct: 0, vel: 0.85 });
    s.beat('kick', 12, 6, 'x---x---x---x---');
    s.beat('clap', 12, 6, '----x-------x---', { vel: 0.7 });
    s.bass('houseBass', 12, [6, 7, 1, 3, 6, 7, 1, 7], '1.......1.......', { vel: 0.8 });
    s.roll(16, 4);
    s.hit('riser', 16, 0, 1, (16 * 60) / 128);
    s.mel('houseLead', 12, [
      '3 . . . . . 1 . 3 . . . 5 . . .',
      '4 . . . . . 2 . 4 . . . 7 . . .',
      '5 . . . . . 3 . 5 . . . 8 . . .',
      '7 . . . . . 5 . 3 . . . - - - -',
      '3 . . 3 . . 5 . 3 . . 3 . . 5 .',
      '4 . . 4 . . 7 . 4 . . 4 . . 7 .',
      '5 . . . 5 . . . 8 . . . 8 . . .',
      '9 . 9 . 9 . 9 . 9 . . . - - - -',
    ], { oct: 1, vel: 0.7, cue: 1 });
    s.hit('reverse', 19, 12, 1, 0.47);

    // Drop.
    const hook = [
      '5 . . 5 . . 3 . . 1 . . 3 . 4 .',
      '5 . . 3 . . 1 . . . - - 1 . 3 .',
      '5 . . 5 . . 7 . . 8 . . 7 . 5 .',
      '4 . . . 2 . . . 4 . 5 . 4 . 2 .',
      '5 . . 5 . . 3 . . 1 . . 3 . 4 .',
      '8 . . 7 . . 5 . . . - - 5 . 7 .',
      '10 . . 8 . . 7 . . 8 . . 7 . 5 .',
      '9 . . . 7 . . . 5 . 5 . 5 . . .',
    ];
    for (const [bar, last] of [[20, false], [36, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      s.beat('kick', bar, 7, 'x---x---x---x---');
      s.beat('kick', bar + 7, 1, 'x---x---x-x-x---');
      s.beat('clap', bar, 8, '----x-------x---');
      s.beat('snare', bar, 8, '----x-------x---', { vel: 0.4 });
      s.beat('open', bar, 8, '--x---x---x---x-', { vel: 1.05 });
      s.beat('hat', bar, 8, 'xxoxxxoxxxoxxxox', { vel: 0.7 });
      s.beat('shaker', bar, 8, 'x.o.x.o.x.o.x.o.');
      s.bass('houseBass', bar, twice, '-11.-11.-11.-118', { vel: 1.05 });
      s.chords('superSaw', bar, twice, 'x..x..x..x..x.x.', { center: 62, vel: 0.95, gate: 0.85 });
      s.mel('houseLead', bar, hook, { oct: 1, vel: 1, cue: 1 });
      if (last) {
        s.mel('vox', bar, hook, { oct: 1, vel: 0.55, vowels: ['ah', 'oh', 'eh'] });
        s.arp('chip', bar, twice, [0, 4, 7, 11], { oct: 1, vel: 1 });
      }
      s.cue(bar, 'x---x---x---x---'.repeat(8), 0.4, 45);
    }

    // Bridge: the city at 4 a.m.
    s.hit('crash', 28, 0, 0.6);
    s.chords('pad', 28, PROG, 'x...............', { center: 60, vel: 1.2, gate: 1 });
    s.bass('subBass', 28, PROG, '1...............', { gate: 0.95 });
    s.arp('glass', 28, PROG, [0, 4, 7, 9, 11, 9, 7, 4], { every: 2, oct: 1, vel: 0.75 });
    s.beat('rim', 28, 4, '------x-----x---');
    s.mel('bell', 28, [
      '5 . . . . . . . 8 . . . 7 . . .',
      '5 . . . . . . . 3 . . . - - - -',
      '7 . . . . . . . 10 . . . 8 . . .',
      '9 . . . . . . . 7 . . . - - - -',
    ], { oct: 1, vel: 1, cue: 1 });

    // Build 2.
    s.chords('superSaw', 32, [6, 7, 1, 7], 'x.x.x.x.x.x.x.x.', { center: 62, vel: 0.5, gate: 0.6 });
    s.bass('houseBass', 32, [6, 7, 1, 7], '1-1-1-1-1-1-1-1-', { vel: 0.7, gate: 0.6 });
    s.beat('kick', 32, 3, 'x---x---x---x---');
    s.roll(32, 4);
    s.hit('riser', 32, 0, 1, (16 * 60) / 128);
    s.mel('houseLead', 32, [
      '3 . . 3 . . 5 . 3 . . 3 . . 5 .',
      '4 . . 4 . . 7 . 4 . . 4 . . 7 .',
      '5 . . . 8 . . . 5 . . . 8 . . .',
      '9 . 9 . 9 . 9 . 9 . . . - - - -',
    ], { oct: 1, vel: 0.75, cue: 1 });
    s.hit('reverse', 35, 12, 1, 0.47);

    s.hit('crash', 44);
    s.hit('kick', 44);
    s.hit('impact', 44);
    s.chords('superSaw', 44, [1], 'x...............', { center: 62, vel: 0.9 });
    s.mel('bell', 44, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
