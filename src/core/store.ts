// Settings and best results, saved on the device.

import type { Difficulty, Hands } from '../charts/types.ts';
import { cleanOutfit, type Outfit, starterOutfit } from '../dancer/wardrobe.ts';
import { type Daily, dayOf, noDaily, paid, pickSong, streakOn } from '../meta/daily.ts';
import { grow, levelOf, type Purse, songLevel } from '../meta/progress.ts';
import { EVERYTHING, missing, wearable } from '../meta/shop.ts';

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
  /** Hits and misses can be felt, on phones that can vibrate (src/core/haptics.ts). */
  vibration: boolean;
  /** A boss battle fills the screen behind the targets, like a street fight. If not, it takes place above them. */
  bossBehind: boolean;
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
  /** Her clothes and hair. Only what is hers. */
  outfit: Outfit;
  /** All XP ever collected, and the gold that is left. */
  xp: number;
  gold: number;
  /** Keys of what was bought (src/meta/shop.ts). */
  owned: string[];
  /** The level up to which new songs and new clothes have been looked at. */
  seen: { songs: number; shop: number };
  /** Today's song and the days in a row (src/meta/daily.ts). */
  daily: Daily;
}

const KEY = 'glidebeat.v1';
const prefersCalm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The settings of a new player. */
export const FACTORY: Settings = { music: 0.85, sfx: 0.6, offset: 0, leftHanded: false, noFail: false, reducedFlash: prefersCalm, vibration: true, bossBehind: true, quality: 'auto' };
const DEFAULTS: Save = {
  defaults: 2,
  settings: FACTORY,
  best: {},
  tutorialDone: false,
  lastSong: '',
  lastDifficulty: 'easy',
  hands: 1,
  mode: 'street',
  bossMet: false,
  outfit: starterOutfit(),
  xp: 0,
  gold: 0,
  owned: [],
  seen: { songs: 1, shop: 1 },
  daily: noDaily(),
};

/** Saves used to keep the place of the last song in the list, which started with eight songs that are gone. */
const OLD_PLACES = ['gold-shoes', 'last-bell', 'corner-store-moon', 'checkerboard-sunday', 'raise-the-roof-off', 'lanterns-on-the-harbor', 'copy-my-move'];
const cleanSong = (last: unknown) => (typeof last === 'number' ? OLD_PLACES[last - 8] : typeof last === 'string' ? last : undefined) ?? '';

const count = (n: unknown, least = 0) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(least, Math.floor(n)) : least);

/** A complete save from whatever was stored: nothing yet, or data from an older version. */
export function restore(stored: unknown): Save {
  // `style` is what the first dancer wore. Nothing of that exists any more.
  const { style: _, ...raw } = (stored ?? {}) as Partial<Save> & { style?: unknown };
  const save: Save = { ...DEFAULTS, ...raw, settings: { ...DEFAULTS.settings, ...raw.settings }, best: raw.best ?? {}, lastSong: cleanSong(raw.lastSong) };
  const had = raw.defaults ?? 0;
  // Everybody who played before gets the new defaults once.
  if (had < 1) Object.assign(save, { mode: DEFAULTS.mode, hands: DEFAULTS.hands });
  // Since there are levels and a shop, everybody starts from nothing, with the first look. Scores stay.
  const { xp, gold, owned, seen, outfit } = had < 2 ? structuredClone(DEFAULTS) : save;
  save.defaults = DEFAULTS.defaults;
  save.xp = count(xp);
  save.gold = count(gold);
  save.owned = Array.isArray(owned) ? EVERYTHING.filter((key) => owned.includes(key)) : [];
  save.seen = { songs: count(seen?.songs, 1), shop: count(seen?.shop, 1) };
  const { day, song, done, streak } = raw.daily ?? noDaily();
  save.daily = { day: count(day), song: typeof song === 'string' ? song : '', done: count(done), streak: count(streak) };
  save.outfit = raw.outfit ? wearable(cleanOutfit(outfit), save.owned) : starterOutfit();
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

/** Adds what a run brought in, and the gold for new levels. `keep` is off for runs that don't count. */
export function earn(reward: Purse, keep = true) {
  const growth = grow(save, reward);
  if (keep) {
    Object.assign(save, growth.after);
    persist();
  }
  return growth;
}

/** Today's song: picked from those the player has open, and then kept for the day. */
export function dailySong(ids: string[], day = dayOf()) {
  const { level } = levelOf(save.xp);
  const next = pickSong(save.daily, day, ids.filter((id) => songLevel(id) <= level));
  if (next !== save.daily) {
    save.daily = next;
    persist();
  }
  return next.song;
}

/** Marks the song of a day as done. Returns the days in a row this makes, or 0 if that day's bonus has been paid. */
export function finishDaily(day: number) {
  if (paid(save.daily, day)) return 0;
  const streak = streakOn(save.daily, day) + 1;
  save.daily = { ...save.daily, done: day, streak };
  persist();
  return streak;
}

/** What she shows that isn't hers: for sale at this level at one price, or not open yet. */
export function bill(outfit: Outfit, level: number) {
  const all = missing(outfit, save.owned), items = all.filter((item) => item.level <= level);
  return { items, locked: all.filter((item) => item.level > level), price: items.reduce((sum, item) => sum + item.price, 0) };
}

/** Pays for all of it that is for sale. False if there is nothing, or not enough gold. */
export function buy(outfit: Outfit, level: number) {
  const { items, price } = bill(outfit, level);
  if (!items.length || price > save.gold) return false;
  save.gold -= price;
  save.owned = [...save.owned, ...items.map(({ key }) => key)];
  save.outfit = wearable(outfit, save.owned);
  persist();
  return true;
}
