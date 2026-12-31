// What becomes of saved data: from nobody, from older versions, and from this one.

import { describe, expect, it } from 'vitest';
import { restore } from '../src/core/store.ts';
import { defaultOutfit, starterOutfit } from '../src/dancer/wardrobe.ts';

/** Saved and read again, as by the next visit. */
const next = (save: unknown) => restore(JSON.parse(JSON.stringify(save)));
const best = { 'last-bell:hard:duo': { score: 812345, accuracy: 0.93, rank: 'A', fullCombo: true } };

describe('a save', () => {
  it.each([undefined, null, {}, { settings: { music: 0.5 } }])('starts new players on the street, with one hand and the new look: %j', (stored) => {
    expect(restore(stored)).toMatchObject({ mode: 'street', hands: 1, outfit: starterOutfit() });
  });

  it('from before starts fresh once, and keeps scores and settings', () => {
    const outfit = { ...defaultOutfit(), hair: 'braid', colours: { tee: 'navy' } };
    const old = { settings: { music: 0.4, offset: 25 }, best, tutorialDone: true, lastDifficulty: 'hard', hands: 1, mode: 'dance', bossMet: true, outfit, xp: 900, gold: 900, owned: ['hair:braid'] };
    const save = restore(old);
    expect(save).toMatchObject({ mode: 'street', outfit: starterOutfit(), best, tutorialDone: true, lastDifficulty: 'hard', bossMet: true, xp: 0, gold: 0, owned: [] });
    expect(save.settings).toMatchObject({ music: 0.4, offset: 25, sfx: 0.6 });
    // From then on it is up to the player.
    Object.assign(save, { mode: 'dance', xp: 500, gold: 70, owned: ['hair:long', 'piece:pants'], outfit: { ...starterOutfit(), hair: 'long', worn: { ...starterOutfit().worn, bottom: 'pants' } } });
    expect(next(save)).toEqual(save);
  });

  it('from after the first new defaults keeps the mode, and loses the look', () => {
    expect(restore({ defaults: 1, mode: 'dance', outfit: { ...starterOutfit(), hair: 'braid' } })).toMatchObject({ defaults: 2, mode: 'dance', outfit: starterOutfit() });
  });

  it.each([{ xp: 'a', gold: null, owned: 'all', seen: 3 }, { xp: -5, gold: NaN, owned: [7, 'piece:cape'], seen: {} }])('repairs broken numbers and goods: %j', (broken) => {
    expect(restore({ defaults: 2, ...broken })).toMatchObject({ xp: 0, gold: 0, owned: [], seen: { songs: 1, shop: 1 } });
  });

  it('takes off what was never bought', () => {
    expect(restore({ defaults: 2, outfit: { ...defaultOutfit(), colours: { tee: 'navy' } }, owned: ['piece:pants'] }).outfit).toMatchObject({ hair: 'bob', hairColour: 'black', worn: { bottom: 'pants' }, colours: { tee: 'lemon' } });
  });

  it('goes back to one hand while two can not be picked, and keeps its scores', () => {
    for (const defaults of [undefined, 1, 2]) expect(restore({ defaults, hands: 2, best })).toMatchObject({ hands: 1, best });
  });

  it('remembers the last song, also from when songs were counted', () => {
    const last = (lastSong: unknown) => restore({ lastSong }).lastSong;
    expect([last('copy-my-move'), last(9), last(2), last(undefined), last(null)]).toEqual(['copy-my-move', 'last-bell', '', '', '']);
  });

  it('puts the boss battle behind the targets, unless the player wants it above them', () => {
    for (const settings of [undefined, { music: 0.4 }]) expect(restore({ defaults: 2, settings }).settings.bossBehind).toBe(true);
    expect(restore({ defaults: 2, settings: { bossBehind: false } }).settings.bossBehind).toBe(false);
  });

  it('switches vibration on for everybody, unless the player switched it off', () => {
    for (const stored of [undefined, { settings: { music: 0.4 } }, { defaults: 2, settings: { reducedFlash: true } }]) expect(restore(stored).settings.vibration).toBe(true);
    expect(next(restore({ defaults: 2, settings: { vibration: false } })).settings.vibration).toBe(false);
  });

  it('never changes the defaults themselves', () => {
    const save = restore({});
    save.outfit.colours.tee = 'navy';
    save.best.x = best['last-bell:hard:duo'];
    save.settings.music = 0;
    save.owned.push('hair:long');
    save.seen.shop = 9;
    expect(restore({})).toMatchObject({ outfit: starterOutfit(), best: {}, settings: { music: 0.85 }, owned: [], seen: { songs: 1, shop: 1 } });
  });
});
