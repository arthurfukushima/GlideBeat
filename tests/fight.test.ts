// The fight: health, blows, and an enemy for every note of every map.

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type Chart, type ChartNote, DIFFICULTIES, type DuoFile, type Hands, type SongFile } from '../src/charts/types.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { POSES } from '../src/dancer/poses.ts';
import { BODIES, Brawl, type Foe, type Hero, type Spot } from '../src/fight/brawl.ts';
import { figure } from '../src/fight/figure.ts';
import { Floor } from '../src/fight/floor.ts';
import { FOV, LOOK, overhead, TOUCH_Y } from '../src/fight/overhead.ts';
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
  const floor = new Floor(g);
  const brawl: Brawl = new Brawl(g, hero, { impact: () => void seen.impacts++, hurt: () => void seen.hurts++, streak: () => {} }, floor);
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
  return { g, brawl, floor, layout, events, blows, seen, hero, step, run, foe, px: (n: ChartNote) => toPx(layout, n.x, n.y) };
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

const SCREENS = [[320, 568], [360, 640], [390, 844], [499, 960]] as const;

describe.each(SCREENS)('seen from above at %i x %i', (w, h) => {
  const view = overhead(w, h);
  it('matches the camera of the stage', () => {
    const cam = new THREE.PerspectiveCamera(FOV, w / h, 0.1, 40);
    cam.position.set(view.eye.x, view.eye.y, view.eye.z);
    cam.lookAt(LOOK.x, LOOK.y, LOOK.z);
    cam.updateMatrixWorld();
    for (const [x, y, z] of [[0, 0, 0], [1.2, 0.85, 2], [-1.4, 1.6, -1.1], [0.3, 0, 3]]) {
      const p = new THREE.Vector3(x, y, z).project(cam);
      const [px, py] = view.pixel(x, y, z);
      expect(px).toBeCloseTo((p.x * 0.5 + 0.5) * w, 3);
      expect(py).toBeCloseTo((0.5 - p.y * 0.5) * h, 3);
    }
  });
  it.each([1, 2] as const)('puts every enemy exactly under its note, on open floor (%i hands)', (hands) => {
    for (const mirror of [false, true]) {
      const l = makeLayout(w, h, mirror, 0, hands);
      for (const [x, y] of [[0, 0], [1, 0], [0.5, 0.5], [0, 1], [1, 1]]) {
        const [px, py] = toPx(l, x, y);
        const at = view.spot(px, py);
        const [qx, qy] = view.pixel(at.x, TOUCH_Y, at.z);
        expect(Math.hypot(qx - px, qy - py)).toBeLessThan(0.01);
        // In front of the LED panels, and with its feet on screen.
        expect(at.z).toBeGreaterThan(-2);
        expect(view.pixel(at.x, 0, at.z)[1]).toBeLessThan(h + 45);
        // Big enough to aim at.
        expect(view.pixel(at.x, 0, at.z)[1] - view.pixel(at.x, 1.45, at.z)[1]).toBeGreaterThan(l.noteR * 2);
      }
    }
  });
});

describe('the hero', () => {
  const swipe = (dir: number, x = 0.5, mirror = false) => {
    const a = arena(chart([note({ type: 'flick', dir, x })]), { mirror });
    const l = a.g.notes[0];
    const spot = a.floor.spot(l, 2);
    const at = a.floor.post(l, spot, 0.7, { x: 0, z: 0 });
    return { spot, at, fling: a.floor.fling(l, spot, at) };
  };
  it('stands beside the enemy, not in front of it', () => {
    for (const x of [0, 0.3, 0.7, 1]) {
      const a = arena(chart([note({ x })]));
      const spot = a.floor.spot(a.g.notes[0], 2);
      for (const from of [-1, 1]) {
        const at = a.floor.post(a.g.notes[0], spot, 0.7, { x: from, z: 0 });
        expect(Math.abs(at.x - spot.x)).toBeGreaterThan(0.6);
        expect(at.z).toBeLessThan(spot.z);
        // And on screen.
        const [px] = overhead(360, 640).pixel(at.x, 0.85, at.z);
        expect(px).toBeGreaterThan(20);
        expect(px).toBeLessThan(340);
      }
    }
  });
  it('throws a gold enemy the way of the swipe', () => {
    for (const mirror of [false, true]) {
      const s = mirror ? -1 : 1;
      expect(Math.sign(swipe(0, 0.5, mirror).fling.x)).toBe(s);
      expect(Math.sign(swipe(Math.PI, 0.5, mirror).fling.x)).toBe(-s);
      // She kicks from the far side.
      const { at, spot } = swipe(0, 0.5, mirror);
      expect(Math.sign(spot.x - at.x)).toBe(s);
    }
    expect(swipe(-Math.PI / 2).fling.z).toBeLessThan(-2);
    expect(swipe(Math.PI / 2).fling.z).toBeGreaterThan(2);
  });
});

it('drags the enemy along the ribbon, right under the thumb', () => {
  const n = note({ type: 'slider', end: 4, x: 0.1, y: 0.2, path: [[0.1, 0.2], [0.9, 0.8]] });
  const a = arena(chart([n]));
  a.run(0, 2);
  a.g.down(1, 2, ...a.px(n));
  const view = overhead(360, 640);
  for (let t = 2; t < 3.95; t += 1 / 60) {
    const ball = a.g.ball(a.g.notes[0], t);
    a.g.move(1, t, ...ball);
    a.step(t);
    if (t < 2.2) continue;
    const f = a.foe()!;
    const [px, py] = view.pixel(f.x, TOUCH_Y, f.z);
    expect(Math.hypot(px - ball[0], py - ball[1])).toBeLessThan(a.layout.noteR * 0.7);
    // She keeps up.
    expect(Math.hypot(a.hero.position.x - f.x, a.hero.position.z - f.z)).toBeLessThan(0.95);
  }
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
