import type { RecordedSong } from './types.ts';

/** Recording in music/lightning-feet/. Sections follow the lyrics stored in full.wav. */
export const lightningFeet: RecordedSong = {
  id: 'lightning-feet',
  title: 'Lightning Feet',
  artist: 'Made with Google Flow Music',
  style: 'Irish dance',
  recorded: true,
  bpm: 118,
  bars: 71,
  levels: { easy: 2, normal: 5, hard: 8 },
  previewBar: 24,
  colors: ['#3fe08a', '#f4f75a'],
  palettes: [
    { a: '#3fe08a', b: '#f4f75a', light: '#a2f3c8', bg: '#0c3324' },
    { a: '#4dd6e8', b: '#3fe08a', light: '#a6eff7', bg: '#0b2f3d' },
    { a: '#f4f75a', b: '#3fe08a', light: '#fbfcb4', bg: '#2f3410' },
    { a: '#7f9bff', b: '#f4f75a', light: '#c0ceff', bg: '#141f4a' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.6, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.7, palette: 0 },
    { kind: 'build', bar: 12, bars: 4, energy: 0.9, palette: 1 },
    { kind: 'verse', bar: 16, bars: 8, energy: 0.8, palette: 0 },
    { kind: 'drop', bar: 24, bars: 8, energy: 1, palette: 2 },
    { kind: 'bridge', bar: 32, bars: 8, energy: 0.4, palette: 3 },
    { kind: 'verse', bar: 40, bars: 8, energy: 0.6, palette: 1 },
    { kind: 'build', bar: 48, bars: 3, energy: 0.7, palette: 0 },
    { kind: 'drop', bar: 51, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 59, bars: 12, energy: 1, palette: 2 },
  ],
};
