import type { Score, Section } from '../music/score.ts';

export interface Palette {
  /** Main neon, secondary neon, spotlight, and deep background colour. */
  a: string;
  b: string;
  light: string;
  bg: string;
}

interface SongInfo {
  id: string;
  title: string;
  artist: string;
  style: string;
  bpm: number;
  bars: number;
  /** Shown on the song card, 1 to 10 per difficulty. */
  levels: { easy: number; normal: number; hard: number };
  previewBar: number;
  colors: [string, string];
  palettes: Palette[];
  sections: Section[];
  /** Any whole number; reshuffles shapes and note types when a map comes out dull. */
  chartSeed?: number;
  /** Beats split into three instead of four, as in a shuffle. */
  triplet?: boolean;
  tutorial?: boolean;
  /** Rendered as a seamless loop, with no beat maps. */
  loop?: boolean;
}

/** Written in code and played by the synth in src/music. */
export interface ComposedSong extends SongInfo {
  recorded?: false;
  pumpDepth: number;
  compose(): Score;
}

/** Made from audio files in music/<id>/, prepared by scripts/import-song.ts. */
export interface RecordedSong extends SongInfo {
  recorded: true;
}

export type SongDef = ComposedSong | RecordedSong;
