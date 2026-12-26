import { cleanOutfit, defaultOutfit, HAIR_COLOURS, HAIRSTYLES, type Outfit, pieces, type Slot } from '../dancer/wardrobe.ts';

const PLACES: Slot[][] = [['top', 'dress'], ['bottom'], ['shoes'], ['gloves']];

/** Clothes and hair from the address of a dev page.
 *    ?wear=tee:navy,pants,none   top, bottom and shoes; a colour can be left out, and ?wear=none takes everything off
 *    ?wear=sports,shorts,boots,gloves   the same with gloves, which she otherwise goes without
 *    ?wear=sundress:sky,none,sandals   a dress in place of the top, and what she wears under it
 *    ?hair=bob:pink              hairstyle and colour, both can be left out */
export function wearFrom(q: URLSearchParams): Outfit {
  const outfit = defaultOutfit(), list = q.get('wear')?.split(',');
  if (list) PLACES.forEach((slots, i) => {
    if (slots[0] === 'gloves' && !list[i]) return;
    const [id, colour] = (list[i] ?? list[list.length - 1]).split(':');
    const slot = slots.find((s) => pieces(s).some((p) => p.id === id));
    if (!slot) throw new Error(`no "${id}" for ${slots.join(' or ')}`);
    if (slot === 'bottom' && outfit.worn.dress !== 'none') outfit.under = id;
    else outfit.worn[slot] = id;
    if (colour) outfit.colours[id] = colour;
  });
  if (cleanOutfit(outfit).under !== outfit.under) throw new Error(`"${outfit.under}" does not go under "${outfit.worn.dress}"`);
  const [style, dye] = (q.get('hair') ?? '').split(':');
  if (style && !HAIRSTYLES.some((h) => h.id === style)) throw new Error(`no hairstyle "${style}"`);
  if (dye && !HAIR_COLOURS.some((c) => c.id === dye)) throw new Error(`no hair colour "${dye}"`);
  outfit.hair = style || outfit.hair;
  outfit.hairColour = dye || outfit.hairColour;
  return outfit;
}
