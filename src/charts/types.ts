import type { Section } from '../music/score.ts';

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
export type NoteType = 'tap' | 'slider' | 'flick';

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
  /** Dance move the character performs when this note is hit. */
  move: string;
  accent?: boolean;
}

export interface Chart {
  song: string;
  difficulty: Difficulty;
  bpm: number;
  /** Seconds a note is visible before its hit time. */
  approach: number;
  notes: ChartNote[];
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
