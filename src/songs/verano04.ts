import { MINOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

const PROG = [1, 4, 7, 3];

export const verano04: ComposedSong = {
  id: 'verano-04',
  title: 'Verano 04',
  artist: 'GlideBeat Originals',
  style: 'Latin pop / reggaeton',
  bpm: 98,
  bars: 32,
  levels: { easy: 2, normal: 4, hard: 7 },
  previewBar: 12,
  colors: ['#ffb03b', '#ff4f6d'],
  pumpDepth: 0.28,
  palettes: [
    { a: '#ffb03b', b: '#38d6c4', light: '#ffc76b', bg: '#0c2a44' },
    { a: '#ff7a59', b: '#ffd45e', light: '#ff9f7a', bg: '#3d1034' },
    { a: '#ffd23f', b: '#ff4f6d', light: '#ffc45a', bg: '#4a1428' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 2, energy: 0.35, palette: 0 },
    { kind: 'verse', bar: 2, bars: 8, energy: 0.55, palette: 0 },
    { kind: 'build', bar: 10, bars: 2, energy: 0.7, palette: 1 },
    { kind: 'drop', bar: 12, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 20, bars: 4, energy: 0.45, palette: 0 },
    { kind: 'finale', bar: 24, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(62, MINOR); // D minor
    const twice = [...PROG, ...PROG];
    // 3-3-2 snare over a straight kick: the dembow.
    const dembow = (bar: number, bars: number, vel = 1) => {
      s.beat('kick', bar, bars, 'x---x---x---x---');
      s.beat('snare', bar, bars, '---x--x----x--x-', { vel: 0.8 * vel });
      s.beat('rim', bar, bars, '---x--x----x--x-', { vel });
    };

    // Intro: solo guitar.
    s.arp('guitar', 0, [1, 7], [0, 4, 7, 9, 7, 4, 9, 7], { every: 2, vel: 0.9 });
    s.mel('guitar', 0, [
      '5 . . 5 . . 4 . 3 . . 4 . . 5 .',
      '4 . . 4 . . 3 . 2 . . . - - - -',
    ], { oct: 1, vel: 1, cue: 1 });
    s.beat('shaker', 0, 2, 'x.oxx.oxx.oxx.ox');
    s.beat('tom', 1, 1, '--------x--x--xx', { param: 3 });

    // Verse.
    s.hit('crash', 2, 0, 0.6);
    dembow(2, 8, 0.9);
    s.beat('shaker', 2, 8, 'x.o.x.o.x.o.x.o.');
    s.bass('deepBass', 2, twice, '1..1..5-1..1..5-');
    s.chords('guitar', 2, twice, '--x--x-x--x--x-x', { center: 62, vel: 0.5, gate: 0.6 });
    s.mel('vox', 2, [
      '5 5 . 5 . 4 . 3 . . 1 . 3 . - -',
      '4 4 . 4 . 3 . 4 . . 6 . 4 . - -',
      '4 4 . 4 . 3 . 2 . . 4 . 2 . - -',
      '3 . . 5 . . 3 . . . - - - - - -',
      '5 5 . 5 . 4 . 3 . . 5 . 8 . - -',
      '8 . 8 . . 6 . 4 . . 6 . 8 . - -',
      '7 7 . 7 . 6 . 4 . . 6 . 7 . - -',
      '5 . . 7 . . 5 . . . - - - - - -',
    ], { oct: 0, vel: 1, cue: 1, vowels: ['eh', 'ah', 'oh', 'ah'] });
    s.cue(2, 'x---x---x---x---'.repeat(8), 0.4, 50);

    // Build: snare picks up, brass climbs.
    s.chords('brass', 10, [6, 7], 'x..x..x.x..x..x.', { center: 64, vel: 0.8, gate: 0.7 });
    s.bass('deepBass', 10, [6, 7], '1-1-1-1-1-1-1-1-', { gate: 0.6 });
    s.beat('kick', 10, 1, 'x---x---x---x---');
    s.beat('kick', 11, 1, 'x---x---x-------');
    s.roll(10, 2);
    s.beat('tom', 11, 1, '--------x-x-xxxx', { param: 4 });
    s.hit('riser', 10, 0, 1, (8 * 60) / 98);
    s.mel('vox', 10, [
      '6 . . 6 . . 8 . 6 . . 6 . . 8 .',
      '7 . . 7 . . 9 . 7 . . . - - - -',
    ], { oct: 0, cue: 1, vowels: ['oh', 'eh'] });

    // Chorus: everybody sings, brass punches the gaps.
    const hook = [
      '8 . . 8 . . 7 . 8 . . 5 . . - -',
      '8 . . 8 . . 9 . 8 . . 6 . . - -',
      '7 . . 7 . . 6 . 7 . . 9 . . 7 .',
      '5 . . 7 . . 5 . 3 . . . - - - 7',
      '8 . . 8 . . 7 . 8 . . 10 . . - -',
      '11 . . 10 . . 8 . 6 . . 8 . . - -',
      '9 . . 9 . . 8 . 7 . . 9 . . 11 .',
      '10 . . . . . . . 7 . . . - - - -',
    ];
    const punches = [
      '- - - - - - - - - - - - - - 5 5',
      '4 . - - - - - - - - - - - - 6 6',
      '4 . - - - - - - - - - - - - - -',
      '- - - - - - - - - - 3 . 5 . - -',
      '- - - - - - - - - - - - - - 5 5',
      '4 . - - - - - - - - - - - - 6 6',
      '7 . - - - - - - - - - - - - - -',
      '- - - - - - - - - - 3 . 5 . 7 .',
    ];
    for (const [bar, last] of [[12, false], [24, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      dembow(bar, 8);
      s.beat('clap', bar, 8, '------x-------x-', { vel: 0.6 });
      s.beat('hat', bar, 8, 'x-x-x-x-x-x-x-xx', { vel: 0.8 });
      s.beat('shaker', bar, 8, 'x.oxx.oxx.oxx.ox');
      s.beat('tom', bar + 3, 1, '------------x-xx', { param: 4 });
      s.beat('tom', bar + 7, 1, '--------x--x--xx', { param: 3 });
      s.bass('deepBass', bar, twice, '1..1..5-1..1..58', { vel: 1.05 });
      s.chords('guitar', bar, twice, 'x--x--x-x--x--x-', { center: 62, vel: 0.6, gate: 0.7 });
      s.chords('strings', bar, twice, 'x...............', { center: 69, vel: 0.55, gate: 1 });
      s.mel('vox', bar, hook, { oct: 0, vel: 1, cue: 1, vowels: ['oh', 'eh', 'oh', 'ah'] });
      s.mel('popLead', bar, hook, { oct: last ? 1 : 0, vel: 0.55 });
      s.mel('brass', bar, punches, { oct: 1, vel: 1 });
      if (last) s.chords('brass', bar, twice, 'x-----x---------', { center: 64, vel: 0.65, gate: 0.6 });
      s.cue(bar, 'x-------x-------'.repeat(8), 0.42, 50);
    }

    // Bridge: back to the beach with one guitar.
    s.hit('crash', 20, 0, 0.5);
    s.arp('guitar', 20, [6, 7, 1, 7], [0, 4, 7, 9, 7, 4, 9, 7], { every: 2, vel: 0.85 });
    s.chords('pad', 20, [6, 7, 1, 7], 'x...............', { center: 62, vel: 0.9, gate: 1 });
    s.bass('subBass', 20, [6, 7, 1, 7], '1.......1.......', { gate: 0.95 });
    s.beat('kick', 20, 3, 'x-------x-------');
    s.beat('rim', 20, 4, '---x--x----x--x-', { vel: 0.8 });
    s.mel('vox', 20, [
      '8 . . . . . 6 . 5 . . . 3 . . .',
      '4 . . . . . 5 . 7 . . . - - - -',
      '8 . . . . . 7 . 5 . . . 8 . . .',
      '9 . . . . . . . 7 . . . - - - -',
    ], { oct: 0, vel: 0.95, cue: 1, vowels: ['ah', 'oh'] });
    s.beat('tom', 23, 1, '--------x-x-xxxx', { param: 4 });
    s.hit('riser', 22, 0, 1, (8 * 60) / 98);

    s.hit('crash', 32);
    s.hit('kick', 32);
    s.hit('impact', 32);
    s.chords('brass', 32, [1], 'x...------------', { center: 64 });
    s.mel('guitar', 32, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
