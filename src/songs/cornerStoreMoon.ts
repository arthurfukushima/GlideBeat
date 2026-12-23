import type { RecordedSong } from './types.ts';

/** Recording in music/corner-store-moon/. Sections follow the lyrics in docs/flow-music.md. */
export const cornerStoreMoon: RecordedSong = {
  id: 'corner-store-moon',
  title: 'Corner Store Moon',
  artist: 'Made with Google Flow Music',
  style: 'Hip-hop / R&B',
  recorded: true,
  bpm: 92.001,
  bars: 44,
  levels: { easy: 1, normal: 4, hard: 6 },
  previewBar: 12,
  chartSeed: 2,
  colors: ['#ffe08a', '#5b6cff'],
  palettes: [
    { a: '#5b6cff', b: '#ffe08a', light: '#a6b0ff', bg: '#10163f' },
    { a: '#ff9e6b', b: '#5b6cff', light: '#ffc7a6', bg: '#33182f' },
    { a: '#ffe08a', b: '#a06bff', light: '#fff0c0', bg: '#2a1a4a' },
    { a: '#4fd6c4', b: '#ffe08a', light: '#a0efe4', bg: '#0c2f3a' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.35, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.65, palette: 0 },
    { kind: 'drop', bar: 12, bars: 8, energy: 0.85, palette: 2 },
    { kind: 'verse', bar: 20, bars: 8, energy: 0.7, palette: 1 },
    { kind: 'drop', bar: 28, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 36, bars: 4, energy: 0.8, palette: 3 },
    { kind: 'bridge', bar: 40, bars: 4, energy: 0.4, palette: 0 },
  ],
};
