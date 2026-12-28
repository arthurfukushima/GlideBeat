import type { RecordedSong } from './types.ts';

/** Recording in music/lanterns-on-the-harbor/. Sections follow the lyrics stored in full.wav. */
export const lanternsOnTheHarbor: RecordedSong = {
  id: 'lanterns-on-the-harbor',
  title: 'Lanterns on the Harbor',
  artist: 'Made with Google Flow Music',
  style: 'Sea shanty',
  recorded: true,
  bpm: 132.004,
  bars: 72,
  triplet: true,
  levels: { easy: 2, normal: 4, hard: 6 },
  previewBar: 20,
  chartSeed: 1,
  colors: ['#ffb84d', '#9a86e8'],
  palettes: [
    { a: '#9a86e8', b: '#ffb84d', light: '#cbbfff', bg: '#1d1a48' },
    { a: '#4dc3d9', b: '#ffb84d', light: '#a0e6f2', bg: '#0c2f42' },
    { a: '#ffb84d', b: '#9a86e8', light: '#ffdb9e', bg: '#3d2214' },
    { a: '#5fd9a8', b: '#ffb84d', light: '#a8f0d2', bg: '#0e3330' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.65, palette: 0 },
    { kind: 'verse', bar: 12, bars: 8, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 20, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'build', bar: 28, bars: 8, energy: 0.85, palette: 3 },
    { kind: 'verse', bar: 36, bars: 8, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 44, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'build', bar: 52, bars: 8, energy: 0.85, palette: 3 },
    { kind: 'bridge', bar: 60, bars: 2.5, energy: 0.5, palette: 0 },
    { kind: 'finale', bar: 62.5, bars: 9.5, energy: 1, palette: 2 },
  ],
};
