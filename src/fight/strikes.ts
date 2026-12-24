// Which blow answers each note. The blows themselves live in src/dancer/moves.ts.

import type { ChartNote } from '../charts/types.ts';

/** How far a blow reaches in front of the body and how high it lands, in metres. */
export const BLOWS: Record<string, { reach: number; height: number }> = {
  jab: { reach: 0.55, height: 1.2 },
  cross: { reach: 0.57, height: 1.18 },
  hook: { reach: 0.44, height: 1.24 },
  uppercut: { reach: 0.4, height: 1.4 },
  elbowStrike: { reach: 0.4, height: 1.25 },
  knee: { reach: 0.42, height: 0.85 },
  frontKick: { reach: 0.72, height: 0.8 },
  roundhouse: { reach: 0.66, height: 0.98 },
  sweep: { reach: 0.6, height: 0.2 },
  spinKick: { reach: 0.66, height: 0.98 },
  risingBlow: { reach: 0.4, height: 1.45 },
  hammer: { reach: 0.44, height: 0.95 },
  flurry: { reach: 0.55, height: 1.2 },
  combo: { reach: 0.46, height: 1.24 },
  kicks: { reach: 0.6, height: 0.95 },
  split: { reach: 0.52, height: 1.18 },
  splitKick: { reach: 0.68, height: 0.95 },
};

/** Without the letter for the leading side: "jabL" is a "jab". */
export const blowOf = (move: string) => BLOWS[move] ?? BLOWS[move.slice(0, -1)];

const HIGH = ['uppercut', 'hook', 'roundhouse', 'cross'];
const MID = ['jab', 'cross', 'frontKick', 'elbowStrike', 'hook'];
const LOW = ['knee', 'sweep', 'frontKick', 'cross'];
const FLURRIES = ['flurry', 'combo', 'kicks'];
export const FINISHERS = ['roundhouse', 'uppercut', 'frontKick', 'hook'];

/** Steady pseudo-random number from 0 to 1, so a map always plays out the same way. */
export const chance = (i: number, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Picks a blow for every note: high notes get high blows, and none comes twice in a row. */
export function planStrikes(notes: ChartNote[]): string[] {
  let last = '';
  return notes.map((n, i) => {
    // Leading with the other side each time keeps a fast run of blows readable.
    const side = i % 2 ? 'R' : 'L';
    if (n.type === 'flick') {
      const dy = Math.sin(n.dir!);
      last = Math.abs(Math.cos(n.dir!)) > 0.5 ? 'spinKick' : dy < 0 ? 'risingBlow' : 'hammer';
      return last + side;
    }
    const list = n.type === 'slider' ? FLURRIES : n.y < 0.34 ? HIGH : n.y > 0.68 ? LOW : MID;
    let k = Math.floor(chance(i) * list.length);
    if (list[k] === last) k = (k + 1) % list.length;
    last = list[k];
    return last + side;
  });
}
