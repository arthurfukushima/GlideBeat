// Where a boss battle takes place, and when it moves on. The song decides: quiet parts are fought on the
// street, every drop throws both of them up above the clouds, and the finale breaks the sky open.
// Has no graphics: src/stage/heavens.ts draws what this says.

import type { SectionKind } from '../music/score.ts';

export type Arena = 'street' | 'sky' | 'void';
/** The part of the song that starts in a certain bar. */
export interface Part { kind: SectionKind; bar: number; bars: number }
/** A change of place that is due at a certain time. A blow close to it sets it off. */
export interface Leg { t: number; to: Arena }

/** Metres above the street. The roofs end below the clouds. */
export const HEIGHT: Record<Arena, number> = { street: 0, sky: 34, void: 34 };
/** Metres above the street at which the clouds hide everything, going up or down. */
const CLOUDS = 19;
/** Shortest and longest way up or down, in seconds. It takes a whole number of beats. */
const TRIP = [0.95, 1.6] as const;
/** Seconds the sky takes to fall apart. */
export const SHATTER = 0.7;
/** Seconds after it was due that a change of place happens by itself, without a blow. */
const PATIENCE = 0.9;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

/** The whole journey of a song. `bar` is the length of one in seconds. */
export function planSaga(parts: readonly Part[], bar: number): Leg[] {
  const legs: Leg[] = [];
  let at = 'street' as Arena;
  const go = (t: number, to: Arena) => {
    if (to !== at) legs.push({ t, to });
    at = to;
  };
  for (const p of parts) {
    const t = p.bar * bar;
    if (p.kind === 'finale') {
      // Up first if need be, and a little later the sky gives way.
      if (at === 'street') {
        go(t, 'sky');
        go(t + bar * Math.max(1, Math.round(2.6 / bar)), 'void');
      } else go(t, 'void');
    } else if (p.kind === 'drop') go(t, at === 'void' ? 'void' : 'sky');
    // Nobody comes back from the void.
    else if (at !== 'void') go(t, 'street');
  }
  return legs;
}

/** Follows the journey while the song plays. */
export class Voyage {
  readonly legs: readonly Leg[];
  /** Where they fight. In the air nobody stands on anything. */
  arena: Arena = 'street';
  /** Metres above the street, and how fast that changes. */
  height = 0;
  speed = 0;
  /** What there is to see around them: the street, or the sky. */
  shown: 'street' | 'sky' = 'street';
  /** How thick the clouds are that they are flying through, and how much of the sky has fallen: 0 to 1. */
  mist = 0;
  rift = 0;
  /** The next change of place. */
  next = 0;
  private readonly spb: number;
  private trip: { from: number; to: number; t0: number; t1: number } | null = null;
  private broke = Infinity;

  constructor(legs: readonly Leg[], spb: number) {
    this.legs = legs;
    this.spb = spb;
  }

  /** Off the ground: rising, falling or flying. */
  get flying() {
    return this.arena !== 'street' || !!this.trip;
  }
  get rising() {
    return !!this.trip && this.trip.to > this.trip.from;
  }
  get falling() {
    return !!this.trip && this.trip.to < this.trip.from;
  }
  /** When they touch down again, or arrive above the clouds. */
  get arrival() {
    return this.trip?.t1 ?? -Infinity;
  }

  /** The leg that is due around a time, if it hasn't begun. */
  due(t: number) {
    const leg = this.legs[this.next];
    return leg && t > leg.t - 0.14 && !this.trip ? leg : null;
  }
  /** Nobody set it off in time. */
  overdue(t: number) {
    const leg = this.legs[this.next];
    return !!leg && !this.trip && t > leg.t + PATIENCE;
  }

  /** The song starts partway through. */
  skipTo(t: number) {
    for (let leg = this.legs[this.next]; leg && leg.t < t; leg = this.legs[this.next]) {
      this.arena = leg.to;
      this.next++;
    }
    this.height = HEIGHT[this.arena];
    this.shown = this.arena === 'street' ? 'street' : 'sky';
    this.rift = this.arena === 'void' ? 1 : 0;
  }

  /** Sets off on the next leg. */
  begin(t: number): Arena {
    const leg = this.legs[this.next++];
    if (leg.to === 'void') this.broke = t;
    else {
      const beats = Math.max(1, Math.ceil(TRIP[0] / this.spb));
      const seconds = Math.min(TRIP[1], beats * this.spb);
      // Off with a jolt, so the end falls on the beat even if the blow was a little late.
      const t1 = Math.max(t + TRIP[0] * 0.9, Math.round((t + seconds) / this.spb) * this.spb);
      this.trip = { from: this.height, to: HEIGHT[leg.to], t0: t, t1 };
    }
    this.arena = leg.to;
    return leg.to;
  }

  /** Returns true at the moment they arrive somewhere. */
  update(t: number, dt: number) {
    const before = this.height;
    let there = false;
    const { trip } = this;
    if (trip) {
      const u = clamp01((t - trip.t0) / (trip.t1 - trip.t0));
      // Thrown up, slowing down at the top. Down again faster and faster.
      const e = trip.to > trip.from ? 1 - (1 - u) ** 2.1 : u ** 2.1;
      this.height = trip.from + (trip.to - trip.from) * e;
      this.shown = this.height > CLOUDS ? 'sky' : 'street';
      this.mist = smooth(clamp01(1 - Math.abs(this.height - CLOUDS) / 11));
      if (u >= 1) {
        this.trip = null;
        there = true;
      }
    } else this.mist = 0;
    this.speed = dt > 0 ? (this.height - before) / dt : 0;
    this.rift = Math.max(this.rift, clamp01((t - this.broke) / SHATTER));
    return there;
  }
}
