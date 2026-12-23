import { MAJOR, Score } from '../music/score.ts';
import type { ComposedSong } from './types.ts';

const PROG = [1, 6, 4, 5];

/** Short groove used by the interactive tutorial. Its beat map is written by hand. */
export const warmUp: ComposedSong = {
  id: 'warm-up',
  title: 'Warm-up',
  artist: 'GlideBeat Originals',
  style: 'Tutorial',
  bpm: 100,
  bars: 16,
  levels: { easy: 1, normal: 1, hard: 1 },
  previewBar: 0,
  colors: ['#58e6ff', '#ff7ccd'],
  pumpDepth: 0.35,
  tutorial: true,
  palettes: [
    { a: '#58e6ff', b: '#ff7ccd', light: '#8fc7ff', bg: '#0b1440' },
    { a: '#ff7ccd', b: '#ffc55c', light: '#ff9be0', bg: '#2a0d3f' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 2, energy: 0.3, palette: 0 },
    { kind: 'verse', bar: 2, bars: 10, energy: 0.5, palette: 0 },
    { kind: 'finale', bar: 12, bars: 4, energy: 0.8, palette: 1 },
  ],
  compose() {
    const s = new Score(60, MAJOR, 0.12);
    const degs = [...PROG, ...PROG, ...PROG, ...PROG];
    s.beat('kick', 0, 16, 'x-------x-x-----');
    s.beat('clap', 0, 16, '----x-------x---', { vel: 0.8 });
    s.beat('hat', 0, 16, 'x-o-x-o-x-o-x-o-', { vel: 0.8 });
    s.bass('popBass', 2, degs.slice(2), '1..1--1.--1.5---');
    s.chords('keys', 0, degs, '--x---x---x---x-', { center: 62, vel: 0.8, gate: 0.7 });
    s.arp('pluck', 4, degs.slice(4), [0, 4, 7, 4], { every: 2, vel: 0.55, oct: 1 });
    s.chords('superSaw', 12, degs.slice(12), 'x.....x.........', { center: 62, vel: 0.6 });
    s.hit('crash', 12);
    s.hit('crash', 16);
    s.hit('kick', 16);
    s.chords('superSaw', 16, [1], 'x.......--------', { center: 62, vel: 0.8 });
    return s;
  },
};
