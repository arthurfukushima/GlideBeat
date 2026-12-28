import type { RecordedSong } from './types.ts';

/** Recording in music/heartbeat-in-the-machine/. Sections follow the lyrics stored in full.wav. */
export const heartbeatInTheMachine: RecordedSong = {
  id: 'heartbeat-in-the-machine',
  title: 'Heartbeat in the Machine',
  artist: 'Made with Google Flow Music',
  style: '80s synth-pop',
  recorded: true,
  bpm: 110,
  bars: 66,
  levels: { easy: 2, normal: 4, hard: 6 },
  previewBar: 38,
  colors: ['#5fd4ff', '#ff2e63'],
  palettes: [
    { a: '#5fd4ff', b: '#8f9dff', light: '#b4ebff', bg: '#0d2440' },
    { a: '#8f7bff', b: '#5fd4ff', light: '#c6bcff', bg: '#1c1650' },
    { a: '#ff2e63', b: '#5fd4ff', light: '#ff94ae', bg: '#47102a' },
    { a: '#a9bdd6', b: '#ff2e63', light: '#dbe6f4', bg: '#1a2230' },
  ],
  sections: [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.6, palette: 0 },
    { kind: 'verse', bar: 4, bars: 12, energy: 0.7, palette: 0 },
    { kind: 'bridge', bar: 16, bars: 4, energy: 0.45, palette: 3 },
    { kind: 'drop', bar: 20, bars: 8, energy: 0.9, palette: 2 },
    { kind: 'build', bar: 28, bars: 10, energy: 0.8, palette: 1 },
    { kind: 'drop', bar: 38, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 46, bars: 8, energy: 0.55, palette: 3 },
    { kind: 'build', bar: 54, bars: 4, energy: 0.7, palette: 1 },
    { kind: 'finale', bar: 58, bars: 8, energy: 1, palette: 2 },
  ],
};
