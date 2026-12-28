// Which blow answers each note. The blows themselves live in src/dancer/moves.ts.

import type { ChartNote } from '../charts/types.ts';

/** What a blow does to whoever it meets, and to the air around it. */
export type Style = 'punch' | 'thrust' | 'slash' | 'launch' | 'slam' | 'sweep';
/** How far a blow reaches in front of the body and how high it lands, in metres. */
export const BLOWS: Record<string, { reach: number; height: number; style: Style }> = {
  jab: { reach: 0.55, height: 1.2, style: 'punch' },
  cross: { reach: 0.57, height: 1.18, style: 'punch' },
  hook: { reach: 0.44, height: 1.24, style: 'punch' },
  uppercut: { reach: 0.4, height: 1.4, style: 'launch' },
  elbowStrike: { reach: 0.4, height: 1.25, style: 'punch' },
  backfist: { reach: 0.52, height: 1.24, style: 'slash' },
  doublePalm: { reach: 0.52, height: 1.12, style: 'thrust' },
  knee: { reach: 0.42, height: 0.85, style: 'thrust' },
  frontKick: { reach: 0.72, height: 0.8, style: 'thrust' },
  pushKick: { reach: 0.78, height: 0.88, style: 'thrust' },
  roundhouse: { reach: 0.66, height: 0.98, style: 'slash' },
  highKick: { reach: 0.6, height: 1.3, style: 'slash' },
  axeKick: { reach: 0.68, height: 1, style: 'slam' },
  flashKick: { reach: 0.5, height: 1.3, style: 'launch' },
  sweep: { reach: 0.6, height: 0.2, style: 'sweep' },
  spinKick: { reach: 0.66, height: 0.98, style: 'slash' },
  risingBlow: { reach: 0.4, height: 1.45, style: 'launch' },
  hammer: { reach: 0.44, height: 0.95, style: 'slam' },
  flurry: { reach: 0.55, height: 1.2, style: 'punch' },
  combo: { reach: 0.46, height: 1.24, style: 'punch' },
  kicks: { reach: 0.6, height: 0.95, style: 'thrust' },
  split: { reach: 0.52, height: 1.18, style: 'punch' },
  splitKick: { reach: 0.68, height: 0.95, style: 'thrust' },
  lungeKick: { reach: 0.72, height: 0.85, style: 'thrust' },
  flyingKnee: { reach: 0.46, height: 1, style: 'thrust' },
  flyingPunch: { reach: 0.6, height: 1.22, style: 'punch' },
  flyingKick: { reach: 0.74, height: 1.05, style: 'thrust' },
  slideKick: { reach: 0.66, height: 0.3, style: 'sweep' },
  divePunch: { reach: 0.52, height: 1, style: 'slam' },
  backKick: { reach: 0.68, height: 0.95, style: 'thrust' },
  whirlKick: { reach: 0.74, height: 1.1, style: 'slash' },
};

/** Without the letter for the leading side: "jabL" is a "jab". */
export const blowOf = (move: string) => BLOWS[move] ?? BLOWS[move.slice(0, -1)];

const HIGH = ['uppercut', 'hook', 'roundhouse', 'cross', 'highKick', 'backfist'];
const MID = ['jab', 'cross', 'frontKick', 'elbowStrike', 'hook', 'pushKick', 'doublePalm', 'backfist'];
const LOW = ['knee', 'sweep', 'frontKick', 'cross'];
export const FLURRIES = ['flurry', 'combo', 'kicks'];
export const FINISHERS = ['roundhouse', 'uppercut', 'frontKick', 'hook'];
/** Special blows: at the end of a ribbon, when a combo reaches a milestone, and for the last enemy. */
export const FINALES = ['flashKick', 'axeKick', 'doublePalm', 'whirlKick'];
/** Blows that carry her to an enemy: a step away, across the stage, or behind her back. */
const STEP = ['lungeKick', 'flyingKnee', 'flyingPunch'];
const FAR = ['flyingKick', 'slideKick', 'divePunch'];
const BEHIND = ['backKick', 'spinKick'];
const FEVER = ['whirlKick', 'flyingKnee', 'divePunch', 'spinKick', 'flyingPunch', 'flyingKick', 'axeKick', 'backfist'];
/** Metres to an enemy from which she has to leap a step, and across the stage. */
export const NEAR = 1.05;
const LONG = 1.9;

/** Steady pseudo-random number from 0 to 1, so a map always plays out the same way. */
export const chance = (i: number, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function pick(list: string[], i: number, last: string) {
  const k = Math.floor(chance(i) * list.length);
  return list[k] === last ? list[(k + 1) % list.length] : list[k];
}

/** The blow she really uses, which depends on where the enemy turns out to be. `last` is her previous one. */
export function strikeFor(planned: string, i: number, last: string, o: { away: number; behind: boolean; fever: boolean }) {
  const base = planned.slice(0, -1);
  const list = o.fever ? FEVER : o.behind ? BEHIND : o.away > LONG ? FAR : o.away > NEAR ? STEP : null;
  if (list) return pick(list, i, last) + planned.slice(-1);
  return base === last && !FLURRIES.includes(base) ? pick(MID, i, last) + planned.slice(-1) : planned;
}

/** Plans a blow for every note: high notes get high blows, and none comes twice in a row. */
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
    last = pick(list, i, last);
    return last + side;
  });
}
