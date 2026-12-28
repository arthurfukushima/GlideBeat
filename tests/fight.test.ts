// The fight: health, blows, and an enemy for every note of every map.

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type Chart, type ChartNote, DIFFICULTIES, type DuoFile, type Hands, type SongFile } from '../src/charts/types.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { POSES } from '../src/dancer/poses.ts';
import { BODIES, Brawl, type Foe, type Hero, type Spot } from '../src/fight/brawl.ts';
import { figure } from '../src/fight/figure.ts';
import { Floor, WALL } from '../src/fight/floor.ts';
import { PACE, Road } from '../src/fight/road.ts';
import { BACK, FOV, HIGH, HORIZON, PITCH, shoulder } from '../src/fight/shoulder.ts';
import { blowOf, FINISHERS, planStrikes, strikeFor } from '../src/fight/strikes.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { makeLayout, toPx } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { ScoreBoard } from '../src/game/scoring.ts';
import { ALL_SONGS } from '../src/songs/index.ts';

const note = (o: Partial<ChartNote> = {}): ChartNote => ({ type: 'tap', t: 2, end: 2, x: 0.5, y: 0.5, num: 1, color: 0, move: '', ...o });
const chart = (notes: ChartNote[], hands: Hands = 1): Chart => ({ song: 'test', difficulty: 'normal', bpm: 120, approach: 1, notes, ...(hands === 2 ? { hands } : {}) });

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** A fight without a screen. The hero moves the way the real one does. */
function arena(c: Chart, { mirror = false, hands = 1 as Hands, road = null as Road | null, calm = false } = {}) {
  const layout = makeLayout(360, 640, mirror, 0, hands, 'street');
  const events: GameEvent[] = [];
  const at: Spot = { x: 0, z: 0 };
  const place: Spot = { x: 0, z: 0 };
  const leaps: { from: Spot; to: Spot; t: number; seconds: number }[] = [];
  const blows: string[] = [];
  const seen = { impacts: 0, hurts: 0, foes: new Set<Foe>(), most: 0, reach: [] as number[], stunts: [] as { t: number; seconds: number; to: Spot }[] };
  const hero: Hero = {
    position: at,
    trigger: (m, o) => {
      blows.push(m);
      if (m.startsWith('flip')) seen.stunts.push({ t: o.t, seconds: o.seconds!, to: { ...place } });
    },
    faceTo: () => {},
    goTo: (x, z) => void Object.assign(place, { x, z }),
    leap: (x, z, t, seconds) => {
      Object.assign(place, { x, z });
      leaps.push({ from: { ...at }, to: { x, z }, t, seconds });
    },
    pulse: () => {},
  };
  const walk = (t: number, dt: number) => {
    const l = leaps.at(-1);
    const u = l ? (t - l.t) / l.seconds : 1;
    const k = u < 1 ? 1 - (1 - u) ** 1.35 : 1 - Math.exp(-dt * 18);
    const from = u < 1 ? l!.from : { ...at };
    at.x = from.x + (place.x - from.x) * k;
    at.z = from.z + (place.z - from.z) * k;
  };
  const g: GameLogic = new GameLogic(c, layout, (e) => {
    events.push(e);
    brawl.on(e, { t: g.time, spb: 60 / c.bpm, tier: 0 });
  }, { fight: true });
  const floor = new Floor(g, road, calm);
  const impact = (x: number, _y: number, z: number) => {
    seen.impacts++;
    seen.reach.push(apart(at, { x, z }));
  };
  const brawl: Brawl = new Brawl(g, hero, { impact, hurt: () => void seen.hurts++, streak: () => {} }, floor);
  /** Places she was sent to without a tap: metres to the closest enemy on its way, before and after, and metres down the street. */
  const sent: { from: number; to: number; ahead: number }[] = [];
  const step = (t: number, dt = 1 / 60) => {
    g.update(t);
    walk(t, dt);
    const before = { ...place };
    const stunts = seen.stunts.length;
    brawl.update(t, dt);
    if (apart(place, before) > 0.001 && stunts === seen.stunts.length && !g.notes.some((l) => l.state === 'active' || l.state === 'armed')) {
      const near = (p: Spot) => Math.min(...g.notes.filter((l) => l.state === 'idle' && l.n.t - t < 1.1).map((l) => apart(p, floor.spot(l, t))));
      sent.push({ from: near(before), to: near(place), ahead: before.z - place.z });
    }
    const here = brawl.foes.filter((f) => f) as Foe[];
    here.forEach((f) => seen.foes.add(f));
    seen.most = Math.max(seen.most, here.length);
  };
  const run = (from: number, to: number) => {
    for (let t = from; t < to; t += 1 / 60) step(t);
  };
  const foe = (i = 0) => brawl.foes.find((f) => f?.note.index === i) ?? null;
  return { g, brawl, floor, layout, events, blows, leaps, sent, seen, hero, step, run, foe, px: (n: ChartNote) => toPx(layout, n.x, n.y) };
}

function play(c: Chart, mode: BotMode, hands: Hands, road: Road | null = null) {
  const a = arena(c, { hands, road });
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
    const b = new ScoreBoard('normal', true);
    expect(b.hp).toBe(1);
    b.add('miss', 0);
    expect(b.hp).toBeCloseTo(0.89);
    b.add('good', 0);
    expect(b.hp).toBeCloseTo(0.89);
  });
  it('comes back with Perfect and Great, up to full', () => {
    const b = new ScoreBoard('hard', true);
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
      const b = new ScoreBoard(d, true);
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
  it('runs up to the hero and hits her when its note is missed, then slips away', () => {
    const a = arena(chart([note({ y: 1 })]));
    a.run(0, 2);
    const { x, z } = a.hero.position;
    expect(apart(a.foe()!, { x, z })).toBeGreaterThan(0.65);
    a.run(2, 2.3);
    expect(a.foe()!.state).toBe('leaving');
    expect(apart(a.foe()!, a.hero.position)).toBeLessThan(0.7);
    expect(apart(a.hero.position, { x, z })).toBeLessThan(0.2);
    expect(a.blows).toEqual(['hurtL']);
    expect([a.seen.hurts, a.seen.impacts, a.g.board.kos]).toEqual([1, 0, 0]);
    expect(a.g.board.hp).toBeCloseTo(0.89);
    a.run(2.4, 3.2);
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
    a.run(2.1, 4.3);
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

describe.each(SCREENS)('seen over her shoulder at %i x %i', (w, h) => {
  const view = shoulder(w, h);
  it('matches the camera of the stage', () => {
    const cam = new THREE.PerspectiveCamera(FOV, w / h, 0.1, 130);
    cam.position.set(0, HIGH, BACK);
    cam.rotation.set(-PITCH, 0, 0);
    cam.updateMatrixWorld();
    for (const [x, y, z] of [[0, 0, 0], [1.2, 0.85, -2], [-1.4, 1.6, -1.1], [0.3, 0, -30]]) {
      const p = new THREE.Vector3(x, y, z).project(cam);
      const [px, py] = view.pixel(x, y, z);
      expect(px).toBeCloseTo((p.x * 0.5 + 0.5) * w, 3);
      expect(py).toBeCloseTo((0.5 - p.y * 0.5) * h, 3);
    }
    expect(view.pixel(0, 0, -1e6)[1]).toBeCloseTo(HORIZON * h, 1);
  });
  it('shows her from the hips up while she waits, below the horizon', () => {
    expect(view.pixel(0, 1.7, 0)[1]).toBeGreaterThan(HORIZON * h);
    expect(view.pixel(0, 0.95, 0)[1]).toBeLessThan(h);
    expect(view.pixel(0, 0.4, 0)[1]).toBeGreaterThan(h);
  });
  it.each([1, 2] as const)('has the body of every enemy right behind its note, on open street (%i hands)', (hands) => {
    for (const mirror of [false, true]) {
      const l = makeLayout(w, h, mirror, 0, hands, 'street');
      for (const [x, y] of [[0, 0], [1, 0], [0.5, 0.5], [0, 1], [1, 1]]) {
        const [px, py] = toPx(l, x, y);
        const at = view.spot(px, py);
        const [qx, qy] = view.pixel(at.x, at.y, at.z);
        expect(Math.hypot(qx - px, qy - py)).toBeLessThan(0.01);
        // Touched between the shins and the head.
        expect(at.y).toBeGreaterThan(0.3);
        expect(at.y).toBeLessThan(1.4);
        // On the road, further from the camera than she is, and not too far for a leap.
        expect(Math.abs(at.x)).toBeLessThan(WALL);
        expect(at.z).toBeLessThan(-0.55);
        expect(at.z).toBeGreaterThan(-6.5);
        // Big enough to aim at.
        expect(view.pixel(at.x, 0, at.z)[1] - view.pixel(at.x, 1.45, at.z)[1]).toBeGreaterThan(l.noteR * 3);
      }
    }
  });
  it('leaves room around her: she takes less than half the height of the screen', () => {
    expect(view.pixel(0, 0, 0)[1] - view.pixel(0, 1.7, 0)[1]).toBeLessThan(h * 0.45);
  });
});

describe('the hero', () => {
  const swipe = (dir: number, x = 0.5, mirror = false) => {
    const a = arena(chart([note({ type: 'flick', dir, x })]), { mirror });
    const l = a.g.notes[0];
    const spot = a.floor.spot(l, 2);
    const at = a.floor.post(l, spot, 0.7, { x: 0, z: 0 }, [], 2);
    return { spot, at, fling: a.floor.fling(l, spot, at) };
  };
  it('waits for the tap, then leaps at the enemy already in the blow', () => {
    for (const [x, y] of [[0, 0], [1, 0.2], [0.1, 1], [1, 1]]) {
      const n = note({ x, y });
      const a = arena(chart([n]));
      a.run(0, 2);
      // At the camera's side, and clear of the target.
      expect(Math.abs(a.hero.position.z)).toBeLessThan(0.02);
      expect(Math.abs(a.hero.position.x)).toBeGreaterThan(0.2);
      expect(a.floor.behind([a.g.notes[0]], 2, a.hero.position)).toBeLessThan(0.2);
      expect(a.blows).toEqual([]);
      a.g.down(1, 2, ...a.px(n));
      expect(a.blows).toHaveLength(1);
      expect(a.leaps).toHaveLength(1);
      const { seconds } = a.leaps[0];
      expect(seconds).toBeLessThan(0.15);
      // The enemy is struck when she gets there, not before.
      a.run(2 + 1 / 60, 2 + seconds - 0.02);
      expect(a.seen.impacts).toBe(0);
      a.run(2 + seconds - 0.02, 2 + seconds + 0.03);
      expect(a.seen.impacts).toBe(1);
      expect(a.seen.reach[0]).toBeLessThan(1);
    }
  });
  it('leaves for a gold enemy at the touch, before the swipe', () => {
    const n = note({ type: 'flick', dir: 0, x: 1, y: 1 });
    const a = arena(chart([n]));
    a.run(0, 2);
    const [x, y] = a.px(n);
    a.g.down(1, 2, x, y);
    expect(a.blows).toEqual(['spinKickL']);
    expect(a.leaps).toHaveLength(1);
    a.run(2 + 1 / 60, 2.05);
    a.g.move(1, 2.05, x + a.layout.noteR * 2, y);
    expect(a.foe()!.state).toBe('flying');
    // One leap for both, and one blow.
    expect(a.leaps).toHaveLength(1);
    expect(a.blows).toEqual(['spinKickL']);
    a.run(2.05, 2.2);
    expect(a.seen.impacts).toBe(1);
    expect(a.seen.reach[0]).toBeLessThan(1);
  });
  it('picks a blow that fits the distance', () => {
    const blow = (away: number, o = {}) => strikeFor('jabL', 3, '', { away, behind: false, fever: false, ...o });
    expect(blow(0.7)).toBe('jabL');
    expect(['lungeKick', 'flyingKnee', 'flyingPunch']).toContain(blow(1.4).slice(0, -1));
    expect(['flyingKick', 'slideKick', 'divePunch']).toContain(blow(2.4).slice(0, -1));
    expect(['backKick', 'spinKick']).toContain(blow(1.4, { behind: true }).slice(0, -1));
    expect(blow(0.7, { fever: true })).not.toBe('jabL');
    for (let i = 0; i < 40; i++) {
      for (const away of [0.7, 1.4, 2.4]) {
        const m = strikeFor('crossR', i, 'cross', { away, behind: false, fever: false });
        expect(m.slice(0, -1)).not.toBe('cross');
        expect(MOVES[m]?.blow, m).toBe(true);
        expect(blowOf(m), m).toBeDefined();
      }
    }
  });
  it('finishes a blow, then goes back to the camera, round the enemies on the way', () => {
    // A far one first. The next one stands between that place and the camera.
    const n = [note({ x: 0.5, y: 0 }), note({ t: 4.8, end: 4.8, x: 0.5, y: 0.6 })];
    const a = arena(chart(n));
    a.run(0, 2);
    a.g.down(1, 2, ...a.px(n[0]));
    a.run(2, 2.15);
    expect(a.hero.position.z).toBeLessThan(-3);
    for (let t = 2.15; t < 4.75; t += 1 / 60) {
      const before = a.hero.position.z;
      a.step(t);
      // Half a beat is 0.25 s: until then she is in the blow, and stays where it took her.
      if (t < 2.4 && !a.seen.stunts.length) expect(a.brawl.falling).toBe(0);
      if (t > 2.7 && !a.seen.stunts.length) expect(a.hero.position.z).toBeGreaterThan(before - 0.01);
      if (t > 3.8) expect(apart(a.hero.position, a.foe(1)!)).toBeGreaterThan(0.55);
    }
    expect(a.hero.position.z).toBeGreaterThan(-0.5);
  });
  it('waits at the shoulder that leaves the next target in view', () => {
    for (const mirror of [false, true]) {
      for (const x of [0, 0.2, 0.8, 1]) {
        const a = arena(chart([note({ x, y: 0.8 })]), { mirror });
        a.run(0, 1.9);
        expect(Math.sign(a.hero.position.x)).toBe((x < 0.5 ? 1 : -1) * (mirror ? -1 : 1));
      }
    }
  });
  it('lands where she neither hides the next target nor steps on its enemy', () => {
    for (const x of [0.15, 0.85]) {
      const a = arena(chart([note({ x: 0.5, y: 0.5 }), note({ t: 2.4, end: 2.4, x, y: 0.5 })]));
      a.run(0, 2);
      a.g.down(1, 2, ...a.px(note({ x: 0.5, y: 0.5 })));
      a.run(2, 2.15);
      expect(a.floor.behind([a.g.notes[1]], 2.15, a.hero.position)).toBeLessThan(0.3);
      expect(apart(a.hero.position, a.floor.spot(a.g.notes[1], 2.4))).toBeGreaterThan(0.7);
    }
  });
  it('takes the camera along sideways, but never far, and not at all for players who want less movement', () => {
    const notes = Array.from({ length: 16 }, (_, i) => note({ t: 2 + i, end: 2 + i, x: i % 4 < 2 ? 0 : 1, y: 0.7 }));
    const strays = (calm: boolean) => {
      const a = arena(chart(notes), { calm });
      let most = 0;
      let jump = 0;
      for (let t = 0; t < 18; t += 1 / 60) {
        const l = a.g.notes.find((q) => q.state === 'idle' && t >= q.n.t);
        if (l) a.g.down(1, t, ...a.px(l.n));
        const before = a.brawl.aside;
        a.step(t);
        most = Math.max(most, Math.abs(a.brawl.aside));
        jump = Math.max(jump, Math.abs(a.brawl.aside - before));
      }
      expect(a.g.board.kos).toBe(16);
      return { most, jump };
    };
    const { most, jump } = strays(false);
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThanOrEqual(0.8);
    expect(jump).toBeLessThan(0.05);
    expect(strays(true).most).toBe(0);
  });
  it('only somersaults when there is time before the next enemy', () => {
    const stunts = (gap: number) => {
      const notes = Array.from({ length: 30 }, (_, i) => note({ t: 2 + i * gap, end: 2 + i * gap, x: i % 2, y: (i % 3) / 2 }));
      return play(chart(notes), 'perfect', 1).seen.stunts;
    };
    expect(stunts(0.5)).toHaveLength(0);
    expect(stunts(1).length).toBeGreaterThan(5);
    for (const s of stunts(1)) expect((s.t + s.seconds - 2) % 1).toBeLessThan(1);
  });
  it('strikes from beside the enemy, and from where she is in view', () => {
    for (const x of [0, 0.3, 0.7, 1]) {
      for (const y of [0, 0.5, 1]) {
        const a = arena(chart([note({ x, y })]));
        const spot = a.floor.spot(a.g.notes[0], 2);
        for (const from of [-1, 1]) {
          const at = a.floor.post(a.g.notes[0], spot, 0.7, { x: from, z: 0 }, [], 2);
          expect(apart(at, spot)).toBeCloseTo(0.7, 5);
          expect(Math.abs(at.x - spot.x)).toBeGreaterThan(0.45);
          const [px] = shoulder(360, 640).pixel(at.x, 0.85, at.z);
          expect(px).toBeGreaterThan(20);
          expect(px).toBeLessThan(340);
        }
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
    // Up into the air, or down into the street.
    expect(swipe(-Math.PI / 2).fling.y).toBeGreaterThan(5);
    expect(swipe(Math.PI / 2).fling.y).toBeLessThan(-3);
  });
});

it('drags the enemy along the ribbon, right under the thumb', () => {
  const n = note({ type: 'slider', end: 4, x: 0.1, y: 0.2, path: [[0.1, 0.2], [0.9, 0.8]] });
  const a = arena(chart([n]));
  a.run(0, 2);
  a.g.down(1, 2, ...a.px(n));
  const view = shoulder(360, 640);
  for (let t = 2; t < 3.95; t += 1 / 60) {
    const ball = a.g.ball(a.g.notes[0], t);
    a.g.move(1, t, ...ball);
    a.step(t);
    if (t < 2.2) continue;
    const f = a.foe()!;
    const [px, py] = view.pixel(f.x, view.spot(...ball).y, f.z);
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

describe('the road', () => {
  const sections = [
    { kind: 'intro', bar: 0, bars: 4, energy: 0.3, palette: 0 },
    { kind: 'verse', bar: 4, bars: 8, energy: 0.6, palette: 1 },
    { kind: 'drop', bar: 12, bars: 8, energy: 0.95, palette: 2 },
    { kind: 'bridge', bar: 20, bars: 4, energy: 0.25, palette: 0 },
  ] as const;
  const road = new Road(sections, 0.5, 50);
  it('goes faster in a drop, and stops after the last note', () => {
    expect(road.speed(3)).toBeCloseTo(1.2, 1);
    expect(road.speed(32)).toBeCloseTo(2.4, 5);
    expect(road.speed(16)).toBeGreaterThan(road.speed(3));
    expect(road.speed(46)).toBeCloseTo(1.2, 1);
    expect(road.speed(52)).toBe(0);
    expect(new Road(sections, 0.5, 50, 0.5).speed(32)).toBeCloseTo(1.2, 5);
  });
  it('never jumps and never goes back', () => {
    for (let t = -1.5; t < 53; t += 1 / 60) {
      const step = road.at(t + 1 / 60) - road.at(t);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(2.5 / 60);
      expect(step * 60).toBeCloseTo(road.speed(t + 1 / 120), 1);
    }
    expect(road.at(60)).toBe(road.at(55));
  });
  it('has a crossing at every new section', () => {
    expect(road.crossings).toEqual([road.at(8), road.at(24), road.at(40)]);
  });
  it('stands still in the game for now, with one side street in sight', () => {
    const still = new Road(sections, 0.5, 50, 0);
    expect(PACE).toBe(0);
    for (const t of [-1, 0, 10, 32, 60]) expect([still.at(t), still.speed(t)].map(Math.abs)).toEqual([0, 0]);
    expect(still.crossings).toHaveLength(1);
    expect(still.crossings[0]).toBeGreaterThan(5);
  });
  it('leaves beaten enemies behind, and keeps the others under their notes', () => {
    const notes = [note({ x: 0.2, y: 0.5 }), note({ x: 0.8, y: 0.3, t: 3, end: 3 })];
    const run = (r: Road | null) => {
      const a = arena(chart(notes), { road: r });
      a.run(0, 2);
      a.g.down(1, 2, ...a.px(notes[0]));
      a.run(2, 2.5);
      return a;
    };
    const [still, moving] = [run(null), run(road)];
    expect(moving.foe(0)!.z - still.foe(0)!.z).toBeGreaterThan(0.15);
    moving.run(2.5, 3);
    const spot = moving.floor.spot(moving.g.notes[1], 3);
    expect(apart(moving.foe(1)!, spot)).toBeLessThan(0.02);
    // She waits where she was, facing the way they are going.
    expect(moving.floor.rest).toBeCloseTo(Math.PI);
  });
});

it('no longer moves or turns her once the song is over', () => {
  const a = arena(chart([note({ x: 0.2, y: 0.3 })]), { road: null });
  a.run(0, 2);
  a.g.down(1, 2, ...a.px(a.g.notes[0].n));
  a.run(2, 2.16);
  a.brawl.over = true;
  const [sent, place] = [a.sent.length, { ...a.hero.position }];
  a.hero.goTo(place.x, place.z);
  a.hero.faceTo = () => expect.unreachable();
  a.run(2.1, 4);
  expect(a.sent).toHaveLength(sent);
  expect(apart(a.hero.position, place)).toBeLessThan(0.01);
});

const read = <T>(id: string, name: string) => JSON.parse(readFileSync(new URL(`../public/songs/${id}/${name}.json`, import.meta.url), 'utf8')) as T;
const maps = ALL_SONGS.filter((s) => !s.loop).flatMap((s) => {
  const [one, two] = [read<SongFile>(s.id, 'chart'), read<DuoFile>(s.id, 'duo')];
  return DIFFICULTIES.flatMap((d) => ([[1, one], [2, two]] as const).flatMap(([hands, f]) => {
    const c = f.charts[d];
    return c ? [[s.id, d, hands, c, new Road(one.sections, 60 / c.bpm, c.notes.at(-1)!.end, PACE)] as const] : [];
  }));
});

it('covers every song', () => expect(new Set(maps.map((m) => m[0])).size).toBeGreaterThanOrEqual(12));

describe.each(maps)('%s %s, %i hand(s)', (_id, _d, hands, c, road) => {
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
    const a = play(c, 'perfect', hands, road);
    expect(a.g.board.kos).toBe(c.notes.length);
    expect(a.seen.foes.size).toBe(c.notes.length);
    expect(a.seen.hurts).toBe(0);
    expect(a.brawl.crowded).toBe(0);
    expect(a.seen.most).toBeLessThan(BODIES);
    // Nobody is left behind, and every one of them took a visible blow.
    expect(a.brawl.foes.every((f) => f === null)).toBe(true);
    expect(a.seen.impacts).toBeGreaterThanOrEqual(c.notes.length);
    // Without a tap she never goes down the street to an enemy, and never through one on her way back.
    for (const s of a.sent) {
      if (s.to < 0.6) expect(s.to).toBeGreaterThan(s.from - 0.01);
      if (s.from > 0.8) expect(s.ahead).toBeLessThan(0.08);
    }
    // Every leap is quick, and with one thumb every blow connects.
    for (const l of a.leaps) expect(l.seconds).toBeLessThanOrEqual(0.5);
    if (hands === 1) expect(Math.max(...a.seen.reach)).toBeLessThan(1.1);
    // Somersaults are over before the next beat.
    for (const s of a.seen.stunts) {
      const next = c.notes.find((n) => n.t > s.t);
      if (next) expect(s.t + s.seconds).toBeLessThan(next.t);
    }
  });
});

it('only uses poses and finishers that exist', () => {
  for (const f of FINISHERS) for (const s of ['L', 'R']) expect(MOVES[f + s]?.blow).toBe(true);
  for (const p of ['guard', 'march', 'marchR', 'runA', 'runAR', 'windup', 'windupR', 'cross', 'crossR', 'hurt', 'hurtR', 'flung', 'powerFists', 'down']) {
    expect(POSES[p], p).toBeDefined();
    for (const j of figure(p)) expect(Number.isFinite(j.x + j.y + j.z), p).toBe(true);
  }
});
