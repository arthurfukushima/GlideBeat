// Settings and best results, saved on the device.

import type { Difficulty, Hands } from '../charts/types.ts';
import { cleanOutfit, defaultOutfit, type Outfit } from '../dancer/wardrobe.ts';

export type Quality = 'auto' | 'high' | 'medium' | 'low';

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
  settings: Settings;
  best: Record<string, Best>;
  tutorialDone: boolean;
  lastSong: number;
  lastDifficulty: Difficulty;
  hands: Hands;
  /** Her clothes and hair. */
  outfit: Outfit;
}

const KEY = 'glidebeat.v1';
const prefersCalm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS: Save = {
  settings: { music: 0.85, sfx: 0.6, offset: 0, leftHanded: false, noFail: false, reducedFlash: prefersCalm, quality: 'auto' },
  best: {},
  tutorialDone: false,
  lastSong: 0,
  lastDifficulty: 'easy',
  hands: 1,
  outfit: defaultOutfit(),
};

function load(): Save {
  try {
    // `style` is what the first dancer wore. Nothing of that exists any more.
    const { style: _, ...raw } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save> & { style?: unknown };
    return { ...DEFAULTS, ...raw, settings: { ...DEFAULTS.settings, ...raw.settings }, best: raw.best ?? {}, outfit: cleanOutfit(raw.outfit) };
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

export const bestKey = (song: string, d: Difficulty, hands: Hands) => `${song}:${d}${hands === 2 ? ':duo' : ''}`;

/** Stores the result if it beats the old one. Returns true for a new best score. */
export function recordBest(song: string, d: Difficulty, hands: Hands, result: Best) {
  const key = bestKey(song, d, hands);
  const old = save.best[key];
  const better = !old || result.score > old.score;
  save.best[key] = better ? { ...result, fullCombo: result.fullCombo || !!old?.fullCombo } : { ...old, fullCombo: old.fullCombo || result.fullCombo };
  persist();
  return better;
}
