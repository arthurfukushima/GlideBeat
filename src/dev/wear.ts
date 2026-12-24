import { defaultOutfit, HAIR_COLOURS, HAIRSTYLES, type Outfit, pieces, SLOTS } from '../dancer/wardrobe.ts';

/** Clothes and hair from the address of a dev page.
 *    ?wear=tee:navy,pants,none   top, bottom and shoes; a colour can be left out, and ?wear=none takes everything off
 *    ?hair=bob:pink              hairstyle and colour, both can be left out */
export function wearFrom(q: URLSearchParams): Outfit {
  const outfit = defaultOutfit(), list = q.get('wear')?.split(',');
  if (list) SLOTS.forEach((slot, i) => {
    const [id, colour] = (list[i] ?? list[list.length - 1]).split(':');
    if (!pieces(slot).some((p) => p.id === id)) throw new Error(`no "${id}" for ${slot}`);
    outfit.worn[slot] = id;
    if (colour) outfit.colours[id] = colour;
  });
  const [style, dye] = (q.get('hair') ?? '').split(':');
  if (style && !HAIRSTYLES.some((h) => h.id === style)) throw new Error(`no hairstyle "${style}"`);
  if (dye && !HAIR_COLOURS.some((c) => c.id === dye)) throw new Error(`no hair colour "${dye}"`);
  outfit.hair = style || outfit.hair;
  outfit.hairColour = dye || outfit.hairColour;
  return outfit;
}
