// What the dancer can wear. Plain data: art/dancer builds the shapes, this file says which meshes belong to which piece.
// Saved games store the ids, so don't rename them.

/** Three flat tones, as on the model sheet. */
export interface Colour { id: string; name: string; main: string; dark: string; line: string }
export interface Piece {
  id: string;
  name: string;
  /** Meshes of dancer.glb that show while it is worn. */
  meshes: string[];
  /** How far it stands off her back, in metres. Her hair rests on it. */
  thick?: number;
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

export const WARDROBE = {
  top: [
    { id: 'none', name: 'None', meshes: ['skin_top', 'cami', 'lines_top'], colours: [] },
    {
      id: 'tee', name: 'T-shirt', meshes: ['tee', 'tee_lines'], thick: 0.007,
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
  ],
  bottom: [
    { id: 'none', name: 'None', meshes: ['skin_bottom', 'shorts', 'lines_bottom'], colours: [] },
    {
      id: 'pants', name: 'Pants', meshes: ['pants', 'pants_lines'],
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
  ],
  shoes: [
    { id: 'none', name: 'None', meshes: ['skin_shoes', 'lines_shoes'], colours: [] },
    {
      id: 'sneakers', name: 'Sneakers', meshes: ['sneakers', 'sneakers_lines', 'soles'],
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
  ],
} satisfies Record<string, Piece[]>;

/** Three flat tones were not enough for her hair: its colour, its ends, the valleys of its waves, its inner side, crisp shadows, two kinds of
 *  drawn lines, the light on it, and its contour. */
export interface HairColour { id: string; name: string; main: string; end: string; low: string; under: string; dark: string; line: string; faint: string; shine: string; ink: string }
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
/** The first one is the model sheet's. */
export const HAIR_COLOURS: HairColour[] = [
  { id: 'blonde', name: 'Blonde', main: '#f4e5c3', end: '#e2cfae', low: '#e3cba6', under: '#cdb190', dark: '#dabd97', line: '#7d5c43', faint: '#b8976f', shine: '#fdf6e2', ink: '#4d2b20' },
];

export type Slot = keyof typeof WARDROBE;
export const SLOTS = Object.keys(WARDROBE) as Slot[];
export const pieces = (slot: Slot): Piece[] => WARDROBE[slot];

/** The piece worn in every slot, and the last colour chosen for each piece. */
export interface Outfit { hair: string; hairColour: string; worn: Record<Slot, string>; colours: Record<string, string> }

/** Everything on, in the sheet's colours. */
export const defaultOutfit = (): Outfit => ({ hair: 'long', hairColour: 'blonde', worn: { top: 'tee', bottom: 'pants', shoes: 'sneakers' }, colours: {} });

export const hairOf = (outfit: Outfit) => ({
  style: HAIRSTYLES.find((h) => h.id === outfit.hair) ?? HAIRSTYLES[0],
  colour: HAIR_COLOURS.find((c) => c.id === outfit.hairColour) ?? HAIR_COLOURS[0],
});

/** The piece worn in a slot and its colour, if it has any. */
export function worn(outfit: Outfit, slot: Slot): { piece: Piece; colour?: Colour } {
  const piece = pieces(slot).find((p) => p.id === outfit.worn[slot]) ?? pieces(slot)[0];
  return { piece, colour: piece.colours.find((c) => c.id === outfit.colours[piece.id]) ?? piece.colours[0] };
}
