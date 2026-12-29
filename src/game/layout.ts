import type { Hands } from '../charts/types.ts';
import type { Mode } from '../core/store.ts';

/** Maps playfield units (0 to 1) to pixels. */
export interface Layout {
  /** The part of the screen that is touched, in CSS pixels. */
  top: number;
  width: number;
  height: number;
  /** Area that note centres can occupy. */
  ox: number;
  oy: number;
  w: number;
  h: number;
  noteR: number;
  /** Touch radius around a note. Never below 44 px. */
  hitR: number;
  mirror: boolean;
  hands: Hands;
}

export function makeLayout(width: number, screenH: number, mirror: boolean, safeBottom = 0, hands: Hands = 1, mode: Mode = 'dance', bossBehind = false): Layout {
  // Two thumbs share the width, so they get more height, smaller notes and narrower margins.
  const duo = hands === 2;
  // A street fight fills the screen, and its lower part is within reach of a thumb. So does a boss battle behind the targets.
  // A dance, or a boss battle that isn't behind them, takes place above the notes.
  const full = mode === 'street' || (mode === 'boss' && bossBehind);
  const top = Math.round(screenH * (full ? 0.4 : mode === 'boss' ? (duo ? 0.45 : 0.5) : duo ? 0.4 : 0.5));
  const height = screenH - top;
  const noteR = duo ? Math.max(29, Math.min(38, width * 0.077)) : Math.max(29, Math.min(40, width * 0.086));
  const mx = noteR + (duo ? 6 : 14);
  const mt = noteR + 34;
  const mb = noteR + 18 + safeBottom;
  return { top, width, height, ox: mx, oy: top + mt, w: width - mx * 2, h: height - mt - mb, noteR, hitR: Math.max(46, noteR * 1.45), mirror, hands };
}

/** The hand that owns a point of a two-handed field. */
export const handAt = (l: Layout, x: number): 0 | 1 => (x < l.width / 2 !== l.mirror ? 0 : 1);

export const toPx = (l: Layout, x: number, y: number): [number, number] => [l.ox + (l.mirror ? 1 - x : x) * l.w, l.oy + y * l.h];
