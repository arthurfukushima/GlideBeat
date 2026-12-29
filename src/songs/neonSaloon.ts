import type { RecordedSong } from './types.ts';

/** Recording in music/neon-saloon/. Sections follow the lyrics stored in full.wav. */
export const neonSaloon: RecordedSong = {
  id: 'neon-saloon',
  title: 'Neon Saloon',
  artist: 'Made with Google Flow Music',
  style: 'Country rock',
  recorded: true,
  bpm: 120.001,
  bars: 73,
  levels: { easy: 2, normal: 5, hard: 7 },
  previewBar: 18,
  colors: ['#ff6b35', '#2de2c9'],
  palettes: [
    { a: '#ff6b35', b: '#2de2c9', light: '#ffb08f', bg: '#3d1a10' },
    { a: '#2de2c9', b: '#ff6b35', light: '#9ff5ea', bg: '#0b3238' },
    { a: '#ff4d6d', b: '#ffc83d', light: '#ff9fb0', bg: '#451020' },
    { a: '#ffc83d', b: '#2de2c9', light: '#ffe39a', bg: '#3a2810' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.6, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.65, palette: 0 },
    { kind: 'build', bar: 12, bars: 6, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 18, bars: 10, energy: 0.95, palette: 2 },
    { kind: 'verse', bar: 28, bars: 8, energy: 0.75, palette: 3 },
    { kind: 'verse', bar: 36, bars: 9, energy: 0.8, palette: 1 },
    { kind: 'bridge', bar: 45, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'build', bar: 49, bars: 2, energy: 0.85, palette: 1 },
    { kind: 'drop', bar: 51, bars: 7, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 58, bars: 8, energy: 1, palette: 2 },
    { kind: 'finale', bar: 66, bars: 7, energy: 0.8, palette: 0 },
  ],
};
