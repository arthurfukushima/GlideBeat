/** Maps playfield units (0 to 1) to pixels. */
export interface Layout {
  /** Playfield panel, in CSS pixels. */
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
}

export function makeLayout(width: number, screenH: number, mirror: boolean, safeBottom = 0): Layout {
  const top = Math.round(screenH * 0.5);
  const height = screenH - top;
  const noteR = Math.max(29, Math.min(40, width * 0.086));
  const mx = noteR + 14;
  const mt = noteR + 34;
  const mb = noteR + 18 + safeBottom;
  return { top, width, height, ox: mx, oy: top + mt, w: width - mx * 2, h: height - mt - mb, noteR, hitR: Math.max(46, noteR * 1.45), mirror };
}

export const toPx = (l: Layout, x: number, y: number): [number, number] => [l.ox + (l.mirror ? 1 - x : x) * l.w, l.oy + y * l.h];
