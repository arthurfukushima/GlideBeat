import type { Section } from '../music/score.ts';

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
export type NoteType = 'tap' | 'slider' | 'flick';
/** How many thumbs play: one anywhere, or two that each keep to their own half. */
export type Hands = 1 | 2;

/** Positions are in playfield units: 0 to 1 on both axes, y pointing down. */
export interface ChartNote {
  type: NoteType;
  /** Hit time in seconds. */
  t: number;
  /** Slider end time; same as `t` for the other types. */
  end: number;
  x: number;
  y: number;
  /** Slider path including both ends. */
  path?: [number, number][];
  /** Flick direction in radians (0 = right, PI/2 = down). */
  dir?: number;
  /** Number drawn on the note. */
  num: number;
  color: 0 | 1;
  /** Dance move the character performs when this note is hit. A fight ignores it: src/fight/strikes.ts picks a blow instead. */
  move: string;
  accent?: boolean;
  /** Two-handed maps only: the half it belongs to, 0 = left and 1 = right (before mirroring). */
  hand?: 0 | 1;
}

export interface Chart {
  song: string;
  difficulty: Difficulty;
  bpm: number;
  /** Seconds a note is visible before its hit time. */
  approach: number;
  notes: ChartNote[];
  /** Set on two-handed maps. */
  hands?: 2;
}

/** Two-handed maps of a song, kept apart from the one-thumb maps in chart.json. */
export interface DuoFile {
  id: string;
  charts: Partial<Record<Difficulty, Chart>>;
}

export interface SongFile {
  id: string;
  bpm: number;
  /** Audio length in seconds. */
  length: number;
  sections: Section[];
  charts: Partial<Record<Difficulty, Chart>>;
}

export interface Rules {
  approach: number;
  /** Minimum seconds between one note ending and the next starting. */
  minGap: number;
  /** Maximum thumb travel speed between notes, field units per second. */
  maxSpeed: number;
  /** Maximum speed of a slider ball. */
  maxSlide: number;
  minSlide: number;
  /** At most `burstMax` gaps in a row may be shorter than `burstGap` seconds. */
  burstGap: number;
  burstMax: number;
}

export const RULES: Record<Difficulty, Rules> = {
  easy: { approach: 1.35, minGap: 0.44, maxSpeed: 0.95, maxSlide: 0.6, minSlide: 0.5, burstGap: 0.55, burstMax: 2 },
  normal: { approach: 1.05, minGap: 0.3, maxSpeed: 1.6, maxSlide: 0.9, minSlide: 0.32, burstGap: 0.34, burstMax: 3 },
  hard: { approach: 0.82, minGap: 0.17, maxSpeed: 2.4, maxSlide: 1.3, minSlide: 0.2, burstGap: 0.245, burstMax: 3 },
};

/** Two hands: width of each hand's half, measured from its outer edge. The rest is a gap in the middle. */
export const PAD = 0.385;

/** The limits apply to each hand on its own. */
export interface DuoRules extends Rules {
  /** Minimum seconds between notes of different hands, unless they are a pair. */
  streamGap: number;
  /** What the other hand may do during a ribbon. */
  during: 'nothing' | 'taps' | 'anything';
}

export const DUO_RULES: Record<Difficulty, DuoRules> = {
  easy: { approach: 1.5, minGap: 0.6, maxSpeed: 0.8, maxSlide: 0.5, minSlide: 0.5, burstGap: 0.7, burstMax: 3, streamGap: 0.44, during: 'nothing' },
  normal: { approach: 1.2, minGap: 0.34, maxSpeed: 1.3, maxSlide: 0.75, minSlide: 0.34, burstGap: 0.42, burstMax: 4, streamGap: 0.2, during: 'taps' },
  hard: { approach: 0.95, minGap: 0.2, maxSpeed: 1.9, maxSlide: 1.1, minSlide: 0.24, burstGap: 0.26, burstMax: 3, streamGap: 0.1, during: 'anything' },
};
