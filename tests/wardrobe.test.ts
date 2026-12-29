import { afterEach, describe, expect, it } from 'vitest';
import { HAIR_MOVES } from '../src/dancer/hair.ts';
import { choices, choose, cleanOutfit, defaultOutfit, goWith, HAIR_COLOURS, hairOf, HAIRSTYLES, type Outfit, meshesOf, type Piece, pieces, shown, SLOTS, starterOutfit, visible, without, worn } from '../src/dancer/wardrobe.ts';
import { wearFrom } from '../src/dev/wear.ts';
import { STYLE_TABS, styleSheet, type StyleTab } from '../src/ui/screens.ts';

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
    expect(cleanOutfit(raw)).toEqual({ hair: 'bob', hairColour: 'blonde', worn: { top: 'none', dress: 'none', bottom: 'pants', shoes: 'sneakers', gloves: 'none' }, under: 'none', colours: { tee: 'navy', sneakers: 'red' } });
  });

  it('survives being saved', () => {
    const outfit: Outfit = { hair: 'braid', hairColour: 'mint', worn: { top: 'tee', dress: 'none', bottom: 'none', shoes: 'boots', gloves: 'gloves' }, under: 'pants', colours: { tee: 'coral', pants: 'denim', boots: 'sand', gloves: 'sky' } };
    expect(cleanOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual(outfit);
    expect(hairOf(outfit)).toMatchObject({ style: { id: 'braid' }, colour: { id: 'mint' } });
    expect(worn(outfit, 'top').colour?.id).toBe('coral');
  });

  it('has a look for new players: a black bob, a yellow T-shirt, blue shorts and black gloves', () => {
    const outfit = starterOutfit();
    expect(cleanOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual(outfit);
    expect(hairOf(outfit)).toMatchObject({ style: { name: 'Short bob' }, colour: { name: 'Black' } });
    expect(shown(outfit).map(({ piece, colour }) => [piece.name, colour?.name].join())).toEqual(['T-shirt,Lemon', 'None,', 'Shorts,Denim', 'Sneakers,Brown', 'Gloves,Black']);
  });

  it('loads one from before there were dresses and gloves unchanged', () => {
    const old = { hair: 'bob', hairColour: 'pink', worn: { top: 'tee', bottom: 'none', shoes: 'sneakers' }, colours: { tee: 'navy' } };
    expect(cleanOutfit(old)).toEqual({ ...old, worn: { ...old.worn, dress: 'none', gloves: 'none' }, under: 'none' });
  });
});

describe('a dress', () => {
  // Gloves go with everything, so they are left out here.
  const ids = (outfit: Outfit) => shown(outfit).filter(({ piece }) => !pieces('gloves').includes(piece)).map(({ piece }) => piece.id);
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

  it('goes on without the pants, which can come back under it', () => {
    const on = choose(change({}), 'dress', 'sundress'), both = choose(on, 'bottom', 'pants');
    expect(ids(on)).toEqual(['sundress', 'none', 'sneakers']);
    expect(ids(both)).toEqual(['sundress', 'pants', 'sneakers']);
    // Another pair of shoes, or the same dress again, leaves them on.
    expect(ids(choose(choose(both, 'shoes', 'sandals'), 'dress', 'sundress'))).toEqual(['sundress', 'pants', 'sandals']);
    expect(ids(choose(both, 'bottom', 'none'))).toEqual(['sundress', 'none', 'sneakers']);
  });

  it.each([['tee', 'pants'], ['none', 'none'], ['tee', 'none'], ['none', 'pants']])('gives back top %s and bottom %s when it comes off', (top, bottom) => {
    const before = change({ top, bottom });
    for (const under of ['none', 'pants']) {
      const after = choose(choose(choose(before, 'dress', 'sundress'), 'bottom', under), 'dress', 'none');
      expect(after.worn).toEqual(before.worn);
      expect(ids(after)).toEqual(ids(before));
      expect(ids(choose(after, 'dress', 'sundress'))).toEqual(['sundress', 'none', 'sneakers']);
    }
  });

  it.each(['tee', 'none'])('comes off for the top %s, and her old bottom is back', (top) => {
    const outfit = choose(change({ dress: 'sundress' }), 'top', top);
    expect(outfit.worn).toEqual({ top, dress: 'none', bottom: 'pants', shoes: 'sneakers', gloves: 'none' });
  });

  it('takes a bottom the way it was meant when it was chosen', () => {
    const dress = change({ dress: 'sundress' }), plain = change({ bottom: 'none' });
    expect(choose({ ...dress, worn: { ...dress.worn, bottom: 'none' } }, 'bottom', 'pants', false)).toEqual(dress);
    expect(choose(plain, 'bottom', 'pants', true)).toEqual({ ...plain, under: 'pants' });
  });

  it('leaves the outfit it is given alone', () => {
    const outfit = change({}), copy = structuredClone(outfit);
    for (const slot of SLOTS) for (const { id } of pieces(slot)) choose(outfit, slot, id);
    expect(outfit).toEqual(copy);
  });

  it('is left out when its file is missing, and the rest is as without it', () => {
    const outfit = change({ dress: 'sundress', shoes: 'sandals' }, 'pants');
    expect(ids(without(outfit, () => false))).toEqual(['sundress', 'pants', 'sandals']);
    expect(ids(without(outfit, (p) => p.id === 'sundress'))).toEqual(['tee', 'none', 'pants', 'sandals']);
    expect(ids(without(outfit, (p) => p.id === 'sandals'))).toEqual(['sundress', 'pants', 'none']);
    expect(ids(without(outfit, (p) => !!p.file))).toEqual(['tee', 'none', 'pants', 'none']);
    // She still owns it.
    expect(outfit.worn.dress).toBe('sundress');
  });

  it('is repaired when its data is broken', () => {
    expect(cleanOutfit({ worn: { dress: 'tee' }, under: 'sundress' })).toEqual(defaultOutfit());
    expect(cleanOutfit({ worn: { dress: 'sundress' }, under: 7 })).toEqual(change({ dress: 'sundress' }));
  });
});

describe('pieces that affect each other', () => {
  /** What shows of an outfit, without her bare feet and hands. */
  const show = (top: string, bottom: string, dress = 'none') => {
    const outfit = { ...defaultOutfit(), worn: { top, dress, bottom, shoes: 'none', gloves: 'none' }, under: bottom }, bare = [...pieces('shoes')[0].meshes, ...pieces('gloves')[0].meshes];
    return visible(outfit).filter((n) => !bare.includes(n));
  };
  const strap = (names: string[]) => names.filter((n) => n.startsWith('suspenders'));

  it('leave everything else as it is', () => {
    expect(show('tee', 'pants')).toEqual(['tee', 'tee_lines', 'tee_hem', 'tee_hem_lines', 'skin_arms', 'pants', 'pants_top', 'pants_lines', 'pants_top_lines']);
    expect(show('none', 'none')).toEqual([...pieces('top')[0].meshes, ...pieces('bottom')[0].meshes]);
    expect(show('tee', 'pants', 'sundress')).toEqual(['sundress', 'skin_bare', 'skin_bare_vest', 'lines_shoulders', 'pants', 'pants_top', 'pants_lines', 'pants_top_lines']);
  });

  it('let the shorts take the T-shirt in, and the long pants not', () => {
    expect(show('tee', 'shorts')).toEqual(expect.arrayContaining(['tee', 'tee_tucked', 'tee_tucked_lines']));
    expect(show('tee', 'shorts')).not.toContain('tee_hem');
    expect(show('none', 'shorts')).not.toContain('cami_hem');
    expect(show('tee', 'none')).toContain('tee_hem');
  });

  it('give the suspenders the shape of what they lie on, one at a time', () => {
    for (const top of ['none', 'sports']) expect(strap(show(top, 'shorts')), top).toEqual(['suspenders', 'suspenders_metal']);
    expect(strap(show('tee', 'shorts'))).toEqual(['suspenders_tee', 'suspenders_tee_metal']);
    for (const bottom of ['none', 'pants']) expect(strap(show('sports', bottom))).toEqual([]);
  });

  it('finish the waistband where a short top leaves it bare', () => {
    const edges = (names: string[]) => names.filter((n) => /^(pants|shorts)_top$|_waist$/.test(n));
    expect(edges(show('sports', 'pants'))).toEqual(['pants_waist']);
    expect(edges(show('sports', 'none'))).toEqual(['cream_waist']);
    expect(edges(show('sports', 'shorts'))).toEqual([]);
    for (const top of ['none', 'tee']) expect([...edges(show(top, 'pants')), ...edges(show(top, 'none'))]).toEqual(['pants_top', 'shorts_top']);
  });

  it('hide only meshes they have, and show nothing twice', () => {
    for (const slot of SLOTS) for (const p of pieces(slot)) {
      for (const { hide = [] } of Object.values(p.next ?? {})) for (const name of hide) expect(p.meshes, p.id).toContain(name);
      expect(new Set(meshesOf(p)).size, p.id).toBe(meshesOf(p).length);
    }
  });
});

describe('shorts with pouches', () => {
  const on = choose(defaultOutfit(), 'bottom', 'shorts');

  it('are not on offer under a dress', () => {
    const dress = choose(on, 'dress', 'sundress');
    expect(choices(on, 'bottom').map((p) => p.id)).toContain('shorts');
    expect(choices(dress, 'bottom').map((p) => p.id)).toEqual(['none', 'pants']);
    expect(shown(dress).map(({ piece }) => piece.id)).toEqual(['sundress', 'none', 'sneakers', 'none']);
    expect(choose(dress, 'dress', 'none').worn).toEqual(on.worn);
  });

  it('are taken from under a dress in a broken save', () => {
    expect(cleanOutfit({ worn: { dress: 'sundress', bottom: 'shorts' }, under: 'shorts' })).toMatchObject({ worn: { dress: 'sundress', bottom: 'shorts' }, under: 'none' });
  });

  it('survive being saved, and never go on by themselves', () => {
    const outfit = { ...choose(on, 'top', 'sports'), colours: { sports: 'mint', shorts: 'khaki' } };
    expect(cleanOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual(outfit);
    expect(defaultOutfit().worn).toEqual({ top: 'tee', dress: 'none', bottom: 'pants', shoes: 'sneakers', gloves: 'none' });
  });
});

describe('gloves and boots', () => {
  const on = (worn: Partial<Outfit['worn']>, under = 'none'): Outfit => ({ ...defaultOutfit(), worn: { ...defaultOutfit().worn, ...worn }, under });

  it('go with everything, and stay on when the rest changes', () => {
    const both = on({ shoes: 'boots', gloves: 'gloves' });
    for (const slot of ['top', 'dress', 'bottom'] as const) for (const { id } of pieces(slot)) {
      const after = choose(both, slot, id);
      expect(after.worn, id).toMatchObject({ shoes: 'boots', gloves: 'gloves' });
      expect(cleanOutfit(after), id).toEqual(after);
      for (const other of [...pieces('shoes'), ...pieces('gloves')]) expect(goWith(other, pieces(slot).find((p) => p.id === id)!)).toBe(true);
    }
  });

  it('are not put on by loading an outfit without them or with others', () => {
    expect(defaultOutfit().worn).toMatchObject({ shoes: 'sneakers', gloves: 'none' });
    for (const gloves of [undefined, null, 'boots', 'mittens', 3]) expect(cleanOutfit({ worn: { top: 'sports', bottom: 'shorts', shoes: 'boots', gloves } }).worn).toEqual({ top: 'sports', dress: 'none', bottom: 'shorts', shoes: 'boots', gloves: 'none' });
    expect(cleanOutfit({ worn: { gloves: 'gloves' }, colours: { gloves: 'orange' } })).toEqual(on({ gloves: 'gloves' }));
  });

  it('take the place of the skin under them', () => {
    expect(visible(on({ gloves: 'gloves' }))).toEqual(expect.arrayContaining(['gloves', 'gloves_lines', 'gloves_bands', 'gloves_metal']));
    expect(visible(on({ gloves: 'gloves' }))).not.toContain('skin_hands');
    expect(visible(on({})).filter((n) => /glove|hands/.test(n))).toEqual(['skin_hands']);
    expect(visible(on({ shoes: 'boots', bottom: 'none' })).filter((n) => /^(skin|lines)_(shoes|ankles)$/.test(n))).toEqual([]);
  });

  it('have a slim shaft without socks under long pants, and only there', () => {
    const boots = (o: Outfit) => visible(o).filter((n) => /^boots_/.test(n) && !/^boots_(lines|laces|soles|shine)$/.test(n));
    const whole = ['boots_shaft', 'boots_shaft_lines', 'boots_shaft_laces', 'boots_socks'], slim = ['boots_slim', 'boots_slim_lines', 'boots_slim_laces'];
    for (const o of [on({ shoes: 'boots' }), on({ shoes: 'boots', dress: 'sundress' }, 'pants')]) expect(boots(o)).toEqual(slim);
    for (const o of [on({ shoes: 'boots', bottom: 'none' }), on({ shoes: 'boots', bottom: 'shorts' }), on({ shoes: 'boots', dress: 'sundress' })]) expect(boots(o)).toEqual(whole);
    // Other shoes look the same under them.
    for (const shoes of ['none', 'sneakers', 'sandals']) {
      const feet = (bottom: string) => visible(on({ shoes, bottom })).filter((n) => meshesOf(pieces('shoes').find((p) => p.id === shoes)!).includes(n));
      expect(feet('pants')).toEqual(feet('none'));
    }
  });

  it('are put on by the address of a dev page only when they are named', () => {
    const wear = (list: string) => wearFrom(new URLSearchParams({ wear: list })).worn;
    expect(wear('sports,shorts,boots,gloves:sky')).toEqual({ top: 'sports', dress: 'none', bottom: 'shorts', shoes: 'boots', gloves: 'gloves' });
    expect(wear('sports,shorts,boots').gloves).toBe('none');
    expect(wear('none')).toEqual({ top: 'none', dress: 'none', bottom: 'none', shoes: 'none', gloves: 'none' });
  });
});

describe('two skirts', () => {
  const skirt: Piece = { ...pieces('bottom').at(-1)!, id: 'skirt', name: 'Skirt', skirt: true, trousers: undefined };
  const add = () => pieces('bottom').push(skirt);
  afterEach(() => {
    const at = pieces('bottom').indexOf(skirt);
    if (at >= 0) pieces('bottom').splice(at, 1);
  });

  it('never go together', () => {
    add();
    expect(goWith(skirt, pieces('dress').find((p) => p.skirt)!)).toBe(false);
    // Whatever is chosen, in every order.
    const steps = SLOTS.flatMap((slot) => pieces(slot).map((p) => [slot, p.id] as const));
    for (const a of steps) for (const b of steps) for (const c of steps) {
      const outfit = [a, b, c].reduce((o, [slot, id]) => choose(o, slot, id), defaultOutfit());
      expect(shown(outfit).filter(({ piece }) => piece.skirt).length, `${a} ${b} ${c}`).toBeLessThan(2);
      expect(cleanOutfit(outfit)).toEqual(outfit);
    }
  });

  it('are not on offer together, and the skirt is back after the dress', () => {
    add();
    const before = choose(defaultOutfit(), 'bottom', 'skirt'), on = choose(before, 'dress', 'sundress');
    expect(choices(before, 'bottom')).toContain(skirt);
    expect(choices(on, 'bottom').map((p) => p.id)).toEqual(['none', 'pants']);
    expect(shown(choose(on, 'dress', 'none')).map(({ piece }) => piece.id)).toEqual(['tee', 'none', 'skirt', 'sneakers', 'none']);
  });

  it('are taken apart in a broken save', () => {
    add();
    const outfit = cleanOutfit({ worn: { dress: 'sundress', bottom: 'skirt' }, under: 'skirt' });
    expect(outfit).toMatchObject({ worn: { dress: 'sundress', bottom: 'skirt' }, under: 'none' });
  });
});

describe('the style screen', () => {
  /** The marked buttons of a row. */
  const marked = (outfit: Outfit, tab: StyleTab, row: string, coming?: string) => {
    const html = styleSheet(outfit, tab, coming).split(`id="${row}"`)[1].split('</div>')[0];
    return [...html.matchAll(/data-id="([\w-]+)" aria-pressed="true"/g)].map((m) => m[1]);
  };

  it('marks what she has on', () => {
    const dress = choose(defaultOutfit(), 'dress', 'sundress');
    expect(marked(defaultOutfit(), 'dress', 'pieces')).toEqual(['none']);
    expect(marked(dress, 'dress', 'pieces')).toEqual(['sundress']);
    expect(marked(dress, 'dress', 'colours')).toEqual(['butter']);
    expect(marked(dress, 'bottom', 'pieces')).toEqual(['none']);
    expect(marked(dress, 'top', 'pieces')).toEqual([]);
    expect(styleSheet(dress, 'top')).toContain('She wears a dress instead.');
    expect(marked(defaultOutfit(), 'top', 'colours')).toEqual(['light-grey']);
  });

  it('marks a piece on its way instead, but not its colours yet', () => {
    expect(marked(defaultOutfit(), 'shoes', 'pieces', 'sandals')).toEqual(['sandals']);
    expect(marked(defaultOutfit(), 'shoes', 'colours', 'sandals')).toEqual(['brown']);
    expect(styleSheet(defaultOutfit(), 'shoes', 'sandals').match(/aria-busy/g)).toHaveLength(1);
  });
});
