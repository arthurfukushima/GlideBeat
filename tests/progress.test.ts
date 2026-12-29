// Levels, rewards and the shop: what a run brings in, what opens when, and that she never wears what isn't hers.

import { beforeEach, describe, expect, it } from 'vitest';
import { bill, buy, earn, restore, save } from '../src/core/store.ts';
import { choose, HAIR_COLOURS, HAIRSTYLES, pieces, shown, SLOTS, starterOutfit } from '../src/dancer/wardrobe.ts';
import { makeLayout } from '../src/game/layout.ts';
import { type GameEvent, GameLogic } from '../src/game/logic.ts';
import { grow, levelOf, REWARDS, rewardOf, type Run, SONG_LEVELS, songLevel, xpFor } from '../src/meta/progress.ts';
import { colourKey, EVERYTHING, ITEMS, missing, opening, owns, pieceKey, wearable } from '../src/meta/shop.ts';
import { SONGS } from '../src/songs/index.ts';

const run: Run = { mode: 'street', difficulty: 'normal', kos: 190, coins: 230, accuracy: 0.9, rank: 'A', fullCombo: false, won: true };
const labels = (r: Partial<Run>) => rewardOf({ ...run, ...r }).lines.map((l) => l.label);

describe('levels', () => {
  it('start at 1 and take 80 XP more each time', () => {
    expect([0, 119, 120, 319, 320].map((xp) => levelOf(xp).level)).toEqual([1, 1, 2, 2, 3]);
    expect(levelOf(130)).toEqual({ level: 2, into: 10, need: 200 });
    for (let level = 1; level < 60; level++) expect(levelOf(xpFor(level))).toMatchObject({ level, into: 0 });
  });

  it('open every song, three of them at once, and something at each level up to 16', () => {
    expect(Object.keys(SONG_LEVELS).sort()).toEqual(SONGS.map((s) => s.id).sort());
    expect(SONGS.filter((s) => songLevel(s.id) === 1)).toHaveLength(3);
    // In the list, locked songs come after open ones.
    const order = SONGS.map((s) => songLevel(s.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (let level = 2; level <= 16; level++) expect(order.includes(level) || opening(level - 1, level).length > 0, `level ${level}`).toBe(true);
    expect(Math.max(...[...ITEMS.values()].map((i) => i.level))).toBe(16);
  });
});

describe('a reward', () => {
  it('counts enemies, the stage, the rank and records', () => {
    const r = rewardOf({ ...run, record: 'first' });
    expect(r.lines).toEqual([
      { label: 'Enemies beaten', count: 190, xp: 190, gold: 230 }, { label: 'Stage clear', xp: 63, gold: 32 }, { label: 'Rank A', xp: 30, gold: 15 }, { label: 'First clear', xp: 50, gold: 25 },
    ]);
    expect([r.xp, r.gold]).toEqual([333, 302]);
    expect(labels({ record: 'best', fullCombo: true })).toEqual(['Enemies beaten', 'Stage clear', 'Rank A', 'Full combo', 'New best']);
    expect(labels({ mode: 'boss' })).toEqual(['Blows and blocks', 'Stage clear', 'Boss beaten', 'Rank A']);
  });

  it('is only what the enemies gave after a knockout or a lost battle, and nothing for doing nothing', () => {
    expect(labels({ won: false, record: 'first', fullCombo: true })).toEqual(['Enemies beaten']);
    expect(rewardOf({ ...run, kos: 0, coins: 0, accuracy: 0, rank: 'D' })).toMatchObject({ xp: 0, gold: 0 });
  });

  it('brings gold for every new level', () => {
    expect(grow({ xp: 100, gold: 5 }, { xp: 230, gold: 40 })).toEqual({ before: { xp: 100, gold: 5 }, after: { xp: 330, gold: 45 + 2 * REWARDS.level }, from: 1, to: 3 });
  });
});

it('gold enemies drop more coins, but only for the right swipe, and missed ones none', () => {
  const layout = makeLayout(390, 844, false, 0, 1, 'street');
  const flick = (t: number, num: number) => ({ type: 'flick' as const, t, end: t, x: 0.5, y: 0.5, dir: 0, num, color: 0 as const, move: '' });
  const events: GameEvent[] = [];
  const game = new GameLogic({ song: '', difficulty: 'easy', bpm: 120, approach: 1, notes: [flick(1, 1), flick(2, 2), flick(3, 3), { ...flick(4, 4), type: 'tap' }] }, layout, (e) => events.push(e), { fight: true });
  const x = layout.ox + layout.w / 2, y = layout.oy + layout.h / 2;
  for (const [t, dx] of [[1, 60], [2, -60]]) {
    game.down(1, t, x, y);
    game.move(1, t + 0.05, x + dx, y);
    game.up(1, t + 0.1);
  }
  game.update(3.5);
  game.down(1, 4, x, y);
  expect(events.flatMap((e) => (e.k === 'hit' ? [e.coins] : []))).toEqual([3, 1, 0, 1]);
  expect([game.board.coins, game.board.kos]).toEqual([5, 3]);
});

describe('the shop', () => {
  beforeEach(() => void Object.assign(save, restore({})));

  it('sells everything except what she has at first and what is free', () => {
    const all = [...HAIRSTYLES.map((h) => `hair:${h.id}`), ...HAIR_COLOURS.map((c) => `hairColour:${c.id}`), ...SLOTS.flatMap((s) => pieces(s).flatMap((p) => [pieceKey(p.id), ...p.colours.map((c) => colourKey(p.id, c.id))]))];
    for (const key of all) expect(owns(EVERYTHING, key), key).toBe(true);
    expect(EVERYTHING).toHaveLength(100);
    for (const { price, level, name } of ITEMS.values()) expect(price >= 100 && level >= 1 && level <= 16, name).toBe(true);
    expect(missing(starterOutfit(), [])).toEqual([]);
    expect(wearable(starterOutfit(), [])).toEqual(starterOutfit());
  });

  it('gives one colour with a piece', () => {
    expect(owns([], 'colour:boots.leather')).toBe(false);
    expect(owns(['piece:boots'], 'colour:boots.leather')).toBe(true);
    expect(owns(['piece:boots'], 'colour:boots.red')).toBe(false);
    expect(missing(choose(starterOutfit(), 'shoes', 'boots'), []).map((i) => i.key)).toEqual(['piece:boots']);
  });

  it('charges for all she tries on, and only for what shows', () => {
    const look = { ...choose(starterOutfit(), 'bottom', 'pants'), hairColour: 'brown', colours: { ...starterOutfit().colours, pants: 'navy', boots: 'red' } };
    expect(missing(look, []).map((i) => i.key).sort()).toEqual(['colour:pants.navy', 'hairColour:brown', 'piece:pants']);
  });

  it('takes gold once, and refuses without enough gold or level', () => {
    const look = choose(starterOutfit(), 'bottom', 'pants');
    expect(buy(look, 2)).toBe(false);
    earn({ xp: 0, gold: 310 });
    expect(buy(look, 1)).toBe(false);
    expect([save.gold, save.owned, save.outfit]).toEqual([310, [], starterOutfit()]);
    expect(buy(look, 2)).toBe(true);
    expect([save.gold, save.owned, save.outfit.worn.bottom]).toEqual([10, ['piece:pants'], 'pants']);
    expect(buy(look, 2)).toBe(false);
    expect(save.gold).toBe(10);
  });

  it('sells what is open even next to something that is not', () => {
    earn({ xp: 0, gold: 1000 });
    const look = { ...choose(starterOutfit(), 'shoes', 'boots'), hairColour: 'brown' };
    expect(bill(look, 1)).toMatchObject({ price: 200, locked: [{ key: 'piece:boots' }] });
    expect(buy(look, 1)).toBe(true);
    expect([save.gold, save.outfit.hairColour, save.outfit.worn.shoes]).toEqual([800, 'brown', 'sneakers']);
  });

  it('never leaves her in something that is not hers', () => {
    for (const slot of SLOTS) for (const { id, colours } of pieces(slot)) for (const { id: colour } of [...colours, { id: 'gone' }]) {
      const look = choose({ ...starterOutfit(), hair: 'long', hairColour: 'pink' }, slot, id);
      look.colours = { ...look.colours, [id]: colour };
      const out = wearable(look, ['hair:long']);
      expect(missing(out, ['hair:long'])).toEqual([]);
      for (const w of shown(out)) expect(w.piece.id === 'none' || owns([], pieceKey(w.piece.id)) && owns([], colourKey(w.piece.id, w.colour!.id))).toBe(true);
      expect([out.hair, out.hairColour]).toEqual(['long', 'black']);
    }
  });
});
