import type { RecordedSong } from './types.ts';

/** Recording in music/hold-the-bridge/. Sections follow the lyrics stored in full.wav. The singer adds half a bar before the second verse, so everything before that starts in the middle of a bar. */
export const holdTheBridge: RecordedSong = {
  id: 'hold-the-bridge',
  title: 'Hold the Bridge',
  artist: 'Made with Google Flow Music',
  style: 'Irish folk punk',
  recorded: true,
  bpm: 130,
  bars: 78,
  levels: { easy: 2, normal: 5, hard: 7 },
  previewBar: 20.5,
  chartSeed: 4,
  colors: ['#4d8dff', '#ff8f3d'],
  palettes: [
    { a: '#4d8dff', b: '#ff8f3d', light: '#a6c6ff', bg: '#0f2050' },
    { a: '#45cfc0', b: '#ff8f3d', light: '#a2ece4', bg: '#0c3036' },
    { a: '#ff8f3d', b: '#4d8dff', light: '#ffc79c', bg: '#42200e' },
    { a: '#ffd45c', b: '#4d8dff', light: '#ffe9a8', bg: '#33280f' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4.5, energy: 0.5, palette: 0 },
    { kind: 'verse', bar: 4.5, bars: 8, energy: 0.65, palette: 0 },
    { kind: 'build', bar: 12.5, bars: 8, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 20.5, bars: 8.5, energy: 0.95, palette: 2 },
    { kind: 'verse', bar: 29, bars: 8, energy: 0.75, palette: 0 },
    { kind: 'build', bar: 37, bars: 4, energy: 0.85, palette: 1 },
    { kind: 'bridge', bar: 41, bars: 4, energy: 0.55, palette: 3 },
    { kind: 'build', bar: 45, bars: 4, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 49, bars: 8, energy: 0.9, palette: 3 },
    { kind: 'drop', bar: 57, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 65, bars: 13, energy: 1, palette: 2 },
  ],
};
