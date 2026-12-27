import type { RecordedSong } from './types.ts';

/** Recording in music/copy-my-move/. Sections follow the lyrics stored in full.wav. */
export const copyMyMove: RecordedSong = {
  id: 'copy-my-move',
  title: 'Copy My Move',
  artist: 'Made with Google Flow Music',
  style: 'Dance-pop / hip-hop',
  recorded: true,
  bpm: 128,
  bars: 68,
  levels: { easy: 2, normal: 6, hard: 8 },
  previewBar: 20,
  colors: ['#e3f04d', '#ff4d8d'],
  palettes: [
    { a: '#4dd8ff', b: '#e3f04d', light: '#a6ecff', bg: '#0d2744' },
    { a: '#ff4d8d', b: '#4dd8ff', light: '#ff9fc2', bg: '#3f0f2c' },
    { a: '#e3f04d', b: '#ff4d8d', light: '#f2f8a6', bg: '#2c3010' },
    { a: '#a86bff', b: '#e3f04d', light: '#d0b0ff', bg: '#26124a' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.4, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.7, palette: 0 },
    { kind: 'build', bar: 12, bars: 8, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 20, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'verse', bar: 28, bars: 8, energy: 0.8, palette: 3 },
    { kind: 'bridge', bar: 36, bars: 4, energy: 0.4, palette: 1 },
    { kind: 'build', bar: 40, bars: 4, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 44, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'build', bar: 52, bars: 8, energy: 0.75, palette: 3 },
    { kind: 'finale', bar: 60, bars: 8, energy: 1, palette: 2 },
  ],
};
