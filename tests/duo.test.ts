// Two-handed play: rules of the halves, and every two-handed map.

import { describe, expect, it } from 'vitest';
import { songCues } from '../scripts/cues.ts';
import { duoTutorialChart, generateDuoChart, TUTORIAL_RULES } from '../src/charts/duo.ts';
import { type Chart, type ChartNote, DIFFICULTIES } from '../src/charts/types.ts';
import { validateDuo } from '../src/charts/validate.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { makeLayout, toPx } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { SONGS, TUTORIAL } from '../src/songs/index.ts';

const layout = makeLayout(390, 844, false, 0, 2);
const mid = layout.width / 2;
const note = (hand: 0 | 1, o: Partial<ChartNote> = {}): ChartNote => ({ type: 'tap', t: 1, end: 1, x: hand ? 0.8 : 0.2, y: 0.5, num: 1, color: hand, move: 'vHands', hand, ...o });
const setup = (notes: ChartNote[], l = layout) => {
  const events: GameEvent[] = [];
  const g = new GameLogic({ song: 'test', difficulty: 'normal', bpm: 120, approach: 1, hands: 2, notes }, l, (e) => events.push(e));
  return { g, events, at: (n: ChartNote) => toPx(l, n.x, n.y) };
};
const hits = (ev: GameEvent[]) => ev.filter((e) => e.k === 'hit').map((e) => `${e.note.n.hand ? 'R' : 'L'} ${e.part}:${e.judge}`);

describe('layout', () => {
  it.each([[320, 568], [360, 640], [390, 844], [499, 960]])('keeps notes of both halves apart and off the line at %i x %i', (w, h) => {
    const l = makeLayout(w, h, false, 0, 2);
    const [inner] = toPx(l, 0.385, 0);
    expect(inner + l.noteR).toBeLessThanOrEqual(w / 2 + 1);
    expect(toPx(l, 0, 0)[0] - l.noteR).toBeGreaterThanOrEqual(0);
    expect(l.hitR).toBeGreaterThanOrEqual(46);
    expect(l.top / h).toBeCloseTo(0.4, 2);
  });
});

describe('halves', () => {
  it('judges both notes of a pair on their own', () => {
    const [a, b] = [note(0), note(1)];
    const { g, events, at } = setup([a, b]);
    g.down(1, 1, ...at(a));
    g.down(2, 1.08, ...at(b));
    expect(hits(events)).toEqual(['L tap:perfect', 'R tap:great']);
    expect(g.notes[0].twin).toBe(g.notes[1]);
  });
  it('gives a touch only to the half it lands in', () => {
    // Close to the line, so that the touch is within reach of the note from the wrong side.
    const n = note(0, { x: 0.385 });
    const { g, events, at } = setup([n]);
    const [, y] = at(n);
    g.down(1, 1, mid + 2, y);
    expect(hits(events)).toEqual([]);
    g.down(2, 1, mid - 2, y);
    expect(hits(events)).toEqual(['L tap:perfect']);
  });
  it('does not let one hand block or skip notes of the other', () => {
    const [a, b] = [note(0), note(1, { t: 1.12, end: 1.12 })];
    const { g, events, at } = setup([a, b]);
    g.down(2, 1.1, ...at(b));
    g.down(1, 1.13, ...at(a));
    expect(hits(events)).toEqual(['R tap:perfect', 'L tap:good']);
  });
  it('keeps a missed note on one side from hurting the other', () => {
    const [a, b] = [note(0), note(1, { t: 1.2, end: 1.2 })];
    const { g, events, at } = setup([a, b]);
    g.down(1, 1.2, ...at(b));
    expect(hits(events)).toEqual(['L tap:miss', 'R tap:perfect']);
  });
  it('follows left-handed mirroring', () => {
    const n = note(0);
    const { g, events, at } = setup([n], makeLayout(390, 844, true, 0, 2));
    expect(at(n)[0]).toBeGreaterThan(mid);
    g.down(1, 1, ...at(n));
    expect(hits(events)).toEqual(['L tap:perfect']);
  });
});

describe('ribbons', () => {
  const ribbon = note(0, { type: 'slider', end: 3, x: 0.385, path: [[0.385, 0.2], [0.385, 0.8]], y: 0.2 });
  /** Holds the ribbon, with the finger over the line between `from` and `to`. */
  const play = (from: number, to: number, others: ChartNote[] = []) => {
    const { g, events, at } = setup([ribbon, ...others]);
    g.down(1, 1, ...at(ribbon));
    for (let t = 1; t < 3.1; t += 1 / 60) {
      const [x, y] = g.ball(g.notes[0], Math.min(3, t));
      g.move(1, t, t >= from && t < to ? mid + 25 : x, y);
      for (const n of others) if (t >= n.t && t - 1 / 60 < n.t) g.down(2, t, ...at(n));
      g.update(t);
    }
    return { hits: hits(events), crossings: events.filter((e) => e.k === 'cross').length };
  };
  it('are held while the other hand taps', () => {
    const others = [note(1, { t: 1.5, end: 1.5 }), note(1, { t: 2.2, end: 2.2 })];
    expect(play(9, 9, others).hits).toEqual(['L head:perfect', 'R tap:perfect', 'R tap:perfect', 'L tail:perfect']);
  });
  it('slip while the thumb is over the line, and can be caught again', () => {
    expect(play(1, 9)).toEqual({ hits: ['L head:perfect', 'L tail:miss'], crossings: 1 });
    expect(play(1.5, 2)).toEqual({ hits: ['L head:perfect', 'L tail:great'], crossings: 1 });
  });
  it('are not held by the other thumb', () => {
    const { g, events, at } = setup([ribbon]);
    g.down(1, 1, ...at(ribbon));
    g.up(1, 1.05);
    for (let t = 1.05; t < 3.1; t += 1 / 60) {
      const y = g.ball(g.notes[0], Math.min(3, t))[1];
      if (!g.pointerPositions.has(2)) g.down(2, t, mid + 2, y);
      g.move(2, t, mid - 5, y);
      g.update(t);
    }
    expect(hits(events)).toEqual(['L head:perfect', 'L tail:miss']);
  });
});

it('counts a swipe that ends over the line', () => {
  const n = note(0, { type: 'flick', dir: 0, x: 0.385 });
  const { g, events, at } = setup([n]);
  const [x, y] = at(n);
  g.down(1, 1, x, y);
  g.move(1, 1.05, x + 80, y);
  expect(hits(events)).toEqual(['L flick:perfect']);
  expect(events.some((e) => e.k === 'cross')).toBe(false);
});

const simulate = (c: Chart, mode: BotMode, mirror = false) => {
  const g = new GameLogic(c, makeLayout(360, 640, mirror, 0, 2), () => {});
  const bots = [new Bot(g, mode, 0), new Bot(g, mode, 1)];
  const end = c.notes[c.notes.length - 1].end + 1;
  for (let t = 0; t < end && !g.failed; t += 1 / 60) {
    bots.forEach((bot, id) => {
      for (const a of bot.step(t)) {
        if (a.k === 'down') g.down(id, t, a.x, a.y);
        else if (a.k === 'move') g.move(id, t, a.x, a.y);
        else g.up(id, t);
      }
    });
    g.update(t);
  }
  return g;
};

const pairs = (c: Chart) => c.notes.filter((n, i) => c.notes[i + 1]?.t === n.t).length;
/** Notes one hand starts while the other is on a ribbon. */
const during = (c: Chart) => c.notes.filter((n) => c.notes.some((s) => s.type === 'slider' && s.hand !== n.hand && s.t < n.t && n.t < s.end)).length;

describe.each(SONGS.flatMap((s) => DIFFICULTIES.map((d) => [s.id, d, s] as const)))('%s %s', (_id, d, song) => {
  const c = generateDuoChart(song, songCues(song), d);
  it('follows the two-hand rules', () => expect(validateDuo(c)).toEqual([]));
  it('has a playable mix of notes for both hands', () => {
    const share = (f: (n: ChartNote) => boolean) => c.notes.filter(f).length / c.notes.length;
    expect(share((n) => n.type === 'tap')).toBeGreaterThan(0.4);
    expect(share((n) => n.type === 'slider')).toBeGreaterThan(0.08);
    expect(share((n) => n.type === 'flick')).toBeGreaterThan(0.02);
    expect(Math.abs(share((n) => n.hand === 0) - 0.5)).toBeLessThan(0.08);
    expect(new Set(c.notes.map((n) => n.move)).size).toBeGreaterThan(12);
  });
  it('uses the hands together only as much as the difficulty allows', () => {
    if (d === 'easy') expect(during(c)).toBe(0);
    else expect(during(c) + pairs(c)).toBeGreaterThan(10);
  });
  it.each([false, true])('is a full combo for a perfect two-thumb player (left-handed: %s)', (mirror) => {
    const g = simulate(c, 'perfect', mirror);
    expect(g.finished).toBe(true);
    expect(g.board.maxCombo).toBe(g.totalJudgements);
    expect(g.board.rank).toBe('SS');
  });
  it('fails without input, except on Easy', () => expect(simulate(c, 'none').failed).toBe(d !== 'easy'));
});

it('gets harder and more simultaneous from Easy to Hard', () => {
  for (const s of SONGS) {
    const [e, n, h] = DIFFICULTIES.map((d) => generateDuoChart(s, songCues(s), d));
    expect(e.notes.length).toBeLessThan(n.notes.length);
    expect(n.notes.length).toBeLessThan(h.notes.length);
    const together = [e, n, h].map((c) => pairs(c) + during(c));
    expect(together[0]).toBeLessThan(together[1]);
    expect(together[1]).toBeLessThan(together[2]);
  }
});

it('has a warm-up that can be cleared perfectly', () => {
  const c = duoTutorialChart(TUTORIAL);
  expect(validateDuo(c, TUTORIAL_RULES)).toEqual([]);
  expect(pairs(c)).toBeGreaterThan(2);
  expect(during(c)).toBeGreaterThan(2);
  expect(simulate(c, 'perfect').board.rank).toBe('SS');
});
