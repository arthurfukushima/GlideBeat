import { MINOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

const A = [6, 7, 1, 3];
const B = [6, 7, 1, 1];

export const hyperglide: ComposedSong = {
  id: 'hyperglide',
  title: 'Hyperglide',
  artist: 'GlideBeat Originals',
  style: 'Electro-pop / drum & bass',
  bpm: 170,
  bars: 60,
  levels: { easy: 3, normal: 6, hard: 10 },
  previewBar: 24,
  colors: ['#9dff6a', '#8a6bff'],
  pumpDepth: 0.42,
  palettes: [
    { a: '#8a7bff', b: '#4fe3ff', light: '#8fa0ff', bg: '#0d0b38' },
    { a: '#6affc9', b: '#5c8bff', light: '#6fe8ff', bg: '#05263a' },
    { a: '#ff4f9a', b: '#ffb84a', light: '#ff7aa8', bg: '#3a0a2a' },
    { a: '#a8ff5c', b: '#5cf2ff', light: '#b8ff8f', bg: '#0c2f2a' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 8, energy: 0.3, palette: 0 },
    { kind: 'verse', bar: 8, bars: 8, energy: 0.55, palette: 1 },
    { kind: 'build', bar: 16, bars: 8, energy: 0.65, palette: 0 },
    { kind: 'drop', bar: 24, bars: 16, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 40, bars: 8, energy: 0.4, palette: 1 },
    { kind: 'build', bar: 48, bars: 4, energy: 0.75, palette: 0 },
    { kind: 'finale', bar: 52, bars: 8, energy: 1, palette: 3 },
  ],
  compose() {
    const s = new Score(64, MINOR); // E minor
    const AB = [...A, ...B];

    // Intro: glassy arp, half-time hits.
    s.arp('glass', 0, AB, [0, 4, 7, 4, 9, 7, 4, 7], { every: 2, vel: 0.9 });
    s.chords('pad', 0, AB, 'x...............', { center: 62, vel: 1, gate: 1 });
    s.beat('kick', 4, 4, 'x---------------');
    s.beat('snare', 4, 4, '--------x-------', { vel: 0.6 });
    s.beat('hat', 4, 4, 'x-o-x-o-x-o-x-o-', { vel: 0.6 });
    s.mel('bell', 2, [
      '5 . . . . . . . 3 . . . . . . .',
      '7 . . . . . . . 5 . . . . . . .',
      '3 . . . . . . . 5 . . . . . . .',
      '4 . . . . . . . 7 . . . . . . .',
      '8 . . . . . . . 5 . . . 7 . . .',
      '5 . . . . . . . - - - - - - - -',
    ], { oct: 0, vel: 0.95, cue: 1 });
    s.hit('reverse', 7, 0, 1, 1.41);

    // Verse: the breakbeat arrives.
    const two = 'x---------x-----';
    s.hit('crash', 8, 0, 0.8);
    s.beat('kick', 8, 8, two);
    s.beat('snare', 8, 8, '----x--.-.--x--.');
    s.beat('hat', 8, 8, 'x-x-x-x-x-x-x-xo', { vel: 0.75 });
    s.bass('reese', 8, AB, '1.....1...5.....', { vel: 0.8 });
    s.chords('stab', 8, AB, 'x-----x---------', { center: 62, vel: 0.7 });
    s.mel('vox', 8, [
      '3 . . . 3 . . . 4 . . . 5 . . .',
      '4 . . . . . 2 . . . . . - - - -',
      '3 . . . 3 . . . 5 . . . 7 . . .',
      '5 . . . . . . . - - - - 3 . 4 .',
      '5 . . . 5 . . . 4 . . . 3 . . .',
      '4 . . . . . 7 . . . . . - - - -',
      '8 . . . 7 . . . 5 . . . 4 . . .',
      '3 . . . . . . . - - - - - - - -',
    ], { oct: 0, vel: 0.95, cue: 1, vowels: ['oh', 'ah', 'eh'] });
    s.cue(8, '----x-------x---'.repeat(8), 0.4, 50);

    // Build.
    s.hit('crash', 16, 0, 0.6);
    s.chords('superSaw', 16, [...A, 6, 6, 7, 7], 'x...............', { center: 62, vel: 0.55, gate: 1 });
    s.arp('chip', 16, [...A, 6, 6, 7, 7], [0, 2, 4, 7], { oct: 0, vel: 1 });
    s.beat('kick', 16, 6, 'x-------x-------');
    s.beat('clap', 16, 6, '--------x-------', { vel: 0.7 });
    s.bass('subBass', 16, [...A, 6, 6, 7, 7], '1...............', { gate: 0.95 });
    s.roll(20, 4);
    s.hit('riser', 18, 0, 1, (24 * 60) / 170);
    s.mel('hyperLead', 16, [
      '3 . . . . . . . 1 . . . 3 . . .',
      '4 . . . . . . . 2 . . . 4 . . .',
      '5 . . . . . . . 3 . . . 5 . . .',
      '7 . . . . . . . 5 . . . - - - -',
      '8 . . . 7 . . . 8 . . . 7 . . .',
      '8 . . . 7 . . . 8 . . . 10 . . .',
      '9 . . . 9 . . . 9 . . . 9 . . .',
      '9 . . . 9 . . . - - - - - - - -',
    ], { oct: 0, vel: 0.75, cue: 1 });
    s.hit('reverse', 23, 8, 1, 0.7);

    // Drop: 16 bars, second half varies the hook. Finale: 8 bars.
    const hookA = [
      '5 . . . 3 . 4 . 5 . . . 8 . 7 .',
      '7 . . . 4 . 5 . 7 . . . 5 . 4 .',
      '5 . . . . . 3 . 1 . . . - - 1 .',
      '3 . . 4 . . 5 . 7 . . . 8 . . .',
      '5 . . . 3 . 4 . 5 . . . 8 . 7 .',
      '9 . . . 7 . 8 . 9 . . . 11 . 9 .',
      '8 . . . . . . . 7 . . . 5 . . .',
      '8 . . . . . . . - - - - - - - -',
    ];
    const hookB = [
      '8 . . 8 . . 7 . 5 . . . 3 . . .',
      '9 . . 9 . . 8 . 7 . . . 4 . . .',
      '8 . . 8 . . 10 . 8 . . . 7 . . .',
      '5 . . 5 . . 7 . 8 . . . - - - -',
      '8 . . 8 . . 7 . 5 . . . 8 . . .',
      '9 . . 9 . . 11 . 9 . . . 7 . . .',
      '10 . . . 9 . . . 8 . . . 7 . . .',
      '8 . . . - - - - 8 . . . - - - -',
    ];
    for (const [bar, hook, last] of [[24, hookA, false], [32, hookB, false], [52, hookA, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.6);
      s.beat('kick', bar, 7, 'x---------x-----x-----x---x-----');
      s.beat('kick', bar + 7, 1, 'x---------x-x-x-');
      s.beat('snare', bar, 7, '----x--.-.--x--.----x--.-.--x-.o', { vel: 1.05 });
      s.beat('clap', bar, 8, '----x-------x---', { vel: 0.5 });
      s.beat('snare', bar + 7, 1, '----x-------xoxx');
      s.beat('hat', bar, 8, 'xoxoxoxoxoxoxoxo', { vel: 0.7 });
      s.beat('open', bar, 8, '--x---x---x---x-', { vel: 0.7 });
      s.bass('reese', bar, AB, '1..1..1...1.5...', { vel: 1 });
      s.chords('superSaw', bar, AB, 'x.....x...x.....', { center: 63, vel: 0.9, gate: 0.92 });
      s.mel('hyperLead', bar, hook, { oct: 0, vel: 1, cue: 1 });
      s.mel('bell', bar, hook, { oct: 1, vel: 0.45 });
      if (last) s.arp('chip', bar, AB, [0, 4, 7, 11], { oct: 1, vel: 1 });
      s.cue(bar, '----x-------x---'.repeat(8), 0.45, 50);
    }

    // Bridge: half-time, wide and slow.
    s.hit('crash', 40, 0, 0.7);
    s.hit('impact', 40, 0, 0.7);
    s.chords('pad', 40, [...A, 4, 6, 7, 7], 'x...............', { center: 62, vel: 1.25, gate: 1 });
    s.bass('subBass', 40, [...A, 4, 6, 7, 7], '1.........1.....', { gate: 0.95 });
    s.beat('kick', 40, 7, 'x---------x-----', { vel: 0.85 });
    s.beat('snare', 40, 7, '--------x-------', { vel: 0.8 });
    s.beat('hat', 40, 8, 'x---x---x---x-o-', { vel: 0.7 });
    s.arp('pluck', 40, [...A, 4, 6, 7, 7], [0, 4, 7, 9], { every: 2, oct: 0, vel: 0.7 });
    s.mel('vox', 40, [
      '5 . . . . . . . 8 . . . . . . .',
      '7 . . . . . . . 4 . . . . . . .',
      '5 . . . . . . . 3 . . . 4 . . .',
      '5 . . . . . . . - - - - - - - -',
      '6 . . . . . . . 8 . . . . . . .',
      '8 . . . . . . . 10 . . . . . . .',
      '9 . . . . . . . 7 . . . 9 . . .',
      '9 . . . . . . . - - - - - - - -',
    ], { oct: 0, vel: 0.95, cue: 1, vowels: ['ah', 'oh'] });

    // Short build back to full speed.
    s.chords('superSaw', 48, [6, 6, 7, 7], 'x.x.x.x.x.x.x.x.', { center: 62, vel: 0.5, gate: 0.6 });
    s.bass('reese', 48, [6, 6, 7, 7], '1-1-1-1-1-1-1-1-', { vel: 0.6, gate: 0.6 });
    s.beat('kick', 48, 3, 'x---x---x---x---');
    s.roll(48, 4);
    s.hit('riser', 48, 0, 1, (16 * 60) / 170);
    s.mel('hyperLead', 48, [
      '8 . . . 7 . . . 8 . . . 7 . . .',
      '8 . . . 7 . . . 8 . . . 10 . . .',
      '9 . . . 9 . . . 11 . . . 11 . . .',
      '12 . . . 12 . . . - - - - - - - -',
    ], { oct: 0, vel: 0.75, cue: 1 });
    s.hit('reverse', 51, 8, 1, 0.7);

    s.hit('crash', 60);
    s.hit('kick', 60);
    s.hit('impact', 60);
    s.chords('superSaw', 60, [1], 'x...............', { center: 63, vel: 0.95 });
    s.mel('bell', 60, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
