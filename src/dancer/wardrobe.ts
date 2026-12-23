// Everything the player can put on the dancer. Plain data: the shapes are built in dancer.ts and head.ts.
// To add an item, add a line here. Saved games store ids, so don't rename them.

export interface Item {
  id: string;
  name: string;
  /** Colours shown on the button. Items without one are shown by name. */
  swatch?: string[];
}
export interface Skin extends Item { color: string; shade: string; lip: string; blush: string; line: string }
export interface Eyes extends Item { iris: [string, string, string] }
export interface HairColor extends Item { root: string; mid: string; tip: string; brow: string }
export interface Cloth extends Item { main: string; trim: string; holo?: boolean }
export interface Shoes extends Item { upper: string; strap: string; sole: string }
export interface Gear extends Item { main: string; cup: string; glow: string }

type P3 = [number, number, number];
/** A springy tail of hair. Positions are relative to the centre of the head. */
export interface Tail { at: P3; dir: P3; seg: number; width: number }
export interface HairStyle extends Item {
  /** Where the hair ends, as an angle from the crown: fringe, locks beside the face, gap at the ears, back of the head. */
  edge: { front: number; lock: number; ear: number; back: number };
  /** How jagged the ends are. */
  spike: number;
  /** Let long hair hang straight down instead of hugging the head. */
  hang?: boolean;
  tails?: Tail[];
  buns?: P3[];
  /** Replacements for tails and buns that would poke through a cap. */
  capTails?: Tail[];
  capBuns?: P3[];
}

/** [position along the limb (0 = shoulder or hip, 1 = elbow or knee, 2 = wrist or ankle), radius] */
export type Profile = [number, number][];
export interface Top extends Item {
  /** Rings from hem to collar: [height above the waist, half width, half depth, forward offset, colour]. */
  body: [number, number, number, number, 'main' | 'trim'][];
  /** Half the angle left open at the front, in radians. */
  open?: number;
  sleeve?: { shape: Profile; to: number; color: 'main' | 'trim'; cuff?: 'main' | 'trim' };
  detail?: 'hood' | 'star';
}
export interface Bottom extends Item { shape: Profile; to: number; stripe?: boolean }

const cloth = (id: string, name: string, main: string, trim: string, holo = false): Cloth => ({ id, name, main, trim, holo, swatch: holo ? ['#9fe0ff', '#b79cff', '#ffa6e0'] : [main, trim] });
const hairColor = (id: string, name: string, root: string, mid: string, tip: string, brow: string): HairColor => ({ id, name, root, mid, tip, brow, swatch: [root, mid, tip] });
const eyes = (id: string, name: string, ...iris: [string, string, string]): Eyes => ({ id, name, iris, swatch: iris });
const skin = (id: string, name: string, color: string, shade: string, lip: string, blush: string, line: string): Skin => ({ id, name, color, shade, lip, blush, line, swatch: [color] });
const shoes = (id: string, name: string, upper: string, strap: string, sole: string): Shoes => ({ id, name, upper, strap, sole, swatch: [upper, strap, sole] });
const gear = (id: string, name: string, main: string, cup: string, glow: string): Gear => ({ id, name, main, cup, glow, swatch: [main, cup, glow] });

/** Mirrors a tail to the other side of the head. */
const both = (t: Tail): Tail[] => [t, { ...t, at: [-t.at[0], t.at[1], t.at[2]], dir: [-t.dir[0], t.dir[1], t.dir[2]] }];
const bothAt = ([x, y, z]: P3): P3[] => [[x, y, z], [-x, y, z]];

const FACE_FRAME = { front: 1.13, lock: 0.95, ear: 0.55, back: 0.55 };
const LOW_TAIL: Tail = { at: [0, -0.045, -0.155], dir: [0, -0.35, -0.94], seg: 0.072, width: 0.8 };

export const WARDROBE = {
  skin: [
    skin('porcelain', 'Porcelain', '#ffe6da', '#ffc6d2', '#e0587c', '255,96,140', '#be545c'),
    skin('peach', 'Peach', '#fbd6c0', '#ffc2c8', '#d9476c', '255,96,140', '#be545c'),
    skin('honey', 'Honey', '#f0bd95', '#ffb5b0', '#cc4460', '246,84,104', '#a84a48'),
    skin('golden', 'Golden', '#dda274', '#ffb0a4', '#bd3d55', '236,76,84', '#8f3f38'),
    skin('amber', 'Amber', '#c08054', '#ffa99c', '#b03a4e', '226,66,70', '#74302a'),
    skin('bronze', 'Bronze', '#9c6140', '#ffa39c', '#c04458', '220,62,66', '#57211e'),
    skin('cocoa', 'Cocoa', '#774630', '#ffa4a4', '#c4405e', '214,60,72', '#3f1615'),
    skin('espresso', 'Espresso', '#573226', '#ffaab0', '#c43e68', '206,58,80', '#2a0d10'),
  ],
  eyes: [
    eyes('violet', 'Violet', '#3b1480', '#8a3df0', '#ff8af0'),
    eyes('ocean', 'Ocean', '#0a2f80', '#2a86f0', '#7ff0ff'),
    eyes('jade', 'Jade', '#0a4a3c', '#1fa870', '#b4ff9a'),
    eyes('hazel', 'Hazel', '#3a1c0c', '#9a5a24', '#ffc06a'),
    eyes('ruby', 'Ruby', '#560a26', '#d82a50', '#ffa078'),
    eyes('silver', 'Silver', '#2c3350', '#8290b8', '#eef4ff'),
  ],
  hair: [
    { id: 'side-pony', name: 'Side pony', edge: FACE_FRAME, spike: 1, tails: [{ at: [0.05, 0.15, -0.115], dir: [0.86, 0.5, -0.32], seg: 0.078, width: 1 }], capTails: [LOW_TAIL] },
    { id: 'high-pony', name: 'High pony', edge: { front: 1.05, lock: 1.05, ear: 0.75, back: 0.4 }, spike: 0.7, tails: [{ at: [0, 0.158, -0.105], dir: [0, 0.62, -0.78], seg: 0.092, width: 0.86 }], capTails: [{ ...LOW_TAIL, seg: 0.086 }] },
    { id: 'twin-tails', name: 'Twin tails', edge: FACE_FRAME, spike: 1, tails: both({ at: [0.128, 0.105, -0.095], dir: [0.88, 0.3, -0.36], seg: 0.08, width: 0.74 }), capTails: both({ at: [0.118, -0.06, -0.1], dir: [0.8, -0.4, -0.44], seg: 0.074, width: 0.66 }) },
    { id: 'bob', name: 'Bob', edge: { front: 1.2, lock: 1.02, ear: 0, back: 0 }, spike: 0.32, hang: true },
    { id: 'crop', name: 'Short crop', edge: { front: 1.02, lock: 0.36, ear: 0.1, back: 0.52 }, spike: 1.25 },
    { id: 'space-buns', name: 'Space buns', edge: FACE_FRAME, spike: 0.8, buns: bothAt([0.105, 0.142, -0.088]), capBuns: bothAt([0.088, -0.062, -0.135]) },
  ] satisfies HairStyle[] as HairStyle[],
  hairColor: [
    hairColor('ultraviolet', 'Ultraviolet', '#7a35e0', '#c868ff', '#ffa3ea', '#5a2390'),
    hairColor('jet', 'Jet black', '#1d1a2e', '#2f2a4c', '#4b4380', '#1c1626'),
    hairColor('espresso', 'Espresso', '#3a2019', '#63382a', '#96583c', '#33190f'),
    hairColor('copper', 'Copper', '#8f3214', '#d4602a', '#ffa35c', '#6e2a14'),
    hairColor('blonde', 'Blonde', '#c98f3c', '#f3cf74', '#fff0bc', '#8a5c22'),
    hairColor('platinum', 'Platinum', '#b9bbd6', '#e6e8f8', '#ffffff', '#77789a'),
    hairColor('cherry', 'Cherry', '#8a0f30', '#dc2850', '#ff7a86', '#5e0c26'),
    hairColor('bubblegum', 'Bubblegum', '#ea4fa2', '#ff8cc8', '#ffd0ea', '#a02c70'),
    hairColor('lagoon', 'Lagoon', '#0c4f9c', '#1fa4dc', '#7dffe6', '#123a72'),
    hairColor('split-mint', 'Mint dip', '#241f3a', '#1f9c86', '#8dffc4', '#1f1a30'),
  ],
  top: [
    {
      id: 'crop-jacket', name: 'Crop jacket', open: 0.62,
      body: [[0.035, 0.128, 0.104, 0, 'trim'], [0.066, 0.13, 0.106, 0, 'trim'], [0.085, 0.158, 0.13, 0, 'main'], [0.16, 0.166, 0.134, 0, 'main'], [0.235, 0.158, 0.118, 0, 'main'], [0.292, 0.118, 0.092, -0.004, 'main'], [0.318, 0.082, 0.078, -0.01, 'trim'], [0.366, 0.086, 0.084, -0.022, 'trim']],
      sleeve: { shape: [[0, 0.036], [0.12, 0.062], [0.4, 0.068], [0.95, 0.056], [1.45, 0.071], [1.78, 0.066], [1.86, 0.04], [2, 0.038]], to: 2, color: 'main', cuff: 'trim' },
    },
    {
      id: 'hoodie', name: 'Hoodie', detail: 'hood',
      body: [[-0.06, 0.138, 0.112, 0, 'trim'], [-0.03, 0.142, 0.115, 0, 'trim'], [-0.012, 0.162, 0.132, 0, 'main'], [0.08, 0.164, 0.134, 0, 'main'], [0.17, 0.164, 0.132, 0, 'main'], [0.235, 0.156, 0.116, 0, 'main'], [0.29, 0.116, 0.09, 0, 'main'], [0.325, 0.07, 0.066, 0, 'main']],
      sleeve: { shape: [[0, 0.04], [0.12, 0.066], [0.5, 0.07], [1, 0.063], [1.5, 0.068], [1.78, 0.062], [1.86, 0.042], [2, 0.04]], to: 2, color: 'main', cuff: 'trim' },
    },
    {
      id: 'bomber', name: 'Bomber', open: 0.42,
      body: [[-0.045, 0.138, 0.112, 0, 'trim'], [-0.012, 0.14, 0.114, 0, 'trim'], [0.008, 0.164, 0.134, 0, 'main'], [0.1, 0.17, 0.138, 0, 'main'], [0.18, 0.166, 0.134, 0, 'main'], [0.24, 0.157, 0.117, 0, 'main'], [0.292, 0.118, 0.092, -0.004, 'main'], [0.315, 0.08, 0.076, -0.008, 'trim'], [0.34, 0.076, 0.074, -0.014, 'trim']],
      sleeve: { shape: [[0, 0.038], [0.12, 0.064], [0.5, 0.065], [1, 0.058], [1.6, 0.06], [1.8, 0.056], [1.86, 0.04], [2, 0.039]], to: 2, color: 'trim', cuff: 'main' },
    },
    {
      id: 'tee', name: 'Star tee', detail: 'star',
      body: [[-0.05, 0.142, 0.115, 0, 'main'], [-0.02, 0.141, 0.114, 0, 'main'], [0.09, 0.138, 0.111, 0, 'main'], [0.18, 0.145, 0.116, 0, 'main'], [0.255, 0.137, 0.098, 0, 'main'], [0.3, 0.096, 0.073, 0, 'main'], [0.316, 0.07, 0.06, 0, 'trim'], [0.328, 0.058, 0.053, 0, 'trim']],
      sleeve: { shape: [[0, 0.038], [0.12, 0.063], [0.62, 0.066]], to: 0.62, color: 'main' },
    },
    {
      id: 'tank', name: 'Track tank',
      body: [[-0.05, 0.138, 0.111, 0, 'trim'], [-0.026, 0.137, 0.11, 0, 'trim'], [0.0, 0.134, 0.108, 0, 'main'], [0.09, 0.128, 0.102, 0, 'main'], [0.18, 0.138, 0.111, 0, 'main'], [0.255, 0.128, 0.094, 0, 'main'], [0.3, 0.092, 0.07, 0, 'main'], [0.316, 0.068, 0.058, 0, 'trim'], [0.334, 0.056, 0.052, 0, 'trim']],
    },
  ] satisfies Top[] as Top[],
  topColor: [
    cloth('holo', 'Holographic', '#ffffff', '#6b5bd0', true),
    cloth('blackout', 'Blackout', '#27243c', '#ff5fc4'),
    cloth('cloud', 'Cloud', '#f4f2ff', '#5a7dff'),
    cloth('cherry', 'Cherry', '#e02c4e', '#fff0f2'),
    cloth('hot-pink', 'Hot pink', '#ff58b4', '#5b2a9c'),
    cloth('cobalt', 'Cobalt', '#2f62f0', '#ffd24d'),
    cloth('lime', 'Lime', '#b6f03c', '#2a2648'),
    cloth('sunset', 'Sunset', '#ff8a3c', '#7a2468'),
  ],
  bottom: [
    { id: 'leggings', name: 'Leggings', to: 2, stripe: true, shape: [[0, 0.05], [0.12, 0.09], [0.5, 0.078], [0.95, 0.058], [1.3, 0.061], [1.8, 0.043], [2, 0.041]] },
    { id: 'baggy', name: 'Baggy pants', to: 2, stripe: true, shape: [[0, 0.056], [0.12, 0.096], [0.5, 0.099], [1, 0.086], [1.5, 0.093], [1.76, 0.086], [1.88, 0.054], [2, 0.052]] },
    { id: 'flares', name: 'Flares', to: 2, stripe: true, shape: [[0, 0.05], [0.12, 0.09], [0.5, 0.079], [0.95, 0.062], [1.25, 0.066], [2, 0.112]] },
    { id: 'shorts', name: 'Shorts', to: 0.76, stripe: true, shape: [[0, 0.056], [0.12, 0.096], [0.76, 0.094]] },
  ] satisfies Bottom[] as Bottom[],
  bottomColor: [
    cloth('midnight', 'Midnight', '#342a68', '#63f3ff'),
    cloth('blackout', 'Blackout', '#22203a', '#ff5fc4'),
    cloth('cloud', 'Cloud', '#ece9ff', '#ff7cc8'),
    cloth('denim', 'Denim', '#3f66b8', '#ffc870'),
    cloth('cherry', 'Cherry', '#c42446', '#ffffff'),
    cloth('hot-pink', 'Hot pink', '#f04ca8', '#fff27a'),
    cloth('olive', 'Olive', '#6a7a3e', '#ff9a4d'),
    cloth('sand', 'Sand', '#d9b98c', '#5a3a7c'),
  ],
  shoes: [
    shoes('neon-ice', 'Neon ice', '#fff4ff', '#ff6fc4', '#8ff6ff'),
    shoes('blackout', 'Blackout', '#2a2742', '#7a6cff', '#ff5fc4'),
    shoes('cherry-pop', 'Cherry pop', '#e8304f', '#ffffff', '#ffe08a'),
    shoes('slime', 'Slime', '#f2fff0', '#2c2a48', '#a6ff4d'),
    shoes('gold-rush', 'Gold rush', '#ffc84a', '#ffffff', '#ff9a4d'),
    shoes('cobalt', 'Cobalt', '#2f62f0', '#ffd24d', '#ffffff'),
    shoes('bubblegum', 'Bubblegum', '#ff8ccc', '#ffffff', '#c79cff'),
    shoes('lavender', 'Lavender', '#c8b4ff', '#5a3ac0', '#7dffd8'),
  ],
  headwear: [
    { id: 'headphones', name: 'Headphones' },
    { id: 'cat-ears', name: 'Cat ears' },
    { id: 'cap', name: 'Cap' },
    { id: 'none', name: 'None' },
  ],
  headwearColor: [
    gear('ice', 'Ice', '#f4f0ff', '#3a2a78', '#6ff5ff'),
    gear('blackout', 'Blackout', '#2a2742', '#17142c', '#ff5fc4'),
    gear('cherry', 'Cherry', '#e02c4e', '#5c1030', '#ffd0a0'),
    gear('hot-pink', 'Hot pink', '#ff6fc0', '#ffffff', '#fff27a'),
    gear('cobalt', 'Cobalt', '#2f62f0', '#14265c', '#ffd24d'),
    gear('lime', 'Lime', '#b6f03c', '#2a2648', '#b6f03c'),
    gear('gold', 'Gold', '#ffc84a', '#6a3a14', '#fff0b0'),
    gear('lavender', 'Lavender', '#c8b4ff', '#5a3ac0', '#7dffd8'),
  ],
  glasses: [
    { id: 'none', name: 'None' },
    { id: 'shades', name: 'Shades' },
    { id: 'round', name: 'Round' },
  ],
} satisfies Record<string, Item[]>;

export type Slot = keyof typeof WARDROBE;
export const SLOTS = Object.keys(WARDROBE) as Slot[];
/** The id worn in every slot. */
export type DancerStyle = Record<Slot, string>;

export const DEFAULT_STYLE: DancerStyle = {
  skin: 'peach', eyes: 'violet', hair: 'side-pony', hairColor: 'ultraviolet', top: 'crop-jacket', topColor: 'holo',
  bottom: 'leggings', bottomColor: 'midnight', shoes: 'neon-ice', headwear: 'headphones', headwearColor: 'ice', glasses: 'none',
};

/** Whether the player may wear an item. Everything is free for now; unlock rules go here. */
export function isUnlocked(_slot: Slot, _id: string) {
  return true;
}

export const hasItem = (slot: Slot, id: unknown) => WARDROBE[slot].some((x) => x.id === id);

/** The item worn in a slot. */
export const worn = <S extends Slot>(style: DancerStyle, slot: S) => (WARDROBE[slot] as Item[]).find((x) => x.id === style[slot]) as (typeof WARDROBE)[S][number];

/** Turns whatever was saved into a complete, wearable style. */
export function cleanStyle(raw: unknown): DancerStyle {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<Slot, unknown>>;
  const out = { ...DEFAULT_STYLE };
  for (const slot of SLOTS) {
    const id = from[slot];
    if (hasItem(slot, id) && isUnlocked(slot, id as string)) out[slot] = id as string;
  }
  return out;
}
