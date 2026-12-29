import { MINOR, Score } from '../../src/music/score.ts';
import type { ComposedSong } from '../../src/songs/types.ts';

const PROG = [1, 1, 6, 7];

export const velvetRope: ComposedSong = {
  id: 'velvet-rope',
  title: 'Velvet Rope',
  artist: 'GlideBeat Originals',
  style: '2000s R&B club',
  bpm: 96,
  bars: 32,
  levels: { easy: 2, normal: 4, hard: 6 },
  previewBar: 12,
  colors: ['#d64bff', '#ffc861'],
  pumpDepth: 0.22,
  palettes: [
    { a: '#a86bff', b: '#ff6fae', light: '#b08cff', bg: '#1a0b3c' },
    { a: '#ff6fae', b: '#ffc861', light: '#ff9cc0', bg: '#3a0c34' },
    { a: '#ffc861', b: '#d64bff', light: '#ffd58a', bg: '#3c1430' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 2, energy: 0.35, palette: 0 },
    { kind: 'verse', bar: 2, bars: 8, energy: 0.55, palette: 0 },
    { kind: 'build', bar: 10, bars: 2, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 12, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'bridge', bar: 20, bars: 4, energy: 0.45, palette: 1 },
    { kind: 'finale', bar: 24, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(57, MINOR, 0.14); // A minor, light swing
    const twice = [...PROG, ...PROG];
    // The plucked riff that runs through the whole song.
    const riff = [
      '1 . - 1 3 . - 5 . - 4 . 3 . - -',
      '1 . - 1 3 . - 4 . - 3 . 0 . - -',
      '1 . - 1 3 . - 6 . - 5 . 3 . - -',
      '2 . - 2 4 . - 7 . - 5 . 4 . - -',
    ];

    // Intro: riff and claps only.
    s.mel('guitar', 0, riff.slice(0, 2), { oct: 1, cue: 0.9 });
    s.beat('clap', 0, 2, '----x-------x---', { vel: 0.8 });
    s.beat('shaker', 1, 1, 'x.o.x.o.x.o.x.o.');
    s.hit('reverse', 1, 12, 1, 0.62);

    // Verse: lots of space, deep bass, smooth lead line.
    s.hit('crash', 2, 0, 0.6);
    s.beat('kick', 2, 8, 'x-----x---x--x--');
    s.beat('clap', 2, 8, '----x-------x---', { vel: 0.95 });
    s.beat('hat', 2, 8, 'x-x-x-xxx-x-x-x.', { vel: 0.65 });
    s.beat('rim', 2, 8, '-------x------o-', { vel: 0.7 });
    s.bass('deepBass', 2, twice, '1.....1---1..5--');
    s.mel('guitar', 2, [...riff, ...riff], { oct: 1, vel: 0.65 });
    s.chords('pad', 2, twice, 'x...............', { center: 60, vel: 0.55, gate: 1, add: [6] });
    s.mel('vox', 2, [
      '- - 5 . 5 . 5 . 4 . 3 . 4 . . .',
      '- - 3 . 4 . 3 . 1 . . . - - - -',
      '- - 5 . 6 . 5 . 3 . 5 . 6 . . .',
      '- - 5 . 4 . 2 . 4 . . . - - - -',
      '- - 5 . 5 . 5 . 4 . 3 . 4 . . .',
      '- - 5 . 7 . 5 . 8 . . . - - - -',
      '- - 8 . 8 . 6 . 5 . 6 . 8 . . .',
      '- - 7 . 5 . 4 . 2 . . . - - - -',
    ], { oct: 0, vel: 1, cue: 1, vowels: ['oh', 'ah', 'eh'] });
    s.cue(2, 'x---x-------x---'.repeat(8), 0.45, 45);

    // Build.
    s.chords('strings', 10, [6, 7], 'x...............', { center: 64, vel: 0.9, gate: 1 });
    s.bass('deepBass', 10, [6, 7], '1..1..1.1..1..1.');
    s.beat('kick', 10, 2, 'x-----x-x-------');
    s.beat('clap', 10, 2, '----x-------x---');
    s.roll(11, 1);
    s.hit('riser', 10, 0, 1, (8 * 60) / 96);
    s.mel('vox', 10, [
      '3 . . 3 . . 5 . 6 . . 5 . . 6 .',
      '7 . . 7 . . 8 . 9 . . . - - - -',
    ], { oct: 0, cue: 1, vowels: ['ah', 'oh'] });

    // Chorus: the voice calls, brass answers.
    const hook = [
      '8 . 8 . - 7 . 5 . . 7 . 8 . - -',
      '8 . 8 . - 7 . 5 . . 4 . 3 . - -',
      '8 . 8 . - 7 . 5 . . 7 . 8 . - -',
      '9 . . . 7 . . . 5 . 4 . 2 . - -',
      '8 . 8 . - 7 . 5 . . 7 . 8 . - -',
      '10 . . . 9 . 8 . 7 . . . 7 . - -',
      '10 . 10 . - 8 . 6 . . 8 . 10 . - -',
      '9 . . 9 . . 8 . 7 . . . - - - -',
    ];
    const answer = [
      '- - - - - - - - - - - - - - - -',
      '- - - - - - - - - - - - - 1 3 5',
      '6 . . . - - - - - - - - - - - -',
      '- - - - - - - - - - - - - 4 5 7',
      '8 . . . - - - - - - - - - - - -',
      '- - - - - - - - - - - - - 3 5 7',
      '8 . . . - - - - - - - - - - - -',
      '- - - - - - - - - - 7 . 7 . 7 .',
    ];
    for (const [bar, last] of [[12, false], [24, true]] as const) {
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.6);
      s.beat('kick', bar, 8, 'x--x--x---x--x--');
      s.beat('clap', bar, 8, '----x-------x---', { vel: 1.05 });
      s.beat('snare', bar, 8, '----x-------x--.', { vel: 0.6 });
      s.beat('hat', bar, 8, 'x-xxx-x-xxx-x-xx', { vel: 0.75 });
      s.beat('open', bar, 8, '------x-------x-', { vel: 0.6 });
      s.bass('deepBass', bar, twice, '1..1..1---1..58-', { vel: 1.08 });
      s.mel('guitar', bar, [...riff, ...riff], { oct: 1, vel: 0.85 });
      s.chords('strings', bar, twice, 'x...............', { center: 67, vel: 0.6, gate: 1 });
      s.chords('orchHit', bar, twice, 'x-----x---------', { center: 60, vel: 0.6, gate: 0.6 });
      s.mel('vox', bar, hook, { oct: 0, vel: 1.1, cue: 1, vowels: ['eh', 'ah', 'oh', 'ah'] });
      s.mel('brass', bar, answer, { oct: 1, vel: 1.1 });
      if (last) s.mel('hyperLead', bar, hook, { oct: 1, vel: 0.45 });
      s.cue(bar, '------------x---'.repeat(8), 0.45, 45);
    }

    // Bridge: half the band leaves the floor.
    s.hit('crash', 20, 0, 0.5);
    s.chords('pad', 20, [4, 1, 6, 7], 'x...............', { center: 62, vel: 1.1, gate: 1, add: [6] });
    s.chords('piano', 20, [4, 1, 6, 7], 'x-----x-----x---', { center: 62, vel: 0.8 });
    s.bass('subBass', 20, [4, 1, 6, 7], '1.........1.....', { gate: 0.95 });
    s.beat('kick', 20, 4, 'x---------x-----');
    s.beat('rim', 20, 4, '----x-------x--o');
    s.mel('vox', 20, [
      '6 . . . 5 . 4 . 6 . . . 8 . . .',
      '7 . . . 5 . . . 3 . . . - - - -',
      '6 . . . 5 . 3 . 6 . . . 8 . . .',
      '9 . . . . . . . 7 . . . - - - -',
    ], { oct: 0, cue: 1, vowels: ['oh', 'ah'] });
    s.roll(23, 1);
    s.hit('riser', 22, 0, 1, (8 * 60) / 96);

    s.hit('crash', 32);
    s.hit('kick', 32);
    s.hit('impact', 32);
    s.chords('orchHit', 32, [1], 'x...............', { center: 60 });
    s.mel('guitar', 32, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
