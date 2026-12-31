// What a phone is told to do for a hit or a miss, and when it is left alone.

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SongFile } from '../src/charts/types.ts';
import { type Buzz, buzz, canBuzz, feelOf, stopBuzz } from '../src/core/haptics.ts';
import { save } from '../src/core/store.ts';
import { SONGS, TUTORIAL } from '../src/songs/index.ts';

const vibrate = vi.fn((_: VibratePattern) => true);
const KINDS: Buzz[] = ['tap', 'perfect', 'heavy', 'miss'];
/** A device with or without a motor, and with a finger or a mouse. */
const device = (navigator: object | undefined, finger = true) => {
  vi.stubGlobal('navigator', navigator);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: finger && query === '(pointer: coarse)' }));
};
const length = (kind: Buzz) => {
  vibrate.mockClear();
  buzz(kind);
  return [vibrate.mock.calls[0][0]].flat();
};
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

beforeEach(() => {
  vibrate.mockClear();
  save.settings.vibration = true;
  device({ vibrate });
});
afterEach(() => vi.unstubAllGlobals());

it('tells taps, heavy hits and misses apart', () => {
  expect([feelOf('tap', 'perfect'), feelOf('head', 'perfect'), feelOf('tap', 'great'), feelOf('head', 'good')]).toEqual(['perfect', 'perfect', 'tap', 'tap']);
  for (const judge of ['perfect', 'great', 'good'] as const) expect([feelOf('flick', judge), feelOf('tail', judge)]).toEqual(['heavy', 'heavy']);
  for (const part of ['tap', 'head', 'tail', 'flick'] as const) expect(feelOf(part, 'miss')).toBe('miss');
});

it('gets stronger from a tap to a heavy hit, and a miss has two pulses', () => {
  const [tap, perfect, heavy, miss] = KINDS.map(length);
  expect([tap.length, perfect.length, heavy.length, miss.length]).toEqual([1, 1, 1, 3]);
  expect(tap[0] < perfect[0] && perfect[0] < heavy[0]).toBe(true);
  // Less than this is nothing on many phones.
  expect(Math.min(tap[0], miss[0], miss[2])).toBeGreaterThan(10);
});

it('is over before the next note in every map', () => {
  const longest = Math.max(...KINDS.map((kind) => sum(length(kind)))) / 1000;
  for (const { id } of [...SONGS, TUTORIAL]) {
    const { charts } = JSON.parse(readFileSync(`public/songs/${id}/chart.json`, 'utf8')) as SongFile;
    for (const chart of Object.values(charts)) {
      const times = chart.notes.flatMap((n) => (n.end > n.t ? [n.t, n.end] : [n.t]));
      times.slice(1).forEach((t, i) => expect(t - times[i], `${id} at ${t}`).toBeGreaterThan(longest));
    }
  }
});

it('stops what is running', () => {
  stopBuzz();
  expect(vibrate.mock.calls).toEqual([[0]]);
});

it.each<[string, () => void]>([
  ['switched off', () => { save.settings.vibration = false; }],
  ['a mouse', () => device({ vibrate }, false)],
  ['an iPhone', () => device({})],
  ['no navigator', () => device(undefined)],
  ['no browser at all', () => vi.unstubAllGlobals()],
])('does nothing with %s', (_, change) => {
  change();
  if (save.settings.vibration) expect(canBuzz()).toBe(false);
  for (const kind of KINDS) expect(() => buzz(kind)).not.toThrow();
  expect(stopBuzz).not.toThrow();
  expect(vibrate).not.toHaveBeenCalled();
});
