// Settings and best results, saved on the device.

import type { Difficulty, Hands } from '../charts/types.ts';
import { cleanOutfit, defaultOutfit, type Outfit, SLOTS, starterOutfit } from '../dancer/wardrobe.ts';

/** What a song is played as: a dance, a fight against the crowd on the street, or one against a boss. */
export type Mode = 'dance' | 'street' | 'boss';
export type Quality = 'auto' | 'high' | 'medium' | 'low';
/** Whether two hands can be picked. The maps and rules for them are still there, and ?hands=2 in the address still plays them. */
export const TWO_HANDS: boolean = false;

export interface Settings {
  music: number;
  sfx: number;
  /** Milliseconds. Positive means the player hears or taps late. */
  offset: number;
  leftHanded: boolean;
  noFail: boolean;
  reducedFlash: boolean;
  quality: Quality;
}

export interface Best {
  score: number;
  accuracy: number;
  rank: string;
  fullCombo: boolean;
}

interface Save {
  /** Which set of defaults the player has been given. Raise it in DEFAULTS when everybody should get the new ones once. */
  defaults: number;
  settings: Settings;
  best: Record<string, Best>;
  tutorialDone: boolean;
  /** Id of the song picked last. */
  lastSong: string;
  lastDifficulty: Difficulty;
  hands: Hands;
  mode: Mode;
  /** The first boss battle, which explains the colours, is behind them. */
  bossMet: boolean;
  /** Her clothes and hair. */
  outfit: Outfit;
}

const KEY = 'glidebeat.v1';
const prefersCalm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS: Save = {
  defaults: 1,
  settings: { music: 0.85, sfx: 0.6, offset: 0, leftHanded: false, noFail: false, reducedFlash: prefersCalm, quality: 'auto' },
  best: {},
  tutorialDone: false,
  lastSong: '',
  lastDifficulty: 'easy',
  hands: 1,
  mode: 'street',
  bossMet: false,
  outfit: starterOutfit(),
};

/** Saves used to keep the place of the last song in the list, which started with eight songs that are gone. */
const OLD_PLACES = ['gold-shoes', 'last-bell', 'corner-store-moon', 'checkerboard-sunday', 'raise-the-roof-off', 'lanterns-on-the-harbor', 'copy-my-move'];
const cleanSong = (last: unknown) => (typeof last === 'number' ? OLD_PLACES[last - 8] : typeof last === 'string' ? last : undefined) ?? '';

/** She still looks the way she used to at first: nobody has changed her clothes or hair. */
function untouched({ hair, hairColour, worn, under, colours }: Outfit) {
  const old = defaultOutfit();
  return hair === old.hair && hairColour === old.hairColour && under === old.under && !Object.keys(colours).length && SLOTS.every((slot) => worn[slot] === old.worn[slot]);
}

/** A complete save from whatever was stored: nothing yet, or data from an older version. */
export function restore(stored: unknown): Save {
  // `style` is what the first dancer wore. Nothing of that exists any more.
  const { style: _, ...raw } = (stored ?? {}) as Partial<Save> & { style?: unknown };
  const save: Save = { ...DEFAULTS, ...raw, settings: { ...DEFAULTS.settings, ...raw.settings }, best: raw.best ?? {}, lastSong: cleanSong(raw.lastSong), outfit: raw.outfit ? cleanOutfit(raw.outfit) : starterOutfit() };
  if ((raw.defaults ?? 0) < DEFAULTS.defaults) {
    // Everybody who played before gets the new defaults once. A look of their own stays.
    const { defaults, mode, hands } = DEFAULTS;
    Object.assign(save, { defaults, mode, hands });
    if (untouched(save.outfit)) save.outfit = starterOutfit();
  }
  if (!TWO_HANDS) save.hands = 1;
  return save;
}

function load(): Save {
  try {
    return restore(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const save: Save = load();

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Private browsing or full storage: keep playing without saving.
  }
}

/** Dances have no word for the mode: they were there first. */
export const bestKey = (song: string, d: Difficulty, hands: Hands, mode: Mode) => `${song}:${d}${hands === 2 ? ':duo' : ''}${mode === 'dance' ? '' : `:${mode}`}`;

/** Stores the result if it beats the old one. Returns true for a new best score. */
export function recordBest(song: string, d: Difficulty, hands: Hands, mode: Mode, result: Best) {
  const key = bestKey(song, d, hands, mode);
  const old = save.best[key];
  const better = !old || result.score > old.score;
  save.best[key] = better ? { ...result, fullCombo: result.fullCombo || !!old?.fullCombo } : { ...old, fullCombo: old.fullCombo || result.fullCombo };
  persist();
  return better;
}
