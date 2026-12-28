// What the dancer can wear. Plain data: art/dancer builds the shapes, this file says which meshes belong to which piece.
// Saved games store the ids, so don't rename them.

/** Three flat tones, as on the model sheet, and for some pieces a fourth: the flowers of a dress, the soles of sandals, the leather on shorts.
 *  `ink`: contour of dark cloth, on which her brown one would hardly show. */
export interface Colour { id: string; name: string; main: string; dark: string; line: string; accent?: string; ink?: string }
/** What pieces go by when they affect each other. short: leaves her waist bare. loose: a wide top. tucks: takes the end of a top in. long: hangs down over her shoes. */
export type Trait = 'short' | 'loose' | 'tucks' | 'long';
export interface Piece {
  id: string;
  name: string;
  /** Meshes that show while it is worn. */
  meshes: string[];
  is?: Trait[];
  /** What changes about it next to a piece with a trait: which of its meshes go, and which come instead. Those can be in the other piece's file. */
  next?: Partial<Record<Trait, { hide?: string[]; show?: string[] }>>;
  /** They are in a file of its own, src/dancer/clothes/<id>.glb, that is only loaded when she wears it. All others are in dancer.glb. */
  file?: true;
  /** It has a skirt. Two of these never go together. */
  skirt?: true;
  /** Long legs, which need more room under a skirt. */
  trousers?: true;
  /** Pouches at her sides: no skirt goes over them, and her hands keep off them. */
  pouches?: true;
  /** How far it stands off her back, in metres. Her hair rests on it. What several pieces have adds up. */
  thick?: number;
  /** How much further than a T-shirt it stands off her chest, in metres: a braid lies on it. */
  front?: number;
  /** The first one is the model sheet's. Pieces without colours look the way they were modelled. */
  colours: Colour[];
}

/** One tone of a colour: each channel times k. */
const tone = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
/** Shadow and lines follow from the colour unless they are given: the lighter the cloth, the lighter they are, as on the sheet. */
function colour(id: string, name: string, main: string, dark?: string, line?: string): Colour {
  const light = (parseInt(main.slice(1, 3), 16) * 0.3 + parseInt(main.slice(3, 5), 16) * 0.59 + parseInt(main.slice(5, 7), 16) * 0.11) / 255;
  return { id, name, main, dark: dark ?? tone(main, 0.7 + 0.16 * light), line: line ?? tone(main, 0.42 + 0.22 * light) };
}
const flowers = (accent: string, c: Colour, ink?: string): Colour => ({ ...c, accent, ...(ink && { ink }) });
/** Sportswear and its second tone, in the black ink of its sheet. */
const gear = (accent: string, ...c: Parameters<typeof colour>): Colour => ({ ...colour(...c), accent, ink: '#1a1110' });
/** The soles of sandals are a little darker than their straps. */
const sandal = (...c: Parameters<typeof colour>): Colour => ({ ...colour(...c), accent: tone(c[2], 0.87) });

export const WARDROBE = {
  top: [
    { id: 'none', name: 'None', meshes: ['skin_top', 'skin_fold', 'skin_vest', 'cami', 'cami_hem', 'lines_top', 'lines_hem', 'lines_shoulders'], next: { tucks: { hide: ['cami_hem', 'lines_hem'] } }, colours: [] },
    {
      id: 'tee', name: 'T-shirt', meshes: ['tee', 'tee_lines', 'tee_hem', 'tee_hem_lines'], thick: 0.007,
      is: ['loose'], next: { tucks: { hide: ['tee_hem', 'tee_hem_lines'], show: ['tee_tucked', 'tee_tucked_lines'] } },
      colours: [
        colour('light-grey', 'Light grey', '#dcdcd8', '#bebbb9', '#8e8f89'),
        colour('white', 'White', '#f7f5ef'),
        colour('black', 'Black', '#3b3a42'),
        colour('navy', 'Navy', '#38456e'),
        colour('sky', 'Sky blue', '#a3cdea'),
        colour('mint', 'Mint', '#aedfc6'),
        colour('lemon', 'Lemon', '#f5e08a'),
        colour('coral', 'Coral', '#ee8a78'),
        colour('pink', 'Pink', '#f3b4c6'),
        colour('lavender', 'Lavender', '#c6b8e6'),
      ],
    },
    {
      id: 'sports', name: 'Sports top', meshes: ['sports', 'sports_edge', 'sports_lines', 'waist_skin', 'waist_lines', 'skin_top', 'skin_sports', 'lines_shoulders'], file: true, is: ['short'], thick: 0.005, front: 0.008,
      colours: [
        gear('#474643', 'white', 'White', '#f2f0ec', '#cfc3bd', '#8d837d'),
        gear('#f0ede6', 'black', 'Black', '#45444a', '#302e35', '#1d1b20'),
        gear('#3a3b41', 'grey', 'Grey', '#b4b5b8'),
        gear('#f2efe8', 'red', 'Red', '#cd4a44'),
        gear('#2f3a5c', 'sky', 'Sky blue', '#9fcbeb'),
        gear('#f1c64f', 'navy', 'Navy', '#3f4e80'),
        gear('#3d4a45', 'mint', 'Mint', '#a9dec5'),
        gear('#4a4048', 'pink', 'Pink', '#f2aac0'),
        gear('#46433b', 'yellow', 'Yellow', '#f4d766'),
        gear('#3f3a52', 'lavender', 'Lavender', '#c3b3e6'),
      ],
    },
  ],
  /** Takes the place of the top, which stays chosen underneath. */
  dress: [
    { id: 'none', name: 'None', meshes: [], colours: [] },
    {
      id: 'sundress', name: 'Sundress', meshes: ['sundress', 'skin_top', 'skin_fold', 'skin_vest', 'lines_shoulders'], file: true, skirt: true, thick: 0.007, front: 0.012,
      colours: [
        flowers('#f3cd85', colour('butter', 'Butter', '#faecc8', '#e0c298', '#8f6c49')),
        flowers('#b7cbe4', colour('white', 'White', '#fbf8f0')),
        flowers('#8dbde3', colour('sky', 'Sky blue', '#c5e2f4')),
        flowers('#8ccbab', colour('mint', 'Mint', '#cdeedc')),
        flowers('#ee9db2', colour('pink', 'Pink', '#fad5dd')),
        flowers('#ae9adb', colour('lavender', 'Lavender', '#ddd3f2')),
        flowers('#f0a47a', colour('peach', 'Peach', '#fcd8c0')),
        flowers('#f6b1a2', colour('red', 'Red', '#d2524d')),
        // Dark cloth needs more room between its tones than the rule gives it, or bow and folds are lost from afar.
        flowers('#a3b7e6', colour('navy', 'Navy', '#495a90', '#2f3b66', '#1c2446'), '#12131f'),
        flowers('#d0b1ac', colour('black', 'Black', '#54505c', '#36333d', '#1d1b22'), '#0f0d12'),
      ],
    },
  ],
  bottom: [
    { id: 'none', name: 'None', meshes: ['skin_bottom', 'skin_seat', 'lines_legs', 'shorts', 'shorts_top', 'lines_bottom'], next: { short: { hide: ['shorts_top'], show: ['cream_waist'] } }, colours: [] },
    {
      id: 'pants', name: 'Pants', meshes: ['pants', 'pants_top', 'pants_lines', 'pants_top_lines'], trousers: true, is: ['long'],
      next: { short: { hide: ['pants_top', 'pants_top_lines'], show: ['pants_waist', 'pants_waist_lines'] } },
      colours: [
        colour('dark-grey', 'Dark grey', '#6e6e6c', '#58575a', '#3b3835'),
        colour('black', 'Black', '#3f3e45'),
        colour('navy', 'Navy', '#3a4668'),
        colour('denim', 'Denim', '#5b7eae'),
        colour('khaki', 'Khaki', '#c4ab82'),
        colour('olive', 'Olive', '#7b7e54'),
        colour('burgundy', 'Burgundy', '#7e3a48'),
        colour('brown', 'Brown', '#7a5a45'),
        colour('cream', 'Cream', '#ece2cc'),
        colour('light-grey', 'Light grey', '#b9b9b8'),
      ],
    },
    {
      id: 'shorts', name: 'Shorts', file: true, is: ['tucks'], pouches: true, thick: 0.008, front: 0.005,
      meshes: ['short_pants', 'short_pants_lines', 'short_pants_leather', 'short_pants_metal', 'short_pants_shade', 'suspenders', 'suspenders_metal', 'short_pants_skin', 'skin_bottom', 'lines_legs'],
      next: { loose: { hide: ['suspenders', 'suspenders_metal'], show: ['suspenders_tee', 'suspenders_tee_metal'] } },
      colours: [
        gear('#6a5546', 'black', 'Black', '#48453f', '#332e2e', '#1c1614'),
        gear('#8a5f3c', 'denim', 'Denim', '#5b7eae'),
        gear('#6f4a30', 'khaki', 'Khaki', '#bda47c'),
        gear('#5c4534', 'olive', 'Olive', '#74774f'),
        gear('#9a7048', 'cream', 'Cream', '#ece2cc'),
        gear('#4a4244', 'grey', 'Grey', '#a3a4a8'),
        gear('#8f6b47', 'navy', 'Navy', '#37436a'),
        gear('#463833', 'burgundy', 'Burgundy', '#7e3a48'),
        gear('#3d302a', 'brown', 'Brown', '#80604a'),
        gear('#7a5a50', 'pink', 'Pink', '#e5a3b6'),
      ],
    },
  ],
  shoes: [
    { id: 'none', name: 'None', meshes: ['skin_shoes', 'skin_ankles', 'lines_shoes', 'lines_ankles'], colours: [] },
    {
      id: 'sneakers', name: 'Sneakers', meshes: ['sneakers', 'sneakers_lines', 'soles', 'skin_ankles', 'lines_ankles'],
      colours: [
        colour('brown', 'Brown', '#726359', '#554c47', '#3f342d'),
        colour('black', 'Black', '#3f3e45'),
        colour('grey', 'Grey', '#9a9a9c'),
        colour('white', 'White', '#f4f1ea'),
        colour('red', 'Red', '#c94a45'),
        colour('navy', 'Navy', '#3d4a72'),
        colour('teal', 'Teal', '#3f8f90'),
        colour('mustard', 'Mustard', '#d9a83f'),
        colour('pink', 'Pink', '#ee9db4'),
        colour('lilac', 'Lilac', '#b3a2dc'),
      ],
    },
    {
      id: 'sandals', name: 'Sandals', meshes: ['sandals', 'sandals_soles', 'sandals_foot', 'sandals_lines'], file: true,
      colours: [
        sandal('tan', 'Tan', '#d09d75', '#b9815c', '#51250f'),
        sandal('brown', 'Brown', '#85583f'),
        sandal('black', 'Black', '#45414a'),
        sandal('white', 'White', '#f5f0e6'),
        sandal('gold', 'Gold', '#e3c077'),
        sandal('silver', 'Silver', '#c8ccd6'),
        sandal('red', 'Red', '#cb514b'),
        sandal('pink', 'Pink', '#f1acbe'),
        sandal('sky', 'Sky blue', '#9ccae9'),
        sandal('mint', 'Mint', '#a3dcc1'),
      ],
    },
    {
      id: 'boots', name: 'Boots', file: true,
      meshes: ['boots', 'boots_lines', 'boots_laces', 'boots_soles', 'boots_shine', 'boots_shaft', 'boots_shaft_lines', 'boots_shaft_laces', 'boots_socks'],
      next: { long: { hide: ['boots_shaft', 'boots_shaft_lines', 'boots_shaft_laces', 'boots_socks'], show: ['boots_slim', 'boots_slim_lines', 'boots_slim_laces'] } },
      colours: [
        gear('#575150', 'leather', 'Leather', '#62524a', '#4b3d36', '#251914'),
        gear('#8c8a8c', 'black', 'Black', '#45434a'),
        gear('#efe6d4', 'cognac', 'Cognac', '#9c5f3a'),
        gear('#6f4f38', 'sand', 'Sand', '#d3b183'),
        gear('#4b4a4c', 'white', 'White', '#f2ede3'),
        gear('#4c4648', 'red', 'Red', '#b9443f'),
        gear('#e6e1d6', 'navy', 'Navy', '#3f4c78'),
        gear('#c9b48b', 'olive', 'Olive', '#6f7450'),
        gear('#fbf3ee', 'pink', 'Pink', '#eda3b8'),
        gear('#4a4458', 'lilac', 'Lilac', '#b5a5dd'),
      ],
    },
  ],
  gloves: [
    { id: 'none', name: 'None', meshes: ['skin_hands'], colours: [] },
    {
      id: 'gloves', name: 'Gloves', meshes: ['gloves', 'gloves_lines', 'gloves_bands', 'gloves_metal'], file: true,
      colours: [
        gear('#4c4543', 'red', 'Red', '#9a4f47', '#6b3632', '#2a1512'),
        gear('#8c8a8c', 'black', 'Black', '#45434a'),
        gear('#463a34', 'brown', 'Brown', '#8a5c40'),
        gear('#6f4f38', 'sand', 'Sand', '#d3b183'),
        gear('#4b4a4c', 'white', 'White', '#f2ede3'),
        gear('#c6c9d4', 'navy', 'Navy', '#3f4c78'),
        gear('#2f3a5c', 'sky', 'Sky blue', '#9fcbeb'),
        gear('#3d4a45', 'mint', 'Mint', '#a9dec5'),
        gear('#4a4048', 'pink', 'Pink', '#eda3b8'),
        gear('#4a4458', 'lavender', 'Lavender', '#b9a9e0'),
      ],
    },
  ],
} satisfies Record<string, Piece[]>;

/** Three flat tones were not enough for her hair: its colour, its ends, the valleys of its waves, its inner side, crisp shadows, two kinds of
 *  drawn lines, the light on it, and its contour. The eyebrows have three of their own: the hairs, the line below and the line on top. */
export interface HairColour {
  id: string; name: string;
  main: string; end: string; low: string; under: string; dark: string; line: string; faint: string; shine: string; ink: string;
  brow: [string, string, string];
}
export interface Hairstyle {
  /** Also the name of its file in src/dancer/hair. */
  id: string;
  name: string;
  /** How its shadows are stored: gradients, or shapes with an edge (materials.ts). */
  shadows: 'soft' | 'crisp';
}
export const HAIRSTYLES: Hairstyle[] = [
  { id: 'long', name: 'Long hair', shadows: 'soft' },
  { id: 'ponytail', name: 'High ponytail', shadows: 'crisp' },
  { id: 'twintails', name: 'Twin tails', shadows: 'crisp' },
  { id: 'bob', name: 'Short bob', shadows: 'crisp' },
  { id: 'braid', name: 'Side braid', shadows: 'crisp' },
  { id: 'halfup', name: 'Half-up', shadows: 'crisp' },
];
/** For every hairstyle. The first one is the model sheet's; the others keep its steps between the tones. */
export const HAIR_COLOURS: HairColour[] = [
  { id: 'blonde', name: 'Blonde', main: '#f4e5c3', end: '#e2cfae', low: '#e3cba6', under: '#cdb190', dark: '#dabd97', line: '#7d5c43', faint: '#b8976f', shine: '#fdf6e2', ink: '#4d2b20', brow: ['#d6bd8e', '#8d6a50', '#6b4736'] },
  { id: 'caramel', name: 'Caramel', main: '#dba46c', end: '#c98f58', low: '#c58a53', under: '#9f6b40', dark: '#ba7e4a', line: '#6b4027', faint: '#a06c40', shine: '#f5d6ab', ink: '#40220f', brow: ['#b9834f', '#80502f', '#5d3820'] },
  { id: 'brown', name: 'Brown', main: '#8d6048', end: '#7c523c', low: '#784e39', under: '#573729', dark: '#6d4533', line: '#3a2219', faint: '#5b392a', shine: '#c79b7c', ink: '#2c1811', brow: ['#74503d', '#4f3225', '#38221a'] },
  { id: 'black', name: 'Black', main: '#45414e', end: '#3b3743', low: '#37333f', under: '#28252e', dark: '#302c37', line: '#18161d', faint: '#28252e', shine: '#86819a', ink: '#141118', brow: ['#4a4552', '#312d38', '#201d25'] },
  { id: 'copper', name: 'Copper', main: '#d96f43', end: '#c45e36', low: '#c05b34', under: '#934126', dark: '#b2512f', line: '#602717', faint: '#994527', shine: '#f8b288', ink: '#3f190e', brow: ['#b85d38', '#7f3a21', '#5c2817'] },
  { id: 'silver', name: 'Silver', main: '#dfe1e8', end: '#cbced8', low: '#c6c9d5', under: '#a7abb9', dark: '#b8bcca', line: '#626577', faint: '#969aaa', shine: '#fbfcff', ink: '#363543', brow: ['#b9bcc8', '#7b7e8e', '#5b5d6d'] },
  { id: 'pink', name: 'Pink', main: '#f7b6cb', end: '#eba0b9', low: '#e899b4', under: '#cb7a98', dark: '#dd89a7', line: '#8b425e', faint: '#c27291', shine: '#ffe6ee', ink: '#53233a', brow: ['#e092ac', '#a75a76', '#80415a'] },
  { id: 'sky', name: 'Sky blue', main: '#a8d5f1', end: '#91c2e4', low: '#8abbdf', under: '#6997bf', dark: '#79abd2', line: '#386189', faint: '#6494be', shine: '#e8f7ff', ink: '#22395a', brow: ['#85b4d8', '#4f7ca5', '#375c82'] },
  { id: 'lilac', name: 'Lilac', main: '#d0c0ee', end: '#bdabe2', low: '#b8a5dd', under: '#9683bf', dark: '#a794d0', line: '#5b4887', faint: '#907cb9', shine: '#f3ecff', ink: '#352a56', brow: ['#b09edb', '#7864a5', '#584680'] },
  { id: 'mint', name: 'Mint', main: '#b5e8d2', end: '#9ed8bf', low: '#97d1b8', under: '#71ab92', dark: '#85c1a7', line: '#3d705c', faint: '#6da78e', shine: '#ecfff6', ink: '#1f4537', brow: ['#90c9ae', '#568d76', '#3c6a57'] },
];

export type Slot = keyof typeof WARDROBE;
export const SLOTS = Object.keys(WARDROBE) as Slot[];
export const pieces = (slot: Slot): Piece[] => WARDROBE[slot];

/** The piece chosen in every slot, and the last colour chosen for each piece. `under`: the bottom she wears under a dress. It is kept apart from
 *  the one she wears without, and so is the top, so all of that is back when the dress comes off. */
export interface Outfit { hair: string; hairColour: string; worn: Record<Slot, string>; under: string; colours: Record<string, string> }

/** The model sheet's look: T-shirt, pants and sneakers in its colours. Broken data falls back to it. New players start in another one, see below. */
export const defaultOutfit = (): Outfit => ({ hair: 'long', hairColour: 'blonde', worn: { top: 'tee', dress: 'none', bottom: 'pants', shoes: 'sneakers', gloves: 'none' }, under: 'none', colours: {} });

/** What she wears the first time somebody plays. */
export const starterOutfit = (): Outfit => ({
  hair: 'bob', hairColour: 'black', worn: { top: 'tee', dress: 'none', bottom: 'shorts', shoes: 'sneakers', gloves: 'gloves' }, under: 'none',
  colours: { tee: 'lemon', shorts: 'denim', gloves: 'black' },
});

/** Whether two pieces can be worn together. */
export const goWith = (a: Piece, b: Piece) => ![[a, b], [b, a]].some(([x, y]) => x.skirt && (y.skirt || y.pouches));

/** An outfit from saved data. Keeps what still exists; anything missing or broken goes back to the sheet's look. */
export function cleanOutfit(raw: unknown): Outfit {
  const from = (raw && typeof raw === 'object' ? raw : {}) as { [K in keyof Outfit]?: unknown };
  const out = defaultOutfit();
  const has = (list: { id: string }[], id: unknown): id is string => list.some((x) => x.id === id);
  const at = (o: unknown, key: string) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[key] : undefined);
  if (has(HAIRSTYLES, from.hair)) out.hair = from.hair;
  if (has(HAIR_COLOURS, from.hairColour)) out.hairColour = from.hairColour;
  for (const slot of SLOTS) {
    const piece = at(from.worn, slot);
    if (has(pieces(slot), piece)) out.worn[slot] = piece;
    for (const { id, colours } of pieces(slot)) {
      const colour = at(from.colours, id);
      if (has(colours, colour)) out.colours[id] = colour;
    }
  }
  if (has(pieces('bottom'), from.under)) out.under = from.under;
  return fit(out);
}

export const hairOf = (outfit: Outfit) => ({
  style: HAIRSTYLES.find((h) => h.id === outfit.hair) ?? HAIRSTYLES[0],
  colour: HAIR_COLOURS.find((c) => c.id === outfit.hairColour) ?? HAIR_COLOURS[0],
});

export interface Worn { piece: Piece; colour?: Colour }
/** The piece chosen in a slot and its colour, if it has any. For bottoms that is the one under the dress while she has a dress on. */
export function worn(outfit: Outfit, slot: Slot): Worn {
  const id = slot === 'bottom' && inDress(outfit) ? outfit.under : outfit.worn[slot];
  const piece = pieces(slot).find((p) => p.id === id) ?? pieces(slot)[0];
  return { piece, colour: piece.colours.find((c) => c.id === outfit.colours[piece.id]) ?? piece.colours[0] };
}
export const inDress = (outfit: Outfit) => outfit.worn.dress !== 'none';
/** A dress takes the place of the top. */
export const hidden = (outfit: Outfit, slot: Slot) => slot === 'top' && inDress(outfit);

/** What she really has on. */
export const shown = (outfit: Outfit): Worn[] => SLOTS.filter((slot) => !hidden(outfit, slot)).map((slot) => worn(outfit, slot));

/** Every mesh a piece can show, whatever else she wears. */
export const meshesOf = ({ meshes, next = {} }: Piece) => [...meshes, ...Object.values(next).flatMap(({ show = [] }) => show)];

/** The meshes that show of an outfit. Everything that draws her or asks what she has on goes by this. */
export function visible(outfit: Outfit): string[] {
  const now = shown(outfit).map(({ piece }) => piece);
  return [...new Set(now.flatMap((piece) => {
    const changes = now.flatMap(({ is = [] }) => is.map((trait) => piece.next?.[trait] ?? {})), hide = changes.flatMap((c) => c.hide ?? []);
    return [...piece.meshes, ...changes.flatMap((c) => c.show ?? [])].filter((name) => !hide.includes(name));
  }))];
}

/** What a slot has for her now: under a dress nothing that has a skirt or pouches. */
export const choices = (outfit: Outfit, slot: Slot) => pieces(slot).filter((p) => slot !== 'bottom' || !inDress(outfit) || goWith(worn(outfit, 'dress').piece, p));

function put(outfit: Outfit, slot: Slot, id: string, under = inDress(outfit)) {
  if (slot === 'bottom' && under) outfit.under = id;
  else outfit.worn[slot] = id;
}

/** Takes off what doesn't go with something else she has on. `first` stays. */
function fit(outfit: Outfit, first?: Slot) {
  for (const slot of [...(first ? [first] : []), ...SLOTS]) for (const other of SLOTS) {
    if (slot === other || hidden(outfit, slot) || hidden(outfit, other)) continue;
    if (!goWith(worn(outfit, slot).piece, worn(outfit, other).piece)) put(outfit, other, 'none');
  }
  return outfit;
}

/** The outfit after she chose a piece. A dress goes on without anything under it, and a top instead of a dress.
 *  `under`: whether a bottom is meant for under the dress, if she chose it a while ago. */
export function choose(outfit: Outfit, slot: Slot, id: string, under = inDress(outfit)): Outfit {
  const out = { ...outfit, worn: { ...outfit.worn } };
  if (slot === 'dress' && !inDress(outfit)) out.under = 'none';
  if (slot === 'top') out.worn.dress = 'none';
  put(out, slot, id, under);
  return fit(out, slot);
}

/** The outfit without pieces that are not there, because their files could not be loaded. */
export const without = (outfit: Outfit, missing: (piece: Piece) => boolean) => SLOTS.reduce((o, slot) => (missing(worn(o, slot).piece) ? choose(o, slot, 'none') : o), outfit);
