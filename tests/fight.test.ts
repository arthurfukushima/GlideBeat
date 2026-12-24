// The fight: health, blows, and an enemy for every note of every map.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Chart, type ChartNote, DIFFICULTIES, type DuoFile, type Hands, type SongFile } from '../src/charts/types.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { POSES } from '../src/dancer/poses.ts';
import { BODIES, Brawl, type Foe, type Hero, Sides, type Spot } from '../src/fight/brawl.ts';
import { figure } from '../src/fight/figure.ts';
import { blowOf, FINISHERS, planStrikes } from '../src/fight/strikes.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { makeLayout, toPx } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { ScoreBoard } from '../src/game/scoring.ts';
import { ALL_SONGS } from '../src/songs/index.ts';

const note = (o: Partial<ChartNote> = {}): ChartNote => ({ type: 'tap', t: 2, end: 2, x: 0.5, y: 0.5, num: 1, color: 0, move: '', ...o });
const chart = (notes: ChartNote[], hands: Hands = 1): Chart => ({ song: 'test', difficulty: 'normal', bpm: 120, approach: 1, notes, ...(hands === 2 ? { hands } : {}) });

/** A fight without a screen. The hero goes where she is told at once. */
function arena(c: Chart, { mirror = false, hands = 1 as Hands } = {}) {
  const layout = makeLayout(360, 640, mirror, 0, hands);
  const events: GameEvent[] = [];
  const at: Spot = { x: 0, z: 0 };
  const blows: string[] = [];
  const seen = { impacts: 0, hurts: 0, foes: new Set<Foe>(), most: 0, flung: 0 };
  const hero: Hero = {
    position: at,
    trigger: (m) => void blows.push(m),
    faceTo: () => {},
    goTo: (x, z) => void Object.assign(at, { x, z }),
    pulse: () => {},
  };
  const g: GameLogic = new GameLogic(c, layout, (e) => {
    events.push(e);
    brawl.on(e, { t: g.time, spb: 60 / c.bpm, tier: 0 });
  });
  const brawl: Brawl = new Brawl(g, hero, { impact: () => void seen.impacts++, hurt: () => void seen.hurts++ }, new Sides(g.notes, mirror));
  const step = (t: number, dt = 1 / 60) => {
    g.update(t);
    brawl.update(t, dt);
    const here = brawl.foes.filter((f) => f) as Foe[];
    here.forEach((f) => seen.foes.add(f));
    seen.most = Math.max(seen.most, here.length);
  };
  const run = (from: number, to: number) => {
    for (let t = from; t < to; t += 1 / 60) step(t);
  };
  const foe = (i = 0) => brawl.foes.find((f) => f?.note.index === i) ?? null;
  return { g, brawl, layout, events, blows, seen, hero, step, run, foe, px: (n: ChartNote) => toPx(layout, n.x, n.y) };
}

function play(c: Chart, mode: BotMode, hands: Hands) {
  const a = arena(c, { hands });
  const bots = hands === 2 ? [new Bot(a.g, mode, 0), new Bot(a.g, mode, 1)] : [new Bot(a.g, mode)];
  const end = c.notes.at(-1)!.end + 2.5;
  for (let t = 0; t < end && !a.g.failed; t += 1 / 60) {
    bots.forEach((bot, id) => {
      for (const b of bot.step(t)) {
        if (b.k === 'down') a.g.down(id, t, b.x, b.y);
        else if (b.k === 'move') a.g.move(id, t, b.x, b.y);
        else a.g.up(id, t);
      }
    });
    a.step(t);
  }
  return a;
}

describe('HP', () => {
  it('starts full, and only a miss takes some', () => {
    const b = new ScoreBoard('normal');
    expect(b.hp).toBe(1);
    b.add('miss', 0);
    expect(b.hp).toBeCloseTo(0.89);
    b.add('good', 0);
    expect(b.hp).toBeCloseTo(0.89);
  });
  it('comes back with Perfect and Great, up to full', () => {
    const b = new ScoreBoard('hard');
    b.add('miss', 0);
    b.add('perfect', 0);
    expect(b.hp).toBeCloseTo(0.91);
    b.add('great', 0);
    expect(b.hp).toBeCloseTo(0.928);
    for (let i = 0; i < 9; i++) b.add('perfect', 0);
    expect(b.hp).toBe(1);
  });
  it('runs out on Normal and Hard but never on Easy', () => {
    const after = (d: Chart['difficulty'], misses: number) => {
      const b = new ScoreBoard(d);
      for (let i = 0; i < misses; i++) b.add('miss', 0);
      return b.hp;
    };
    expect(after('normal', 9)).toBeGreaterThan(0);
    expect(after('normal', 10)).toBe(0);
    expect(after('hard', 9)).toBe(0);
    expect(after('easy', 200)).toBeCloseTo(0.08);
  });
});

describe('one enemy', () => {
  it('arrives before its beat and flies off when hit', () => {
    const n = note();
    const a = arena(chart([n]));
    a.run(0, 0.4);
    expect(a.foe()).toBeNull();
    a.run(0.4, 1.95);
    expect(a.foe()).toMatchObject({ state: 'coming', solid: 1 });
    a.g.down(1, 2, ...a.px(n));
    expect(a.foe()!.state).toBe('flying');
    expect(a.g.board.kos).toBe(1);
    a.run(2, 2.2);
    expect(a.seen.impacts).toBe(1);
    a.run(2.2, 3.2);
    expect(a.foe()).toBeNull();
    expect(a.g.board.hp).toBe(1);
  });
  it('hits the hero when its note is missed, then slips away', () => {
    const a = arena(chart([note()]));
    a.run(0, 2.2);
    expect(a.foe()!.state).toBe('leaving');
    expect(a.blows).toEqual(['hurtL']);
    expect([a.seen.hurts, a.seen.impacts, a.g.board.kos]).toEqual([1, 0, 0]);
    expect(a.g.board.hp).toBeCloseTo(0.89);
    a.run(2.2, 3.2);
    expect(a.foe()).toBeNull();
  });
  it('takes a flurry on a ribbon, then a finisher', () => {
    const n = note({ type: 'slider', end: 3.5, x: 0.2, path: [[0.2, 0.5], [0.8, 0.5]] });
    const a = arena(chart([n]));
    a.run(0, 2);
    a.g.down(1, 2, ...a.px(n));
    expect(a.foe()!.state).toBe('held');
    expect(a.g.board.kos).toBe(0);
    for (let t = 2; t < 3.6; t += 1 / 60) {
      a.g.move(1, t, ...a.g.ball(a.g.notes[0], t));
      a.step(t);
    }
    expect(a.foe()!.state).toBe('flying');
    expect(a.g.board.kos).toBe(1);
    expect(FINISHERS).toContain(a.blows.at(-1)!.slice(0, -1));
    expect(a.seen.hurts).toBe(0);
  });
  it('breaks free when its ribbon is let go', () => {
    const n = note({ type: 'slider', end: 4, x: 0.2, path: [[0.2, 0.5], [0.8, 0.5]] });
    const a = arena(chart([n]));
    a.run(0, 2);
    a.g.down(1, 2, ...a.px(n));
    a.g.up(1, 2.1);
    a.run(2.1, 4.1);
    expect(a.foe()!.state).toBe('leaving');
    expect([a.seen.hurts, a.g.board.kos]).toEqual([1, 0]);
  });
  it('costs one blow to the hero when its ribbon is ignored', () => {
    const a = arena(chart([note({ type: 'slider', end: 4, path: [[0.5, 0.5], [0.8, 0.5]] })]));
    a.run(0, 5.5);
    expect(a.seen.hurts).toBe(1);
    expect(a.foe()).toBeNull();
  });
  it('stays on stage when the hero is knocked out', () => {
    const a = arena(chart(Array.from({ length: 12 }, (_, i) => note({ t: 1 + i, end: 1 + i, num: i + 1 }))));
    a.run(0, 13);
    expect(a.g.failed).toBe(true);
    expect(a.brawl.foes.some((f) => f?.state === 'watching')).toBe(true);
  });
});

describe('sides', () => {
  const side = (o: Partial<ChartNote>, mirror = false) => {
    const a = arena(chart([note(o)]), { mirror });
    return Math.sign(new Sides(a.g.notes, mirror).spot(a.g.notes[0]).x);
  };
  it('an enemy attacks from the side its circle is on', () => {
    expect([side({ x: 0.2 }), side({ x: 0.8 })]).toEqual([-1, 1]);
    expect([side({ x: 0.2 }, true), side({ x: 0.8 }, true)]).toEqual([1, -1]);
  });
  it('a sideways swipe kicks the enemy the way the arrow points', () => {
    for (const mirror of [false, true]) {
      for (const dir of [0, Math.PI]) {
        const a = arena(chart([note({ type: 'flick', dir, x: 0.5 })]), { mirror });
        const s = new Sides(a.g.notes, mirror);
        const swipe = Math.cos(dir) * (mirror ? -1 : 1);
        expect(Math.sign(s.spot(a.g.notes[0]).x)).toBe(swipe);
        expect(Math.sign(s.fling(a.g.notes[0]).x)).toBe(swipe);
      }
    }
  });
});

it('beats a pair with one blow to both sides', () => {
  const pair = [note({ x: 0.2, hand: 0 }), note({ x: 0.8, hand: 1 })];
  const a = arena(chart(pair, 2), { hands: 2 });
  a.run(0, 2);
  a.g.down(1, 2, ...a.px(pair[0]));
  a.g.down(2, 2.01, ...a.px(pair[1]));
  expect(a.blows).toEqual(['split']);
  expect([a.foe(0)!.state, a.foe(1)!.state]).toEqual(['flying', 'flying']);
  expect(a.foe(0)!.x).toBeLessThan(0);
  expect(a.foe(1)!.x).toBeGreaterThan(0);
});

const read = <T>(id: string, name: string) => JSON.parse(readFileSync(new URL(`../public/songs/${id}/${name}.json`, import.meta.url), 'utf8')) as T;
const maps = ALL_SONGS.filter((s) => !s.loop).flatMap((s) => {
  const [one, two] = [read<SongFile>(s.id, 'chart'), read<DuoFile>(s.id, 'duo')];
  return DIFFICULTIES.flatMap((d) => ([[1, one], [2, two]] as const).flatMap(([hands, f]) => {
    const c = f.charts[d];
    return c ? [[s.id, d, hands, c] as const] : [];
  }));
});

it('covers every song', () => expect(new Set(maps.map((m) => m[0])).size).toBeGreaterThanOrEqual(12));

describe.each(maps)('%s %s, %i hand(s)', (_id, _d, hands, c) => {
  it('gives every note a blow that exists, never the same one twice in a row', () => {
    const plan = planStrikes(c.notes);
    expect(plan).toHaveLength(c.notes.length);
    for (const move of plan) {
      expect(MOVES[move]?.blow, move).toBe(true);
      expect(blowOf(move), move).toBeDefined();
    }
    plan.forEach((m, i) => i && c.notes[i].type !== 'flick' && expect(m.slice(0, -1)).not.toBe(plan[i - 1].slice(0, -1)));
  });
  it('has a perfect player beat every enemy, and always a body to spare', () => {
    const a = play(c, 'perfect', hands);
    expect(a.g.board.kos).toBe(c.notes.length);
    expect(a.seen.foes.size).toBe(c.notes.length);
    expect(a.seen.hurts).toBe(0);
    expect(a.brawl.crowded).toBe(0);
    expect(a.seen.most).toBeLessThan(BODIES);
    // Nobody is left behind, and every one of them took a visible blow.
    expect(a.brawl.foes.every((f) => f === null)).toBe(true);
    expect(a.seen.impacts).toBeGreaterThanOrEqual(c.notes.length);
  });
});

it('only uses poses and finishers that exist', () => {
  for (const f of FINISHERS) for (const s of ['L', 'R']) expect(MOVES[f + s]?.blow).toBe(true);
  for (const p of ['guard', 'runA', 'runAR', 'windup', 'windupR', 'cross', 'crossR', 'hurt', 'hurtR', 'flung', 'powerFists', 'down']) {
    expect(POSES[p], p).toBeDefined();
    for (const j of figure(p)) expect(Number.isFinite(j.x + j.y + j.z), p).toBe(true);
  }
});
