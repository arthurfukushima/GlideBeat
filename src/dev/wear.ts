import { defaultOutfit, type Outfit, pieces, SLOTS } from '../dancer/wardrobe.ts';

/** Clothes from the address of a dev page: ?wear=tee:navy,pants,none for top, bottom and shoes. A colour can be left out; ?wear=none takes everything off. */
export function wearFrom(q: URLSearchParams): Outfit {
  const outfit = defaultOutfit(), list = q.get('wear')?.split(',');
  if (list) SLOTS.forEach((slot, i) => {
    const [id, colour] = (list[i] ?? list[list.length - 1]).split(':');
    if (!pieces(slot).some((p) => p.id === id)) throw new Error(`no "${id}" for ${slot}`);
    outfit.worn[slot] = id;
    if (colour) outfit.colours[id] = colour;
  });
  return outfit;
}
