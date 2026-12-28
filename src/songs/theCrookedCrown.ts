import type { RecordedSong } from './types.ts';

/** Recording in music/the-crooked-crown/. Sections follow the lyrics stored in full.wav. After the calm part the band comes back one beat early, so the last chorus starts before the bar line. */
export const theCrookedCrown: RecordedSong = {
  id: 'the-crooked-crown',
  title: 'The Crooked Crown',
  artist: 'Made with Google Flow Music',
  style: 'Tavern brawl folk',
  recorded: true,
  bpm: 142,
  bars: 88,
  levels: { easy: 2, normal: 6, hard: 8 },
  previewBar: 17,
  colors: ['#b678ff', '#ffd24a'],
  palettes: [
    { a: '#b678ff', b: '#ffd24a', light: '#dcbcff', bg: '#28124a' },
    { a: '#ff6f91', b: '#b678ff', light: '#ffb3c5', bg: '#421228' },
    { a: '#ffd24a', b: '#b678ff', light: '#ffe89f', bg: '#3d2a0e' },
    { a: '#8fd94d', b: '#ffd24a', light: '#c8f0a0', bg: '#1d3312' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.4, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.7, palette: 0 },
    { kind: 'build', bar: 12, bars: 5, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 17, bars: 14, energy: 0.95, palette: 2 },
    { kind: 'verse', bar: 31, bars: 5, energy: 0.7, palette: 0 },
    { kind: 'build', bar: 36, bars: 4, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 40, bars: 13, energy: 0.95, palette: 2 },
    { kind: 'drop', bar: 53, bars: 9, energy: 0.9, palette: 3 },
    { kind: 'bridge', bar: 62, bars: 6.5, energy: 0.4, palette: 0 },
    { kind: 'build', bar: 68.5, bars: 3.25, energy: 0.75, palette: 1 },
    { kind: 'drop', bar: 71.75, bars: 5, energy: 0.95, palette: 2 },
    { kind: 'finale', bar: 76.75, bars: 11.25, energy: 1, palette: 2 },
  ],
};
