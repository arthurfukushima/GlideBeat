// The boss battle: turns, an answer for every note, a journey that follows the song, a camera that never
// loses either of them, and a knockout that is earned. Goes through every map.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Chart, type ChartNote, DIFFICULTIES, type DuoFile, type Hands, type SongFile } from '../src/charts/types.ts';
import { POSES } from '../src/dancer/poses.ts';
import { planBout } from '../src/fight/bout.ts';
import { HER, HIM, poseOf } from '../src/fight/contact.ts';
import { Duel, ROOM } from '../src/fight/duel.ts';
import { COVER, DODGES, dodgeFor, HERS, HIS, HOVER, meetingOf, STANCE } from '../src/fight/exchanges.ts';
import { Director, LOW } from '../src/fight/director.ts';
import { HEIGHT, type Part, planSaga } from '../src/fight/saga.ts';
import { Bot, type BotMode } from '../src/game/bot.ts';
import { makeLayout, toPx } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { BEATS_BOSS, bossHp, ScoreBoard } from '../src/game/scoring.ts';
import { SONGS } from '../src/songs/index.ts';

const STEP = 1 / 60;
const note = (o: Partial<ChartNote> = {}): ChartNote => ({ type: 'tap', t: 2, end: 2, x: 0.5, y: 0.5, num: 1, color: 0, move: '', ...o });
const chart = (notes: ChartNote[], hands: Hands = 1): Chart => ({ song: 'test', difficulty: 'normal', bpm: 120, approach: 1, notes, ...(hands === 2 ? { hands } : {}) });

/** Four screens, the last one a tablet, where the game keeps the shape of a phone. */
const SCREENS: [number, number][] = [[360, 640], [390, 844], [430, 932], [499, 960]];

/** A boss battle without a screen. `skip` says which notes the player lets go by. */
function battle(c: Chart, { mode = 'perfect' as BotMode, hands = 1 as Hands, mirror = false, skip = (_i: number): boolean => false, noFail = true, watch = true, parts = [] as Part[] } = {}) {
  const layout = makeLayout(360, 640, mirror, 0, hands, 'boss');
  const hits: { t: number; e: Extract<GameEvent, { k: 'hit' }> }[] = [];
  const g: GameLogic = new GameLogic(c, layout, (e) => {
    if (e.k === 'hit') hits.push({ t: g.time, e });
    duel.on(e, { t: g.time, spb: 60 / c.bpm, tier: g.board.combo >= 30 ? 3 : 0 });
  }, { noFail, fight: true });
  const duel: Duel = new Duel(g, c.bpm, mirror, parts);
  const bots = hands === 2 ? [new Bot(g, mode, 0), new Bot(g, mode, 1)] : [new Bot(g, mode)];
  // Above the targets, and behind them.
  const eyes = (watch ? SCREENS : []).flatMap(([w, h]) => [makeLayout(w, h, mirror, 0, hands, 'boss').top / h, LOW].map((line) => [w, h, line])).map(([w, h, line]) => {
    const eye = new Director();
    eye.resize(w, h, line);
    eye.reset();
    return eye;
  });
  const seen = { moved: [] as number[], out: '', beatenAt: Infinity, far: 0, places: [duel.voyage.arena], apart: 0, spells: new Set<string>(), arrived: [] as number[] };
  const end = c.notes.reduce((m, n) => Math.max(m, n.end), 0);
  const dropped = new Set<number>();
  let frame = 0;
  for (let t = -1; t < end + 0.45 && !g.failed; t += STEP) {
    bots.forEach((bot, id) => {
      for (const b of bot.step(t)) {
        // The thumb stays away from the notes it skips, but does everything else on time.
        const at = g.notes.find((l) => l.state === 'idle' && (hands === 1 || l.n.hand === id) && Math.abs(l.n.t - t) < 0.17);
        if (b.k === 'down' && at && skip(at.index)) dropped.add(id);
        if (dropped.has(id)) {
          if (b.k === 'up') dropped.delete(id);
        } else if (b.k === 'down') g.down(id, t, b.x, b.y);
        else if (b.k === 'move') g.move(id, t, b.x, b.y);
        else g.up(id, t);
      }
    });
    g.update(t);
    const before = [duel.her.x, duel.her.z, duel.him.x, duel.him.z], { falling } = duel.voyage;
    duel.update(t, STEP);
    // Whatever has landed has been drawn.
    if (duel.grip) duel.grip.hit = null;
    const { her, him, voyage } = duel;
    for (const n of duel.news.splice(0)) {
      for (const eye of eyes) eye.hear(n);
      if (n.k === 'arrive') seen.arrived.push(n.t);
    }
    if (voyage.arena !== seen.places.at(-1)) seen.places.push(voyage.arena);
    for (const m of duel.missiles) seen.spells.add(m.spell);
    if (duel.ray) seen.spells.add('beam');
    // On the way down they glide to their places on the street, which takes longer than a push.
    if (!falling && [her.x, her.z, him.x, him.z].some((x, i) => Math.abs(x - before[i]) > 1e-9)) seen.moved.push(t);
    // Between the walls, once they have come down.
    if (voyage.arena === 'street' && !voyage.flying) seen.far = Math.max(seen.far, ...[her, him].map((a) => Math.abs(a.x - duel.home.x)));
    seen.apart = Math.max(seen.apart, Math.hypot(her.x - him.x, her.z - him.z));
    if (duel.beaten) seen.beatenAt = Math.min(seen.beatenAt, t);
    // The camera looks every other frame, which is a harder test of how well it follows.
    if (seen.beatenAt < t || frame++ % 2) continue;
    for (const eye of eyes) {
      const { yaw } = eye.update(duel, STEP * 2);
      if (seen.out) continue;
      const [she, , he] = Director.bodies(duel);
      for (const [who, b] of [she, he].entries()) {
        const side = [Math.cos(yaw) * b.wide * 0.8, -Math.sin(yaw) * b.wide * 0.8];
        const spots = [b.low, b.top].flatMap((y) => [-1, 1].map((s) => eye.see(b.x + side[0] * s, y + voyage.height, b.z + side[1] * s)));
        const [xs, ys] = [spots.map((s) => s[0]), spots.map((s) => s[1])];
        if (Math.min(...xs) < 0 || Math.max(...xs) > 1 || Math.min(...ys) < 0.06 || Math.max(...ys) > eye.line + 0.02) seen.out = `${who ? 'he' : 'she'} at ${t.toFixed(2)}: ${[Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((v) => v.toFixed(3))}`;
      }
      // She is always the one on the left.
      if (eye.see(she.x, 1 + voyage.height, she.z)[0] > eye.see(he.x, 1 + voyage.height, he.z)[0]) seen.out ||= `changed sides at ${t.toFixed(2)}`;
    }
  }
  const upTo = duel.landed.length;
  const standing = { beaten: duel.beaten, hp: duel.hp };
  duel.finish(duel.hp <= 0);
  for (let i = 0; i < 160; i++) {
    duel.update(end, STEP);
    if (duel.grip) duel.grip.hit = null;
  }
  return { g, duel, hits, seen, end, upTo, standing };
}

const load = (id: string, hands: Hands) => (JSON.parse(readFileSync(`public/songs/${id}/${hands === 2 ? 'duo' : 'chart'}.json`, 'utf8')) as SongFile | DuoFile).charts;
const partsOf = (id: string) => (JSON.parse(readFileSync(`public/songs/${id}/chart.json`, 'utf8')) as SongFile).sections;
const MAPS = SONGS.flatMap((s) => ([1, 2] as const).flatMap((hands) => DIFFICULTIES.map((d) => ({ name: `${s.id} ${d}${hands === 2 ? ' duo' : ''}`, hands, c: load(s.id, hands)[d]!, parts: partsOf(s.id) as Part[] }))));

describe('health of a boss', () => {
  const board = (perfect: number, miss: number) => {
    const b = new ScoreBoard('easy');
    for (let i = 0; i < perfect; i++) b.add('perfect', 0);
    for (let i = 0; i < miss; i++) b.add('miss', 0);
    return b;
  };
  it('runs out with the last note, not before', () => {
    expect(bossHp(board(0, 0), 50)).toBe(1);
    expect(bossHp(board(49, 0), 50)).toBeGreaterThan(0);
    expect(bossHp(board(50, 0), 50)).toBe(0);
  });
  it('takes a C to beat', () => {
    expect(bossHp(board(30, 20), 50)).toBe(0);
    expect(bossHp(board(29, 21), 50)).toBeGreaterThan(0);
    expect(board(30, 20).accuracy).toBeCloseTo(BEATS_BOSS);
    expect(board(30, 20).rank).toBe('C');
  });
  it('drops with every right note', () => {
    let last = 1;
    for (let i = 1; i <= 50; i++) {
      const hp = bossHp(board(i, 0), 50);
      expect(hp).toBeLessThan(last);
      last = hp;
    }
  });
});

describe('pairs of moves', () => {
  it('use poses that exist', () => {
    for (const [table, him] of [[HERS, false], [HIS, true]] as const) {
      const [me, you] = him ? [HIM, HER] : [HER, HIM];
      for (const b of Object.values(table)) {
        for (const p of [b.pose, b.load]) expect(POSES[poseOf(me, p)], p).toBeDefined();
        for (const a of [b.lands, b.blocked]) for (const p of [a.pose, ...a.then]) expect(POSES[poseOf(you, p)], p).toBeDefined();
      }
    }
    for (const d of Object.values(DODGES)) expect(POSES[poseOf(HER, d.pose)], d.pose).toBeDefined();
    for (const p of [...STANCE.hers, ...HOVER.hers, COVER.pose]) for (const air of [false, true]) expect(POSES[poseOf(HER, p, air)], p).toBeDefined();
    for (const p of [...STANCE.his, ...HOVER.his]) for (const air of [false, true]) expect(POSES[poseOf(HIM, p, air)], p).toBeDefined();
    for (const d of Object.values(DODGES)) expect(HIS[d.spell].spell, d.spell).toBeDefined();
  });
  it('meet at arm\'s length', () => {
    for (const [table, hers] of [[HERS, true], [HIS, false]] as const) {
      for (const name of Object.keys(table).filter((k) => !table[k].spell)) {
        for (const outcome of ['lands', 'blocked'] as const) {
          const { gap } = meetingOf(hers, name, outcome);
          expect(gap, `${name} ${outcome}`).toBeGreaterThan(0.4);
          expect(gap, `${name} ${outcome}`).toBeLessThan(2.1);
        }
      }
    }
  });
  it('have a way out for every swipe', () => {
    for (let i = 0; i < 16; i++) {
      const d = DODGES[dodgeFor((i / 8) * Math.PI)];
      expect(d).toBeDefined();
      for (const b of d.against) expect(HIS[b], b).toBeDefined();
      for (const b of d.counter) expect(HERS[b], b).toBeDefined();
    }
    expect(dodgeFor(0)).toBe('right');
    expect(dodgeFor(-Math.PI / 2)).toBe('up');
    expect(dodgeFor(Math.PI / 2)).toBe('down');
  });
});

describe('one exchange', () => {
  // Slow enough for every note to stand on its own. One of his, and one of hers.
  const c = chart(Array.from({ length: 10 }, (_, i) => note({ t: 2 + i, end: 2 + i })));
  const { hers } = planBout(c.notes, c.bpm);
  const both = [hers.indexOf(false), hers.lastIndexOf(true)];
  const tap = (offset: number, i: number) => {
    const layout = makeLayout(360, 640, false, 0, 1, 'boss');
    const g: GameLogic = new GameLogic(c, layout, (e) => duel.on(e, { t: g.time, spb: 0.5, tier: 0 }), { noFail: true, fight: true });
    const duel: Duel = new Duel(g, c.bpm);
    const at = c.notes[i].t + offset;
    let down = false;
    for (let t = 0; t < c.notes[i].t + 0.6; t += STEP) {
      if (!down && t >= at) {
        g.down(0, at, ...toPx(layout, c.notes[i].x, c.notes[i].y));
        down = true;
      }
      g.update(t);
      duel.update(t, STEP);
    }
    return duel.landed.filter((l) => l.note === i);
  };
  it('ends with her', () => expect(hers.at(-1)).toBe(true));
  it('is on time for early and late taps', () => {
    for (const i of both) {
      for (const offset of [-0.14, -0.09, -0.04, 0, 0.04, 0.09, 0.14]) {
        const landed = tap(offset, i);
        expect(landed.length, `note ${i} ${offset}`).toBe(1);
        expect(landed[0].hers).toBe(hers[i]);
        expect(landed[0].outcome).toBe(Math.abs(offset) > 0.1 ? 'blocked' : hers[i] ? 'lands' : 'blocked');
        expect(landed[0].t - (c.notes[i].t + offset)).toBeGreaterThan(0.03);
        expect(landed[0].t - (c.notes[i].t + offset)).toBeLessThan(0.09 + STEP);
      }
    }
  });
  it('goes his way when she does nothing', () => {
    for (const i of both) {
      const landed = tap(9, i);
      expect(landed.length).toBe(1);
      expect(landed[0]).toMatchObject({ hers: false, outcome: 'lands' });
    }
  });
});

describe.each(MAPS)('$name', ({ c, hands, parts }) => {
  const legs = planSaga(parts, 240 / c.bpm);
  it('takes turns', () => {
    const { beats, hers } = planBout(c.notes, c.bpm, false, legs);
    const turn = new Map(beats.map((b) => [b.note, b.turn]));
    c.notes.forEach((n, i) => {
      if (n.type === 'flick') expect(hers[i], `swipe ${i}`).toBe(false);
      // Nobody changes sides while a ribbon is held.
      if (n.type === 'slider') for (let k = i + 1; k < c.notes.length && c.notes[k].t < n.end - 1e-6; k++) if (turn.has(k) && turn.has(i)) expect(turn.get(k), `note ${k} during ribbon ${i}`).toBe(turn.get(i));
    });
    if (c.notes.at(-1)!.type !== 'flick') expect(hers.at(-1)).toBe(true);
    const share = hers.filter(Boolean).length / hers.length;
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.7);
    const size = new Map<number, Set<number>>();
    for (const b of beats) size.set(b.turn, (size.get(b.turn) ?? new Set()).add(b.note));
    expect(Math.max(...[...size.values()].map((s) => s.size))).toBeLessThanOrEqual(14);
  });

  it.each(['perfect', 'sloppy'] as const)('answers every note of a %s player', (mode) => {
    const { duel, hits, seen, end, upTo, g, standing } = battle(c, { mode, hands, parts });
    const landed = duel.landed.slice(0, upTo);
    expect(hits.filter((h) => h.e.judge === 'miss')).toEqual([]);
    for (const { t, e } of hits) {
      const { index, twin, hue } = e.note;
      const own = landed.filter((l) => l.note === index || l.note === twin?.index);
      // The end of a ribbon lands by itself, on the beat. A pair is answered with the first thumb that is there. Any other tap is answered at once.
      const near = own.filter((l) => l.t - t > (twin ? -0.3 : e.part === 'tail' ? -0.16 : 0.02) && l.t - t < (twin ? 0.3 : 0.09 + 3 * STEP));
      expect(near.length, `note ${index} ${e.part} at ${t.toFixed(3)}: ${own.map((l) => l.t.toFixed(3))}`).toBeGreaterThan(0);
      // In the right direction: her blows, or his that she blocks or dodges.
      expect(near.some((l) => l.hers === (hue === 0) && (l.hers || l.outcome !== 'lands')), `note ${index} is ${hue ? 'his' : 'hers'}`).toBe(true);
    }
    // They stand still unless a blow is coming, landing or being recovered from.
    let k = 0;
    for (const t of seen.moved) {
      while (k < landed.length && landed[k].t < t - 0.8) k++;
      expect(k < landed.length && landed[k].t < t + 0.8, `moved at ${t.toFixed(2)} for no reason`).toBe(true);
    }
    expect(seen.far).toBeLessThanOrEqual(ROOM + 2e-3);
    expect(seen.apart).toBeLessThan(4.5);
    expect(seen.out).toBe('');
    // Every change of place happens, in order, and ends high above the street.
    expect(seen.places).toEqual(['street', ...legs.map((l) => l.to)]);
    expect(seen.arrived.length).toBe(legs.filter((l) => l.to !== 'void').length);
    expect(duel.voyage.height).toBeCloseTo(HEIGHT.void);
    // Down with the last note, and not before.
    if (g.board.accuracy >= BEATS_BOSS) expect(standing.hp).toBe(0);
    else expect(standing.hp).toBeGreaterThan(0);
    expect(duel.beaten).toBe(g.board.accuracy >= BEATS_BOSS - 1e-9);
    const last = Math.max(...hits.map((h) => h.t));
    if (duel.beaten) expect(seen.beatenAt).toBeGreaterThanOrEqual(last);
    if (mode === 'perfect') expect(seen.beatenAt).toBeLessThan(end + 0.4);
  });

  it('only falls to a player who is good enough', () => {
    for (const [every, offset] of [[2, 0], [3, 1]]) {
      const { duel, g, seen, hits } = battle(c, { hands, parts, watch: false, skip: (i) => i % every === offset });
      expect(g.board.counts.miss).toBeGreaterThan(0);
      expect(duel.beaten, `${(g.board.accuracy * 100).toFixed(1)}%`).toBe(g.board.accuracy >= BEATS_BOSS - 1e-9);
      expect(seen.beatenAt).toBeGreaterThanOrEqual(Math.max(...hits.filter((h) => h.e.judge !== 'miss').map((h) => h.t)));
    }
  });

  it('hits back for every miss', () => {
    const { duel, hits, upTo, seen } = battle(c, { mode: 'none', hands, parts });
    expect(duel.beaten).toBe(false);
    expect(duel.hp).toBe(1);
    const landed = duel.landed.slice(0, upTo);
    expect(landed.every((l) => !l.hers && l.outcome === 'lands')).toBe(true);
    for (const { t, e } of hits) expect(landed.some((l) => l.t > t - 0.12 && l.t < t + 0.25), `note ${e.note.index} at ${t.toFixed(2)}`).toBe(true);
    expect(seen.out).toBe('');
  });
});

describe('endings', () => {
  const c = MAPS[1].c;
  it('floors her when she runs out of health', () => {
    const { duel, g } = battle(c, { mode: 'none', noFail: false });
    expect(g.failed).toBe(true);
    expect(duel.beaten).toBe(false);
    expect(duel.her.pose).toBe(poseOf(HER, 'down'));
  });
  it('is the same for left-handed players', () => {
    const { duel, seen } = battle(c, { mirror: true });
    expect(duel.beaten).toBe(true);
    expect(seen.out).toBe('');
  });
});
