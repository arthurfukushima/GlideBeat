// How far the fight has moved down the street at every moment of the song. A function of song time
// alone, so pausing, rewinding and tests need nothing special.

import type { Section } from '../music/score.ts';

/** Metres per second in the calmest and the wildest parts of a song. */
const SLOW = 1.2;
const FAST = 2.4;
/** Seconds to change speed around a new section, and to come to a halt after the last note. */
const EASE = 1.6;
const STOP = 1.2;
/** Seconds between two entries of the table. */
const STEP = 1 / 30;

const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

export class Road {
  /** Metres along the road where each new section begins. */
  readonly crossings: number[];
  private readonly turns: { t: number; v: number }[];
  private readonly end: number;
  private readonly table: Float32Array;

  /** `end` is when the last note ends. `gait` slows everything down, for players who want less movement. */
  constructor(sections: readonly Section[], spb: number, end: number, gait = 1) {
    this.end = end;
    this.turns = sections.map((s) => {
      const wild = s.kind === 'drop' || s.kind === 'finale' ? 1 : smooth((s.energy - 0.25) / 0.7);
      return { t: s.bar * 4 * spb, v: (SLOW + (FAST - SLOW) * wild) * gait };
    });
    if (!this.turns.length) this.turns.push({ t: 0, v: SLOW * gait });
    this.table = new Float32Array(Math.ceil((end + STOP) / STEP) + 2);
    for (let i = 1; i < this.table.length; i++) this.table[i] = this.table[i - 1] + this.speed((i - 0.5) * STEP) * STEP;
    this.crossings = this.turns.slice(1).map((s) => this.at(s.t));
  }

  /** Metres per second at a song time. */
  speed(t: number) {
    let v = this.turns[0].v;
    for (let i = 1; i < this.turns.length; i++) v += (this.turns[i].v - this.turns[i - 1].v) * smooth((t - this.turns[i].t) / EASE + 0.5);
    return v * (1 - smooth((t - this.end) / STOP));
  }

  /** Metres covered at a song time. Negative before the song starts: she is already on her way. */
  at(t: number) {
    if (t <= 0) return t * this.speed(0);
    const i = Math.min(this.table.length - 2, Math.floor(t / STEP));
    return this.table[i] + (this.table[i + 1] - this.table[i]) * Math.min(1, t / STEP - i);
  }
}
