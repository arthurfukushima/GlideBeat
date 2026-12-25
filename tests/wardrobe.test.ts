import { describe, expect, it } from 'vitest';
import { HAIR_MOVES } from '../src/dancer/hair.ts';
import { cleanOutfit, defaultOutfit, goWith, HAIR_COLOURS, hairOf, HAIRSTYLES, type Outfit, pieces, shown, SLOTS, worn } from '../src/dancer/wardrobe.ts';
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
    // The dress gets its tab together with its place on the style screen.
    expect(STYLE_TABS.map((t) => t.id)).toEqual(['hair', ...SLOTS.filter((s) => s !== 'dress')]);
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
    for (const slot of SLOTS) for (const { colours } of pieces(slot)) for (const { id, main, dark, line, accent } of colours) {
      for (const tone of [main, dark, line, accent ?? line]) expect(tone, id).toMatch(/^#[0-9a-f]{6}$/);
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
    expect(cleanOutfit(raw)).toEqual({ hair: 'bob', hairColour: 'blonde', worn: { top: 'none', dress: 'none', bottom: 'pants', shoes: 'sneakers' }, under: 'none', colours: { tee: 'navy', sneakers: 'red' } });
  });

  it('survives being saved', () => {
    const outfit: Outfit = { hair: 'braid', hairColour: 'mint', worn: { top: 'tee', dress: 'none', bottom: 'none', shoes: 'none' }, under: 'pants', colours: { tee: 'coral', pants: 'denim' } };
    expect(cleanOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual(outfit);
    expect(hairOf(outfit)).toMatchObject({ style: { id: 'braid' }, colour: { id: 'mint' } });
    expect(worn(outfit, 'top').colour?.id).toBe('coral');
  });

  it('loads one from before there were dresses unchanged', () => {
    const old = { hair: 'bob', hairColour: 'pink', worn: { top: 'tee', bottom: 'none', shoes: 'sneakers' }, colours: { tee: 'navy' } };
    expect(cleanOutfit(old)).toEqual({ ...old, worn: { ...old.worn, dress: 'none' }, under: 'none' });
  });
});

describe('a dress', () => {
  const ids = (outfit: Outfit) => shown(outfit).map(({ piece }) => piece.id);
  const change = (worn: Partial<Outfit['worn']>, under = 'none'): Outfit => ({ ...defaultOutfit(), worn: { ...defaultOutfit().worn, ...worn }, under });

  it('hides the top and brings its own bottom', () => {
    expect(ids(change({}))).toEqual(['tee', 'none', 'pants', 'sneakers']);
    expect(ids(change({ dress: 'sundress' }))).toEqual(['sundress', 'none', 'sneakers']);
    expect(ids(change({ dress: 'sundress', bottom: 'none' }, 'pants'))).toEqual(['sundress', 'pants', 'sneakers']);
  });

  it('keeps top and bottom for later', () => {
    const outfit = change({ dress: 'sundress' });
    expect(cleanOutfit(outfit)).toEqual(outfit);
    expect(ids({ ...outfit, worn: { ...outfit.worn, dress: 'none' } })).toEqual(ids(change({})));
  });

  it('never goes with a second skirt', () => {
    const [sundress] = pieces('dress').filter((p) => p.skirt), other = { ...sundress, id: 'other' };
    expect(goWith(sundress, other)).toBe(false);
    for (const p of pieces('bottom')) expect(goWith(sundress, p), p.id).toBe(!p.skirt);
  });

  it('is repaired when its data is broken', () => {
    expect(cleanOutfit({ worn: { dress: 'tee' }, under: 'sundress' })).toEqual(defaultOutfit());
    expect(cleanOutfit({ worn: { dress: 'sundress' }, under: 7 })).toEqual(change({ dress: 'sundress' }));
  });
});
