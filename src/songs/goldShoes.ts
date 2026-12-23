import type { RecordedSong } from './types.ts';

/** Recording in music/gold-shoes/. Sections follow the lyrics in docs/flow-music.md. */
export const goldShoes: RecordedSong = {
  id: 'gold-shoes',
  title: 'Gold Shoes',
  artist: 'Made with Google Flow Music',
  style: 'Funk / disco',
  recorded: true,
  bpm: 113.981,
  bars: 48,
  levels: { easy: 2, normal: 5, hard: 7 },
  previewBar: 16,
  chartSeed: 1,
  colors: ['#ffc94d', '#ff5f8f'],
  palettes: [
    { a: '#ffc94d', b: '#ff7a4d', light: '#ffdc8f', bg: '#3a1a10' },
    { a: '#ff5f8f', b: '#ffc94d', light: '#ff9fbb', bg: '#3f1028' },
    { a: '#ffd76b', b: '#ff4d6d', light: '#ffe7a6', bg: '#4a1420' },
    { a: '#5fd9d0', b: '#ffc94d', light: '#a6efe9', bg: '#0f3038' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.45, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.6, palette: 0 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.7, palette: 1 },
    { kind: 'drop', bar: 16, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'verse', bar: 24, bars: 8, energy: 0.6, palette: 3 },
    { kind: 'build', bar: 32, bars: 4, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 36, bars: 8, energy: 1, palette: 2 },
    { kind: 'finale', bar: 44, bars: 4, energy: 0.9, palette: 2 },
  ],
};
