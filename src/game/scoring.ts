import type { Difficulty } from '../charts/types.ts';

export type Judge = 'perfect' | 'great' | 'good' | 'miss';

/** Timing windows in seconds, either side of the beat. */
export const WINDOW = { perfect: 0.055, great: 0.1, good: 0.15 } as const;

export const judgeTiming = (err: number): Judge => {
  const e = Math.abs(err);
  return e <= WINDOW.perfect ? 'perfect' : e <= WINDOW.great ? 'great' : e <= WINDOW.good ? 'good' : 'miss';
};

const VALUE: Record<Judge, number> = { perfect: 300, great: 200, good: 80, miss: 0 };
const ACC: Record<Judge, number> = { perfect: 1, great: 0.75, good: 0.35, miss: 0 };
/** Accuracy it takes to beat a boss: a C is enough. */
export const BEATS_BOSS = 0.6;
/** Share of the HP bar won back by a hit, and lost to a mistake. In a fight, a Good wins back nothing. */
const HEAL: Record<Judge, number> = { perfect: 0.03, great: 0.018, good: 0.004, miss: 0 };
const HURT: Record<Difficulty, number> = { easy: 0.05, normal: 0.11, hard: 0.12 };
const FEVER_GAIN: Record<Judge, number> = { perfect: 1 / 34, great: 1 / 60, good: 0, miss: -0.2 };
export const FEVER_SECONDS = 10;

/** A combo worth a banner, and a special blow in a street fight: every 25, then every 50. */
export const milestone = (combo: number) => combo > 0 && combo % (combo >= 100 ? 50 : 25) === 0;

export class ScoreBoard {
  score = 0;
  combo = 0;
  maxCombo = 0;
  counts: Record<Judge, number> = { perfect: 0, great: 0, good: 0, miss: 0 };
  /** Energy in a dance, health in a fight. 0 to 1. */
  hp: number;
  /** Enemies beaten: one per note, except the ones that got through. */
  kos = 0;
  /** Coins they dropped. */
  coins = 0;
  /** 0 to 1. Fills with accurate hits, then drains while Fever is active. */
  fever = 0;
  feverUntil = -1;
  private readonly difficulty: Difficulty;
  private readonly fight: boolean;

  constructor(difficulty: Difficulty, fight = false) {
    this.difficulty = difficulty;
    this.fight = fight;
    this.hp = fight ? 1 : 0.8;
  }

  get judged() {
    return this.counts.perfect + this.counts.great + this.counts.good + this.counts.miss;
  }

  get accuracy() {
    if (!this.judged) return 1;
    return (Object.keys(ACC) as Judge[]).reduce((s, j) => s + this.counts[j] * ACC[j], 0) / this.judged;
  }

  /** Adds one judgement. `quiet` misses break the combo but cost no extra HP. */
  add(j: Judge, t: number, quiet = false) {
    this.counts[j]++;
    if (j === 'miss') {
      this.combo = 0;
      if (!quiet) this.hp = Math.max(this.difficulty === 'easy' ? 0.08 : 0, this.hp - HURT[this.difficulty]);
    } else {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (!this.fight || j !== 'good') this.hp = Math.min(1, this.hp + HEAL[j]);
    }
    const active = t < this.feverUntil;
    const gain = Math.round(VALUE[j] * (1 + Math.min(1, this.combo / 60)) * (active ? 2 : 1));
    this.score += gain;
    if (!active && !quiet) this.fever = Math.min(1, Math.max(0, this.fever + FEVER_GAIN[j]));
    return gain;
  }

  bonus(points: number, t: number) {
    this.score += t < this.feverUntil ? points * 2 : points;
  }

  /** Returns 'start' or 'end' when Fever changes state. */
  tickFever(t: number): 'start' | 'end' | null {
    if (this.feverUntil > 0) {
      this.fever = Math.max(0, (this.feverUntil - t) / FEVER_SECONDS);
      if (t >= this.feverUntil) {
        this.feverUntil = -1;
        this.fever = 0;
        return 'end';
      }
    } else if (this.fever >= 1) {
      this.feverUntil = t + FEVER_SECONDS;
      return 'start';
    }
    return null;
  }

  /** Accuracy times the notes judged so far. */
  get points() {
    return this.accuracy * this.judged;
  }

  get fullCombo() {
    return this.counts.miss === 0;
  }

  get rank() {
    const a = this.accuracy;
    if (a >= 0.985 && this.fullCombo) return 'SS';
    return a >= 0.94 ? 'S' : a >= 0.86 ? 'A' : a >= 0.75 ? 'B' : a >= 0.6 ? 'C' : 'D';
  }

  get stars() {
    return { SS: 3, S: 3, A: 2, B: 2, C: 1, D: 0 }[this.rank]!;
  }
}

/**
 * Health of a boss, from 1 to 0. It runs out on the very last note for anyone who plays well enough,
 * and not at all below that. `total` is the number of judgements in the song.
 */
export function bossHp(board: ScoreBoard, total: number) {
  if (!total) return 1;
  const left = Math.max(1 - board.points / (BEATS_BOSS * total), 1 - board.judged / total);
  return left < 1e-9 ? 0 : left;
}
