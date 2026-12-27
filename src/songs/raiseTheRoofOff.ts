import type { RecordedSong } from './types.ts';

/** Recording in music/raise-the-roof-off/. Sections follow the lyrics stored in full.wav. */
export const raiseTheRoofOff: RecordedSong = {
  id: 'raise-the-roof-off',
  title: 'Raise the Roof Off',
  artist: 'Made with Google Flow Music',
  style: 'Gospel / soul',
  recorded: true,
  bpm: 124.003,
  bars: 60,
  levels: { easy: 2, normal: 5, hard: 8 },
  previewBar: 20,
  colors: ['#ffb63d', '#8a5cff'],
  palettes: [
    { a: '#8a5cff', b: '#ffb63d', light: '#c0a6ff', bg: '#1e1244' },
    { a: '#ff7a3d', b: '#ffd76b', light: '#ffb48f', bg: '#3f1a10' },
    { a: '#ffb63d', b: '#8a5cff', light: '#ffdc9a', bg: '#43200c' },
    { a: '#ff5fa8', b: '#ffb63d', light: '#ffa6cd', bg: '#3d1030' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.4, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.7, palette: 0 },
    { kind: 'build', bar: 12, bars: 8, energy: 0.7, palette: 1 },
    { kind: 'drop', bar: 20, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'verse', bar: 28, bars: 8, energy: 0.75, palette: 3 },
    { kind: 'build', bar: 36, bars: 8, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 44, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 52, bars: 8, energy: 1, palette: 2 },
  ],
};
