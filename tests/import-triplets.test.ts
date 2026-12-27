// The importer has to notice when beats split into three, and put the notes on those thirds.

import { expect, it } from 'vitest';
import { findCues, findGrid } from '../scripts/analyse.ts';
import { rng, SR } from '../src/music/dsp.ts';

const BPM = 132;
const START = 1.234;
const BARS = 16;

/** Short noise bursts on the given parts of every beat. */
function clicks(parts: number[]) {
  const x = new Float32Array(Math.ceil((START + (BARS * 240) / BPM + 1) * SR));
  const rand = rng(1);
  for (let b = 0; b < BARS * 4; b++) for (const p of parts) {
    const at = Math.round((START + ((b + p) * 60) / BPM) * SR);
    for (let i = 0; i < 2000; i++) x[at + i] += (rand() * 2 - 1) * Math.exp(-i / 400) * (p ? 0.5 : 0.8);
  }
  return x;
}

it('puts a shuffle on triplets', () => {
  const x = clicks([0, 2 / 3]);
  const g = findGrid(x, x, 130);
  expect(g.triplet).toBe(true);
  expect(g.bpm).toBeCloseTo(BPM, 1);
  expect(g.fit).toBeGreaterThan(0.9);
  const beats = findCues({ mix: x, drums: x }, { ...g, start: START, bars: BARS }).map((c) => c.beat % 1);
  expect(beats.filter((b) => Math.abs(b - 2 / 3) < 0.001).length).toBeGreaterThan(40);
  expect(beats.every((b) => Math.abs(b * 3 - Math.round(b * 3)) < 0.001)).toBe(true);
});

it('keeps straight 16ths straight', () => {
  const x = clicks([0, 0.25, 0.5, 0.75]);
  expect(findGrid(x, x, 130).triplet).toBe(false);
});
