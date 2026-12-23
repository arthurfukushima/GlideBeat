import type { RecordedSong } from './types.ts';

/** Recording in music/last-bell/. Sections follow the lyrics in docs/flow-music.md. */
export const lastBell: RecordedSong = {
  id: 'last-bell',
  title: 'Last Bell',
  artist: 'Made with Google Flow Music',
  style: 'Pop-punk',
  recorded: true,
  bpm: 160,
  bars: 78,
  levels: { easy: 3, normal: 6, hard: 9 },
  previewBar: 16,
  chartSeed: 3,
  colors: ['#ff5a4d', '#ffd23f'],
  palettes: [
    { a: '#4db8ff', b: '#ffd23f', light: '#9ad8ff', bg: '#0f2348' },
    { a: '#ff9a3d', b: '#ff5a4d', light: '#ffc08a', bg: '#401a10' },
    { a: '#ff5a4d', b: '#ffd23f', light: '#ff9f8f', bg: '#4a1018' },
    { a: '#b4f04d', b: '#4db8ff', light: '#d6ff9a', bg: '#16331a' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.4, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.6, palette: 0 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.7, palette: 1 },
    { kind: 'drop', bar: 16, bars: 16, energy: 0.9, palette: 2 },
    { kind: 'verse', bar: 32, bars: 8, energy: 0.65, palette: 3 },
    { kind: 'build', bar: 40, bars: 4, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 44, bars: 16, energy: 0.95, palette: 2 },
    { kind: 'drop', bar: 60, bars: 8, energy: 0.85, palette: 3 },
    { kind: 'finale', bar: 68, bars: 10, energy: 1, palette: 2 },
  ],
};
