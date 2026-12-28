import { HARMONIC_MINOR, Score } from '../../src/music/score.ts';
import type { ComposedSong } from '../../src/songs/types.ts';

const PROG = [1, 6, 4, 5];

export const dialUpHeart: ComposedSong = {
  id: 'dial-up-heart',
  title: 'Dial-Up Heart',
  artist: 'GlideBeat Originals',
  style: 'Y2K teen pop',
  bpm: 100,
  bars: 32,
  levels: { easy: 1, normal: 3, hard: 6 },
  previewBar: 12,
  colors: ['#ff5f9e', '#8fd0ff'],
  pumpDepth: 0.25,
  palettes: [
    { a: '#8fd0ff', b: '#c9a2ff', light: '#a9c4ff', bg: '#101c4a' },
    { a: '#ff8fc0', b: '#8fd0ff', light: '#ffa9d4', bg: '#35104a' },
    { a: '#ff5f9e', b: '#ffe07a', light: '#ff9ec4', bg: '#4f0f3c' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 2, energy: 0.3, palette: 0 },
    { kind: 'verse', bar: 2, bars: 8, energy: 0.5, palette: 0 },
    { kind: 'build', bar: 10, bars: 2, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 12, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'bridge', bar: 20, bars: 4, energy: 0.4, palette: 1 },
    { kind: 'finale', bar: 24, bars: 8, energy: 1, palette: 2 },
  ],
  compose() {
    const s = new Score(60, HARMONIC_MINOR); // C minor
    const twice = [...PROG, ...PROG];

    // Intro: orchestra hits and a music-box teaser.
    s.hit('crash', 0, 0, 0.7);
    s.chords('orchHit', 0, [1, 5], 'x--x--x---------', { center: 62, vel: 1, gate: 0.7 });
    s.bass('slapBass', 0, [1, 5], '1--1--1---------');
    s.beat('kick', 0, 2, 'x--x--x---------');
    s.mel('bell', 0, [
      '- - - - - - - - 5 . 3 . 4 . 5 .',
      '- - - - - - - - 7 . . . 9 . . .',
    ], { oct: 1, vel: 0.9, cue: 0.9 });
    s.cue(0, 'X--x--X---------X--x--X---------', 0.8);
    s.hit('reverse', 1, 12, 1, 0.6);

    // Verse: stop-start bass and a close, chatty tune.
    s.hit('crash', 2, 0, 0.7);
    s.beat('kick', 2, 8, 'x--x--x---x-----');
    s.beat('snare', 2, 8, '----x-------x---', { vel: 0.8 });
    s.beat('clap', 2, 8, '----x-------x---', { vel: 0.6 });
    s.beat('hat', 2, 8, 'x-xxx-x-x-xxx-xo', { vel: 0.7 });
    s.bass('slapBass', 2, twice, '1--1--1---1-58--');
    s.chords('keys', 2, twice, 'x-----x---------', { center: 62, vel: 0.8, gate: 0.6 });
    s.arp('guitar', 2, twice, [0, 4, 7, 4, 9, 7, 4, 2], { every: 2, vel: 0.55 });
    s.mel('vox', 2, [
      '1 . 1 . 3 . 1 . - - 3 . 4 . 3 .',
      '1 . . . . . - - - - 1 . 3 . 1 .',
      '4 . 4 . 6 . 4 . - - 4 . 6 . 4 .',
      '5 . . . 2 . . . - - - - - - - -',
      '1 . 1 . 3 . 1 . - - 3 . 4 . 5 .',
      '6 . . . 5 . 3 . - - 3 . 4 . 5 .',
      '6 . 6 . 5 . 4 . - - 4 . 5 . 6 .',
      '7 . . . 5 . . . - - - - - - - -',
    ], { oct: 0, vel: 0.95, cue: 1, vowels: ['ah', 'eh', 'oh', 'ee'] });
    s.cue(2, '----x-------x---'.repeat(8), 0.42, 58);

    // Pre-chorus.
    s.chords('strings', 10, [4, 5], 'x...............', { center: 65, vel: 0.9, gate: 1 });
    s.bass('slapBass', 10, [4, 5], '1-1-1-1-1-1-1-1-', { gate: 0.6 });
    s.beat('kick', 10, 1, 'x---x---x---x---');
    s.beat('kick', 11, 1, 'x-------x-------');
    s.roll(10, 2);
    s.hit('riser', 10, 0, 1, (8 * 60) / 100);
    s.mel('vox', 10, [
      '4 . . 4 . . 6 . 8 . . 8 . . 6 .',
      '7 . . 7 . . 8 . 9 . . . - - - -',
    ], { oct: 0, cue: 1, vowels: ['oh', 'ah'] });

    // Chorus. The last one moves up a tone.
    const hook = [
      '5 . 5 . 5 . 3 . . 4 . . 5 . - -',
      '8 . . 6 . . 5 . 3 . . . - - - 4',
      '6 . 6 . 6 . 4 . . 5 . . 6 . - -',
      '7 . . 8 . . 7 . 5 . . . - - - 4',
      '5 . 5 . 5 . 3 . . 4 . . 5 . - -',
      '8 . . 6 . . 8 . 10 . . . - - - 9',
      '8 . . 9 . . 10 . 8 . . 6 . . 4 .',
      '9 . 8 . 7 . 9 . 7 . . . - - - -',
    ];
    // Third below or above the tune, picked to stay inside each chord.
    const harmony = [
      '3 . 3 . 3 . 1 . . 1 . . 3 . - -',
      '6 . . 3 . . 3 . 1 . . . - - - 1',
      '4 . 4 . 4 . 1 . . 1 . . 4 . - -',
      '5 . . 5 . . 5 . 2 . . . - - - 1',
      '3 . 3 . 3 . 1 . . 1 . . 3 . - -',
      '6 . . 3 . . 6 . 8 . . . - - - 6',
      '6 . . 6 . . 8 . 6 . . 4 . . 1 .',
      '7 . 5 . 5 . 7 . 5 . . . - - - -',
    ];
    for (const [bar, last] of [[12, false], [24, true]] as const) {
      s.transpose = last ? 2 : 0;
      const center = last ? 65 : 63;
      s.hit('crash', bar);
      s.hit('impact', bar);
      s.hit('crash', bar + 4, 0, 0.7);
      s.beat('kick', bar, 7, 'x--x--x-x-x-----');
      s.beat('kick', bar + 7, 1, 'x--x--x-x-------');
      s.beat('snare', bar, 8, '----x-------x---');
      s.beat('clap', bar, 8, '----x-------x-.-', { vel: 0.8 });
      s.beat('hat', bar, 8, 'x-xxx-xxx-xxx-xo', { vel: 0.85 });
      s.beat('open', bar, 8, '--x-------x-----', { vel: 0.6 });
      s.bass('slapBass', bar, twice, '1--1--1-1-1--58-', { vel: 1.05 });
      s.chords('orchHit', bar, twice, 'x--x--x---------', { center, vel: 0.85, gate: 0.7 });
      s.chords('strings', bar, twice, 'x.......x.......', { center: center + 6, vel: 0.75, gate: 1 });
      s.mel('popLead', bar, hook, { oct: 1, vel: 0.7, cue: 1 });
      s.mel('vox', bar, hook, { oct: 0, vel: 0.95, vowels: ['ah', 'oh', 'eh', 'ah', 'ee'] });
      s.mel('vox', bar, harmony, { oct: 0, vel: 0.5, vowels: ['ah', 'oh', 'eh', 'ah', 'ee'] });
      if (last) s.arp('bell', bar, twice, [0, 4, 7, 4], { every: 2, oct: 1, vel: 0.45 });
      s.cue(bar, '----x-------x---'.repeat(7), 0.45, 58);
    }
    s.transpose = 0;

    // Bridge: the slow-motion bit, before the key change.
    s.hit('crash', 20, 0, 0.6);
    s.chords('pad', 20, [6, 4, 1, 5], 'x...............', { center: 62, vel: 1.1, gate: 1 });
    s.chords('piano', 20, [6, 4, 1, 5], 'x.....x...x.....', { center: 62, vel: 0.9 });
    s.bass('subBass', 20, [6, 4, 1, 5], '1.......1.......', { gate: 0.95 });
    s.beat('kick', 20, 3, 'x---------x-----', { vel: 0.95 });
    s.beat('rim', 20, 3, '----x-------x---');
    s.mel('vox', 20, [
      '8 . . . . . 6 . 5 . . . 3 . . .',
      '4 . . . . . 5 . 6 . . . - - - -',
      '5 . . . . . 3 . 5 . . . 8 . . .',
      '7 . . . . . . . 9 . . . - - - -',
    ], { oct: 0, vel: 0.95, cue: 1, vowels: ['oh', 'ah'] });
    s.roll(23, 1);
    s.hit('riser', 22, 0, 1, (8 * 60) / 100);

    s.transpose = 2;
    s.hit('crash', 32);
    s.hit('kick', 32);
    s.hit('impact', 32);
    s.chords('orchHit', 32, [1], 'x...............', { center: 65 });
    s.mel('bell', 32, ['8 . . . - - - - - - - - - - - -'], { oct: 1, cue: 1.5 });
    return s;
  },
};
