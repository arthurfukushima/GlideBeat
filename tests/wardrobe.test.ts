import { describe, expect, it } from 'vitest';
import { HAIR_MOVES } from '../src/dancer/hair.ts';
import { cleanOutfit, defaultOutfit, HAIR_COLOURS, hairOf, HAIRSTYLES, pieces, SLOTS, worn } from '../src/dancer/wardrobe.ts';
import { STYLE_TABS } from '../src/ui/screens.ts';

const unique = (list: { id: string; name: string }[]) => {
  expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  expect(new Set(list.map((x) => x.name)).size).toBe(list.length);
};
const brightness = (hex: string) => [0.3, 0.59, 0.11].reduce((n, k, i) => n + k * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16), 0);

describe('wardrobe', () => {
  it('has unique ids and names', () => {
    unique(HAIRSTYLES);
    unique(HAIR_COLOURS);
    // The last colour is saved by piece, so ids are unique across slots; every slot has its own "none".
    unique(SLOTS.flatMap((s) => pieces(s).filter((p) => p.id !== 'none')));
    for (const slot of SLOTS) for (const p of pieces(slot)) unique(p.colours);
  });

  it('lets every piece come off, and has every slot on the style screen', () => {
    for (const slot of SLOTS) expect(pieces(slot).some((p) => p.id === 'none'), slot).toBe(true);
    expect(STYLE_TABS.map((t) => t.id)).toEqual(['hair', ...SLOTS]);
  });

  it('knows how every hairstyle swings', () => {
    expect(Object.keys(HAIR_MOVES).sort()).toEqual(HAIRSTYLES.map((h) => h.id).sort());
  });

  it('has proper colours, with darker shadows and lines', () => {
    for (const { id, brow, name: _, ...tones } of HAIR_COLOURS) {
      for (const tone of [...Object.values(tones), ...brow]) expect(tone, id).toMatch(/^#[0-9a-f]{6}$/);
      const order = [tones.shine, tones.main, tones.dark, tones.line].map(brightness);
      expect(order, id).toEqual([...order].sort((a, b) => b - a));
    }
    for (const slot of SLOTS) for (const { colours } of pieces(slot)) for (const { id, main, dark, line } of colours) {
      for (const tone of [main, dark, line]) expect(tone, id).toMatch(/^#[0-9a-f]{6}$/);
      expect(brightness(main), id).toBeGreaterThan(brightness(dark));
      expect(brightness(dark), id).toBeGreaterThan(brightness(line));
    }
  });
});

describe('saved outfits', () => {
  it.each([undefined, null, 'bob', 7, [], {}, { worn: null, colours: 'red' }, { hair: { id: 'bob' }, worn: [], colours: [1] }])('falls back to the sheet for %j', (raw) => {
    expect(cleanOutfit(raw)).toEqual(defaultOutfit());
  });

  it('keeps good choices and repairs the rest', () => {
    const raw = { hair: 'bob', hairColour: 'green?', worn: { top: 'none', bottom: 'sneakers', shoes: 3, hat: 'cap' }, colours: { tee: 'navy', pants: 'gone', sneakers: 'red', x: 'y' }, extra: 1 };
    expect(cleanOutfit(raw)).toEqual({ hair: 'bob', hairColour: 'blonde', worn: { top: 'none', bottom: 'pants', shoes: 'sneakers' }, colours: { tee: 'navy', sneakers: 'red' } });
  });

  it('survives being saved', () => {
    const outfit = { hair: 'braid', hairColour: 'mint', worn: { top: 'tee', bottom: 'none', shoes: 'none' }, colours: { tee: 'coral', pants: 'denim' } };
    expect(cleanOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual(outfit);
    expect(hairOf(outfit)).toMatchObject({ style: { id: 'braid' }, colour: { id: 'mint' } });
    expect(worn(outfit, 'top').colour?.id).toBe('coral');
  });
});
