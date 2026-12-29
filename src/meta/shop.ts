// What gold buys: hairstyles, hair colours, clothes, and the colours of clothes. Which of them exist is up to src/dancer/wardrobe.ts.
// Saved games store the keys. "None" is always free, and a piece brings one colour along.

import { HAIR_COLOURS, HAIRSTYLES, type Outfit, type Piece, pieces, shown, type Slot, SLOTS, starterOutfit } from '../dancer/wardrobe.ts';

export interface Item {
  key: string;
  /** Tab of the style screen. */
  tab: 'hair' | Slot;
  kind: 'hair' | 'hairColour' | 'piece' | 'colour';
  name: string;
  price: number;
  /** The level that puts it up for sale. */
  level: number;
}

const PRICE = { colour: 120, hairColour: 200 };
/** Level and price of everything she doesn't have at first. */
const HAIR: Record<string, [level: number, price: number]> = { ponytail: [3, 400], braid: [5, 500], twintails: [7, 600], halfup: [11, 700], long: [13, 800] };
const PIECES: Record<string, [level: number, price: number]> = { pants: [2, 300], sandals: [4, 400], sports: [6, 600], sundress: [9, 800], boots: [12, 900] };
/** Colours open three at a time: the first with their piece, the next this many levels later, and so on. */
const ROUND = 2;
const HAIR_ROUND = 7;

const START = starterOutfit();
const free = new Set([`hair:${START.hair}`, `hairColour:${START.hairColour}`, ...SLOTS.map((slot) => `piece:${START.worn[slot]}`)]);
/** The colour that comes with a piece: what she wears at first, or else the model sheet's. */
const included = ({ id, colours }: Piece): string | undefined => START.colours[id] ?? colours[0]?.id;

export const pieceKey = (id: string) => `piece:${id}`;
export const colourKey = (piece: string, id: string) => `colour:${piece}.${id}`;

export const ITEMS: ReadonlyMap<string, Item> = new Map([
  ...HAIRSTYLES.filter(({ id }) => id !== START.hair).map(({ id, name }): Item => ({ key: `hair:${id}`, tab: 'hair', kind: 'hair', name, level: HAIR[id]?.[0] ?? 1, price: HAIR[id]?.[1] ?? 500 })),
  ...HAIR_COLOURS.filter(({ id }) => id !== START.hairColour).map(({ id, name }, i): Item => ({ key: `hairColour:${id}`, tab: 'hair', kind: 'hairColour', name: `${name} hair`, level: 1 + Math.floor(i / 3) * HAIR_ROUND, price: PRICE.hairColour })),
  ...SLOTS.flatMap((slot) => pieces(slot).filter(({ id }) => id !== 'none').flatMap((piece): Item[] => {
    const { id, name } = piece, base = free.has(pieceKey(id)) ? 1 : (PIECES[id]?.[0] ?? 1);
    const extra = piece.colours.filter((c) => c.id !== included(piece));
    return [
      ...(free.has(pieceKey(id)) ? [] : [{ key: pieceKey(id), tab: slot, kind: 'piece' as const, name, level: base, price: PIECES[id]?.[1] ?? 500 }]),
      ...extra.map((c, i): Item => ({ key: colourKey(id, c.id), tab: slot, kind: 'colour', name: `${name} in ${c.name.toLowerCase()}`, level: base + Math.floor(i / 3) * ROUND, price: PRICE.colour })),
    ];
  })),
].map((item) => [item.key, item]));

/** Every key there is to own, for tests. */
export const EVERYTHING = [...ITEMS.keys()];

const PIECE_OF = new Map(SLOTS.flatMap((slot) => pieces(slot).map((p) => [p.id, p])));
type Owned = readonly string[];
export function owns(owned: Owned, key: string): boolean {
  if (key === 'piece:none' || free.has(key) || owned.includes(key)) return true;
  if (!key.startsWith('colour:')) return false;
  const [id, colour] = key.slice(7).split('.'), piece = PIECE_OF.get(id);
  return !!piece && included(piece) === colour && owns(owned, pieceKey(id));
}

/** What she shows that isn't hers yet, and is for sale. */
export function missing(outfit: Outfit, owned: Owned): Item[] {
  const keys = [`hair:${outfit.hair}`, `hairColour:${outfit.hairColour}`, ...shown(outfit).flatMap(({ piece, colour }) => [pieceKey(piece.id), ...(colour ? [colourKey(piece.id, colour.id)] : [])])];
  return keys.filter((key) => !owns(owned, key)).map((key) => ITEMS.get(key)).filter((item) => !!item);
}

/** The outfit without anything that isn't hers. What she had at first takes its place. */
export function wearable(outfit: Outfit, owned: Owned): Outfit {
  const has = (key: string) => owns(owned, key);
  const out: Outfit = {
    hair: has(`hair:${outfit.hair}`) ? outfit.hair : START.hair,
    hairColour: has(`hairColour:${outfit.hairColour}`) ? outfit.hairColour : START.hairColour,
    worn: { ...outfit.worn },
    under: has(pieceKey(outfit.under)) ? outfit.under : 'none',
    colours: Object.fromEntries(Object.entries(outfit.colours).filter(([piece, id]) => has(colourKey(piece, id)))),
  };
  for (const slot of SLOTS) {
    if (!has(pieceKey(out.worn[slot]))) out.worn[slot] = START.worn[slot];
    // Without a choice she would get the model sheet's colour, which may not be hers.
    for (const piece of pieces(slot)) if (START.colours[piece.id]) out.colours[piece.id] ??= START.colours[piece.id];
  }
  return out;
}

/** What goes up for sale on the way from one level to another. */
export const opening = (from: number, to: number) => [...ITEMS.values()].filter(({ level }) => level > from && level <= to);
