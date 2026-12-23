import { MAJOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

const VERSE = [1, 5, 6, 4];
const CHORUS = [4, 5, 3, 6, 4, 5, 1, 1];

export const candyStatic: ComposedSong = {
  id: 'candy-static',
  title: 'Candy Static',
  artist: 'GlideBeat Originals',
  style: 'Bubbly pop',
  bpm: 104,
  bars: 36,
  levels: { easy: 1, normal: 3, hard: 6 },
  previewBar: 16,
  colors: ['#ff6fc4', '#6fe9ff'],
  pumpDepth: 0.35,
  palettes: [
    { a: '#58e6ff', b: '#b07bff', light: '#8f9bff', bg: '#0b1440' },
    { a: '#a88bff', b: '#6fe9ff', light: '#a9a0ff', bg: '#23104f' },
    { a: '#ff7fd2', b: '#ffd45e', light: '#ff9ad0', bg: '#4a1058' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.25, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.45, palette: 0 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 16, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'bridge', bar: 24, bars: 4, energy: 0.4, palette: 1 },
    { kind: 'finale', bar: 28, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(62, MAJOR, 0.16); // D major, light swing

    // Intro: plucks and a teaser of the hook.
    s.arp('pluck', 0, VERSE, [0, 4, 7, 9, 7, 4, 2, 4], { every: 2, vel: 0.8 });
    s.chords('pad', 0, VERSE, 'x...............', { center: 62, vel: 0.9, gate: 1 });
    s.mel('bell', 2, [
      '8 . . . 5 . . . 3 . . . 5 . . .',
      '6 . . . 5 . . . 8 . . . - - - -',
    ], { oct: 0, cue: 0.8 });
    s.beat('shaker', 2, 2, 'x.o.x.o.x.o.x.o.');
    s.hit('reverse', 3, 12, 1, 0.58);

    // Verse: bouncy bass, finger-snap groove, square lead.
    s.hit('crash', 4, 0, 0.7);
    s.beat('kick', 4, 8, 'x-----x-x-----o-');
    s.beat('clap', 4, 8, '----x-------x---', { vel: 0.75 });
    s.beat('hat', 4, 8, 'x-o-x-o-x-o-x-oo', { vel: 0.8 });
    s.beat('rim', 4, 8, '---o--o----o--o-', { vel: 0.6 });
    s.bass('popBass', 4, [...VERSE, ...VERSE], '1..1--1.-.1.5-8-');
    s.chords('keys', 4, [...VERSE, ...VERSE], '--x---x---x--x--', { center: 62, vel: 0.75, gate: 0.7 });
    s.mel('popLead', 4, [
      '3 . - 3 . - 5 . 3 . 2 . 1 . - -',
      '2 . - 2 . - 5 . . . - - 5 6 5 -',
      '3 . - 3 . - 5 . 8 . 7 . 5 . - -',
      '6 . . . 5 . 4 . . . - - 1 2 3 -',
      '3 . - 3 . - 5 . 3 . 2 . 1 . - -',
      '2 . - 2 . - 7 . . . - - 7 8 7 -',
      '8 . - 8 . - 7 . 5 . 3 . 5 . - -',
      '6 . . . 8 . 6 . 5 . . . - - - -',
    ], { oct: 1, vel: 0.85, cue: 1 });

    // Build: rising hook, roll into the chorus.
    s.chords('superSaw', 12, [4, 5, 6, 5], 'x...............', { center: 62, vel: 0.55, gate: 1 });
    s.bass('popBass', 12, [4, 5, 6, 5], '1-1-1-1-1-1-1-1-', { gate: 0.6 });
    s.beat('kick', 12, 3, 'x---x---x---x---');
    s.beat('clap', 12, 3, '----x-------x---', { vel: 0.7 });
    s.roll(14, 2);
    s.hit('riser', 12, 0, 1, (16 * 60) / 104);
    s.mel('vox', 12, [
      '4 . . . 6 . . . 8 . . . 6 . . .',
      '5 . . . 7 . . . 9 . . . 7 . . .',
      '6 . - 6 . - 8 . 6 . - 6 . - 8 .',
      '9 . - 9 . - 9 . 9 . 9 . - - - -',
    ], { oct: 0, vel: 0.9, cue: 1, vowels: ['oh', 'ah', 'eh', 'ah'] });
    s.hit('reverse', 15, 12, 1, 0.58);

    // Chorus twice: big chords, 3-3-2 hook doubled by the vocal chop.
    const hook = [
      '6 . . 5 . . 6 . 8 . . 6 . . 5 .',
      '7 . . 6 . . 7 . 9 . . . 7 . 5 .',
      '5 . . 3 . . 5 . 7 . . 5 . . 3 .',
      '8 . . . 6 . 5 . 6 . . . - - 5 6',
      '6 . . 5 . . 6 . 8 . . 6 . . 8 .',
      '9 . . 8 . . 7 . 5 . . . 7 . 8 .',
      '10 . . . 8 . . . 7 . 8 . 5 . . .',
      '8 . . . - - - - 8 - 8 - 8 . . .',
    ];
    for (const [bar, last] of [[16, false], [28, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      s.beat('kick', bar, 7, 'x-----x-x--x----');
      s.beat('kick', bar + 7, 1, 'x-------x-x-x---');
      s.beat('clap', bar, 7, '----x-------x---');
      s.beat('snare', bar, 7, '----x-------x-.o', { vel: 0.55 });
      s.beat('clap', bar + 7, 1, '--------x-x-x---');
      s.beat('hat', bar, 8, 'xoxoxoxoxoxoxoxo', { vel: 0.85 });
      s.beat('open', bar, 7, '--x---x---x---x-', { vel: 0.7 });
      s.bass('popBass', bar, CHORUS, '1..1..1-1..1..58', { vel: 1.05 });
      s.chords('superSaw', bar, CHORUS, 'x..x..x.x..x..x.', { center: 63, vel: 0.85, gate: 0.8 });
      s.arp('chip', bar, CHORUS, [0, 2, 4, 7], { oct: 1, vel: last ? 1 : 0.75 });
      s.mel('popLead', bar, hook, { oct: 1, vel: 1, cue: 1 });
      s.mel('vox', bar, hook, { oct: 0, vel: 0.6, vowels: ['ah', 'eh', 'oh', 'ah', 'ee'] });
      if (last) s.mel('bell', bar, hook, { oct: 1, vel: 0.7 });
      s.cue(bar, '----x-------x---'.repeat(7), 0.45, 58);
    }

    // Bridge: air, long notes.
    s.hit('crash', 24, 0, 0.6);
    s.chords('pad', 24, [6, 4, 1, 5], 'x...............', { center: 62, vel: 1.1, gate: 1 });
    s.arp('glass', 24, [6, 4, 1, 5], [0, 2, 4, 7, 9, 7, 4, 2], { every: 2, oct: 0, vel: 0.8 });
    s.bass('subBass', 24, [6, 4, 1, 5], '1.......1.......', { gate: 0.95 });
    s.beat('kick', 24, 3, 'x---------x-----', { vel: 0.8 });
    s.beat('rim', 24, 4, '----x-------x---');
    s.mel('vox', 24, [
      '8 . . . . . 7 . 6 . . . 5 . . .',
      '6 . . . . . 5 . 4 . . . - - - -',
      '5 . . . . . 3 . 5 . . . 8 . . .',
      '7 . . . . . . . 9 . . . - - - -',
    ], { oct: 0, vel: 0.85, cue: 1, vowels: ['oh', 'ah'] });
    s.roll(27, 1);
    s.hit('riser', 26, 0, 1, (8 * 60) / 104);

    // Last chord rings out.
    s.hit('crash', 36);
    s.hit('kick', 36);
    s.hit('impact', 36);
    s.chords('superSaw', 36, [1], 'x...............', { center: 63, vel: 0.9 });
    s.mel('bell', 36, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
