import { describe, expect, it } from 'vitest';
import { songCues } from '../scripts/cues.ts';
import { generateChart, tutorialChart } from '../src/charts/generate.ts';
import { type Chart, type ChartNote, DIFFICULTIES } from '../src/charts/types.ts';
import { validateChart } from '../src/charts/validate.ts';
import { bestKey } from '../src/core/store.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { makeLayout, toPx } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { judgeTiming, ScoreBoard } from '../src/game/scoring.ts';
import { MENU, SONGS, TUTORIAL } from '../src/songs/index.ts';

const layout = makeLayout(390, 844, false);
const note = (o: Partial<ChartNote>): ChartNote => ({ type: 'tap', t: 1, end: 1, x: 0.5, y: 0.5, num: 1, color: 0, move: 'vHands', ...o });
const chart = (notes: ChartNote[], difficulty: Chart['difficulty'] = 'normal'): Chart => ({ song: 'test', difficulty, bpm: 120, approach: 1, notes });
const setup = (notes: ChartNote[], l = layout) => {
  const events: GameEvent[] = [];
  const g = new GameLogic(chart(notes), l, (e) => events.push(e));
  return { g, events, at: (n: ChartNote) => toPx(l, n.x, n.y) };
};
const hits = (ev: GameEvent[]) => ev.filter((e) => e.k === 'hit').map((e) => `${e.part}:${e.judge}`);

describe('timing', () => {
  it('uses the published windows', () => {
    expect([0, 0.055, -0.055, 0.056, 0.1, 0.101, -0.15, 0.151].map(judgeTiming)).toEqual(['perfect', 'perfect', 'perfect', 'great', 'great', 'good', 'good', 'miss']);
  });
});

describe('taps', () => {
  it('judges by touch time and position', () => {
    const n = note({});
    const { g, events, at } = setup([n]);
    g.down(1, 1.08, ...at(n));
    expect(hits(events)).toEqual(['tap:great']);
  });
  it('ignores taps away from the note and lets it expire', () => {
    const { g, events } = setup([note({})]);
    g.down(1, 1, 10, 440);
    g.update(1.2);
    expect(hits(events)).toEqual(['tap:miss']);
  });
  it('does not punish a tap that is far too early', () => {
    const n = note({});
    const { g, events, at } = setup([n]);
    g.down(1, 0.7, ...at(n));
    g.up(1, 0.75);
    g.down(1, 1, ...at(n));
    expect(hits(events)).toEqual(['tap:perfect']);
  });
  it('does not let an early tap on the next note skip the current one', () => {
    const a = note({ x: 0.1 });
    const b = note({ x: 0.9, t: 1.14, end: 1.14 });
    const { g, events, at } = setup([a, b]);
    g.down(1, 1, ...at(b));
    expect(hits(events)).toEqual([]);
    g.down(2, 1.01, ...at(a));
    expect(hits(events)).toEqual(['tap:perfect']);
  });
  it('recovers when the current note was skipped and the next is on time', () => {
    const a = note({ x: 0.1 });
    const b = note({ x: 0.9, t: 1.14, end: 1.14 });
    const { g, events, at } = setup([a, b]);
    g.down(1, 1.13, ...at(b));
    expect(hits(events)).toEqual(['tap:miss', 'tap:perfect']);
  });
});

describe('flicks', () => {
  const n = note({ type: 'flick', dir: 0 });
  const swipe = (dx: number, dy: number, mirror = false) => {
    const l = makeLayout(390, 844, mirror);
    const { g, events, at } = setup([n], l);
    const [x, y] = at(n);
    g.down(1, 1, x, y);
    g.move(1, 1.05, x + dx, y + dy);
    g.up(1, 1.08);
    return hits(events);
  };
  it('needs the arrow direction for full marks', () => {
    expect(swipe(60, 10)).toEqual(['flick:perfect']);
    expect(swipe(-60, 0)).toEqual(['flick:good']);
    expect(swipe(0, 0)).toEqual(['flick:good']);
  });
  it('flips with left-handed mode', () => expect(swipe(-60, 0, true)).toEqual(['flick:perfect']));
  it('resolves by itself when the finger just rests', () => {
    const { g, events, at } = setup([n]);
    g.down(1, 1, ...at(n));
    g.update(1.5);
    expect(hits(events)).toEqual(['flick:good']);
  });
});

describe('sliders', () => {
  const n = note({ type: 'slider', end: 2, x: 0.1, path: [[0.1, 0.5], [0.9, 0.5]] });
  const play = (from: number, to: number) => {
    const { g, events } = setup([n]);
    for (let t = 0.9; t < 2.2; t += 1 / 60) {
      const [x, y] = toPx(layout, 0.1 + 0.8 * Math.max(0, Math.min(1, t - 1)), 0.5);
      if (t >= from && t - 1 / 60 < from) g.down(1, t, x, y);
      else if (t >= to && t - 1 / 60 < to) g.up(1, t);
      else g.move(1, t, x, y);
      g.update(t);
    }
    return hits(events);
  };
  it('rewards following the ball to the end', () => expect(play(1, 2)).toEqual(['head:perfect', 'tail:perfect']));
  it('allows letting go slightly early', () => expect(play(1, 1.93)).toEqual(['head:perfect', 'tail:perfect']));
  it('grades a half-followed slider lower', () => expect(play(1, 1.5)).toEqual(['head:perfect', 'tail:good']));
  it('can be picked up late', () => expect(play(1.4, 2)).toEqual(['head:miss', 'tail:good']));
  it('costs one visible miss when ignored', () => expect(play(9, 9)).toEqual(['head:miss']));
});

describe('pausing', () => {
  const n = note({ type: 'slider', end: 3, x: 0.1, path: [[0.1, 0.5], [0.9, 0.5]] });
  it('does not break a slider that was being held', () => {
    const { g, events, at } = setup([n]);
    g.down(1, 1, ...at(n));
    for (let t = 1; t <= 2; t += 0.02) {
      g.move(1, t, ...g.ball(g.notes[0], t));
      g.update(t);
    }
    // Pause at 2 s lifts the thumb; play resumes with a short grace period to find the ball again.
    g.releaseAll();
    g.releaseAll(2.9);
    for (let t = 2; t <= 2.8; t += 0.02) g.update(t);
    g.down(2, 2.8, ...g.ball(g.notes[0], 2.8));
    for (let t = 2.8; t <= 3.1; t += 0.02) {
      g.move(2, t, ...g.ball(g.notes[0], Math.min(3, t)));
      g.update(t);
    }
    expect(hits(events)).toEqual(['head:perfect', 'tail:perfect']);
  });
  it('drops earlier notes unjudged when starting partway', () => {
    const a = note({});
    const b = note({ t: 5, end: 5 });
    const { g, events, at } = setup([a, b]);
    g.skipTo(3);
    g.down(1, 5, ...at(b));
    expect(hits(events)).toEqual(['tap:perfect']);
    expect(g.finished).toBe(true);
  });
});

const simulate = (c: Chart, mode: BotMode, mirror = false) => {
  const g = new GameLogic(c, makeLayout(360, 640, mirror), () => {});
  const bot = new Bot(g, mode);
  const end = c.notes[c.notes.length - 1].end + 1;
  for (let t = 0; t < end && !g.failed; t += 1 / 60) {
    for (const a of bot.step(t)) {
      if (a.k === 'down') g.down(1, t, a.x, a.y);
      else if (a.k === 'move') g.move(1, t, a.x, a.y);
      else g.up(1, t);
    }
    g.update(t);
  }
  return g;
};

describe.each(SONGS.flatMap((s) => DIFFICULTIES.map((d) => [s.id, d, s] as const)))('%s %s', (_id, d, song) => {
  const c = generateChart(song, songCues(song), d);
  it('follows the one-thumb rules', () => expect(validateChart(c)).toEqual([]));
  it('has a playable mix of notes', () => {
    const share = (t: string) => c.notes.filter((n) => n.type === t).length / c.notes.length;
    expect(share('tap')).toBeGreaterThan(0.4);
    expect(share('slider')).toBeGreaterThan(0.15);
    expect(share('flick')).toBeGreaterThan(0.03);
    expect(new Set(c.notes.map((n) => n.move)).size).toBeGreaterThan(12);
  });
  it.each([false, true])('is a full combo for a perfect one-thumb player (left-handed: %s)', (mirror) => {
    const g = simulate(c, 'perfect', mirror);
    expect(g.finished).toBe(true);
    expect(g.board.maxCombo).toBe(g.totalJudgements);
    expect(g.board.rank).toBe('SS');
  });
  it('fails without input, except on Easy', () => {
    const g = simulate(c, 'none');
    expect(g.failed).toBe(d !== 'easy');
    expect(g.board.score).toBe(0);
  });
});

it('gets harder from Easy to Hard', () => {
  for (const s of SONGS) {
    const [e, n, h] = DIFFICULTIES.map((d) => generateChart(s, songCues(s), d).notes.length);
    expect(e).toBeLessThan(n);
    expect(n).toBeLessThan(h);
  }
});

it('starts a dance with most of its energy, and a fight with full health', () => {
  const [dance, fight] = [new ScoreBoard('normal'), new ScoreBoard('normal', true)];
  expect([dance.hp, fight.hp]).toEqual([0.8, 1]);
  for (const b of [dance, fight]) { b.add('miss', 0); b.add('good', 0); }
  expect(dance.hp).toBeCloseTo(0.694);
  expect(fight.hp).toBeCloseTo(0.89);
});

it('keeps the best scores of dances where they always were', () => {
  expect(bestKey('candy-static', 'hard', 1, 'dance')).toBe('candy-static:hard');
  expect(bestKey('candy-static', 'hard', 2, 'dance')).toBe('candy-static:hard:duo');
  expect(new Set((['dance', 'street', 'boss'] as const).map((m) => bestKey('candy-static', 'hard', 2, m))).size).toBe(3);
});

it.each(['dance', 'boxing'] as const)('has moves for the menu that fit its loop: %s', (kind) => {
  const beats = MENU[kind].map(([beat]) => beat);
  expect(beats).toEqual([...new Set(beats)].sort((a, b) => a - b));
  expect(beats[0]).toBe(0);
  expect(beats.at(-1)).toBeLessThan(MENU.bars * 4);
  for (const [, move] of MENU[kind]) expect(!!MOVES[move]!.blow, move).toBe(kind === 'boxing');
});

it('has a tutorial that can be cleared perfectly', () => {
  const c = tutorialChart(TUTORIAL);
  expect(validateChart(c)).toEqual([]);
  expect(simulate(c, 'perfect').board.rank).toBe('SS');
});
