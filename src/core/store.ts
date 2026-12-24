// Settings and best results, saved on the device.

import type { Difficulty, Hands } from '../charts/types.ts';
import { cleanStyle, type DancerStyle, DEFAULT_STYLE } from '../dancer/wardrobe.ts';

/** Who she fights: the crowd on the street, or one boss for the whole song. */
export type Mode = 'street' | 'boss';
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
  mode: Mode;
  /** The first boss battle, which explains the colours, is behind them. */
  bossMet: boolean;
  /** What the fighter wears. */
  style: DancerStyle;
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
  mode: 'boss',
  bossMet: false,
  style: DEFAULT_STYLE,
};

function load(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return { ...DEFAULTS, ...raw, settings: { ...DEFAULTS.settings, ...raw.settings }, best: raw.best ?? {}, style: cleanStyle(raw.style) };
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

export const bestKey = (song: string, d: Difficulty, hands: Hands, mode: Mode) => `${song}:${d}${hands === 2 ? ':duo' : ''}${mode === 'boss' ? ':boss' : ''}`;

/** Stores the result if it beats the old one. Returns true for a new best score. */
export function recordBest(song: string, d: Difficulty, hands: Hands, mode: Mode, result: Best) {
  const key = bestKey(song, d, hands, mode);
  const old = save.best[key];
  const better = !old || result.score > old.score;
  save.best[key] = better ? { ...result, fullCombo: result.fullCombo || !!old?.fullCombo } : { ...old, fullCombo: old.fullCombo || result.fullCombo };
  persist();
  return better;
}
