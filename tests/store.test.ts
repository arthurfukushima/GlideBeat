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

  it('from before gets the new defaults once, and keeps everything else', () => {
    const old = { settings: { music: 0.4, offset: 25 }, best, tutorialDone: true, lastDifficulty: 'hard', hands: 1, mode: 'dance', bossMet: true, outfit: defaultOutfit() };
    const save = restore(old);
    expect(save).toMatchObject({ mode: 'street', outfit: starterOutfit(), best, tutorialDone: true, lastDifficulty: 'hard', bossMet: true });
    expect(save.settings).toMatchObject({ music: 0.4, offset: 25, sfx: 0.6 });
    // From then on it is up to the player, even if that is the old look.
    Object.assign(save, { mode: 'dance', outfit: defaultOutfit() });
    expect(next(save)).toMatchObject({ mode: 'dance', outfit: defaultOutfit() });
  });

  it.each([{ hair: 'braid' }, { hairColour: 'pink' }, { worn: { ...defaultOutfit().worn, shoes: 'none' } }, { under: 'pants' }, { colours: { tee: 'navy' } }])('keeps a look of the player: %j', (own) => {
    const outfit = { ...defaultOutfit(), ...own };
    expect(restore({ mode: 'boss', outfit })).toMatchObject({ mode: 'street', outfit });
  });

  it('goes back to one hand while two can not be picked, and keeps its scores', () => {
    for (const defaults of [undefined, 1]) expect(restore({ defaults, hands: 2, best })).toMatchObject({ hands: 1, best });
  });

  it('remembers the last song, also from when songs were counted', () => {
    const last = (lastSong: unknown) => restore({ lastSong }).lastSong;
    expect([last('copy-my-move'), last(9), last(2), last(undefined), last(null)]).toEqual(['copy-my-move', 'last-bell', '', '', '']);
  });

  it('never changes the defaults themselves', () => {
    const save = restore({});
    save.outfit.colours.tee = 'navy';
    save.best.x = best['last-bell:hard:duo'];
    save.settings.music = 0;
    expect(restore({})).toMatchObject({ outfit: starterOutfit(), best: {}, settings: { music: 0.85 } });
  });
});
