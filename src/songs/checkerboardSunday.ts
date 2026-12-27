import type { RecordedSong } from './types.ts';

/** Recording in music/checkerboard-sunday/. Sections follow the lyrics stored in full.wav. */
export const checkerboardSunday: RecordedSong = {
  id: 'checkerboard-sunday',
  title: 'Checkerboard Sunday',
  artist: 'Made with Google Flow Music',
  style: 'Ska-punk',
  recorded: true,
  bpm: 148,
  bars: 73,
  levels: { easy: 2, normal: 6, hard: 8 },
  previewBar: 16,
  chartSeed: 1,
  colors: ['#6fe3d6', '#ffffff'],
  palettes: [
    { a: '#6fe3d6', b: '#ffe14d', light: '#b4f5ec', bg: '#0d3440' },
    { a: '#ffe14d', b: '#ff5f6d', light: '#fff0a0', bg: '#3d2a10' },
    { a: '#ff5f6d', b: '#6fe3d6', light: '#ffa3ab', bg: '#45101f' },
    { a: '#f4f6ff', b: '#6fe3d6', light: '#ffffff', bg: '#1c2030' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.5, palette: 0 },
    { kind: 'verse', bar: 4, bars: 12, energy: 0.6, palette: 0 },
    { kind: 'drop', bar: 16, bars: 12, energy: 0.85, palette: 2 },
    { kind: 'verse', bar: 28, bars: 12, energy: 0.65, palette: 1 },
    { kind: 'drop', bar: 40, bars: 12, energy: 0.95, palette: 2 },
    { kind: 'build', bar: 52, bars: 10, energy: 0.75, palette: 3 },
    { kind: 'finale', bar: 62, bars: 11, energy: 1, palette: 2 },
  ],
};
