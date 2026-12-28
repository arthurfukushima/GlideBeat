import type { RecordedSong } from './types.ts';

/** Recording in music/dance-tyrant-dance/. Sections follow the lyrics stored in full.wav. */
export const danceTyrantDance: RecordedSong = {
  id: 'dance-tyrant-dance',
  title: 'Dance, Tyrant, Dance',
  artist: 'Made with Google Flow Music',
  style: 'Balkan folk metal',
  recorded: true,
  bpm: 156,
  bars: 96,
  levels: { easy: 3, normal: 6, hard: 9 },
  previewBar: 16,
  chartSeed: 8,
  colors: ['#ff3b3b', '#f0c987'],
  palettes: [
    { a: '#f0c987', b: '#ff3b3b', light: '#fae3bd', bg: '#33200f' },
    { a: '#ff8a3d', b: '#c77bff', light: '#ffc49a', bg: '#3f1c0c' },
    { a: '#ff3b3b', b: '#f0c987', light: '#ff9a94', bg: '#4a0c14' },
    { a: '#c77bff', b: '#f0c987', light: '#e2bcff', bg: '#2b1245' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'verse', bar: 4, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'build', bar: 8, bars: 8, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 16, bars: 16, energy: 0.95, palette: 2 },
    { kind: 'verse', bar: 32, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'build', bar: 36, bars: 8, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 44, bars: 16, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 60, bars: 8, energy: 0.5, palette: 3 },
    { kind: 'build', bar: 68, bars: 8, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 76, bars: 8, energy: 1, palette: 2 },
    { kind: 'finale', bar: 84, bars: 12, energy: 1, palette: 2 },
  ],
};
