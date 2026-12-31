// What a run brings in, and what levels are good for. Plain rules without DOM or saved data: every number to tune is up here,
// the prices of clothes are in shop.ts.

import type { Difficulty } from '../charts/types.ts';
import type { Mode } from '../core/store.ts';
import { bonusFor } from './daily.ts';

/** XP and gold. */
type Pay = readonly [xp: number, gold: number];
export const REWARDS = {
  /** For every enemy beaten, or every move hit in a dance. A gold enemy that is swiped the right way drops more. */
  beaten: { xp: 1, gold: 1, goldEnemy: 3 },
  /** For finishing a stage, times the accuracy. */
  clear: { easy: [40, 20], normal: [70, 35], hard: [100, 50] } as Record<Difficulty, Pay>,
  boss: [40, 40] as Pay,
  rank: { SS: [60, 30], S: [45, 23], A: [30, 15], B: [15, 8], C: [5, 3], D: [0, 0] } as Record<string, Pay>,
  fullCombo: [40, 20] as Pay,
  /** The first time a map is finished, or else a new best score on it. */
  first: [50, 25] as Pay,
  best: [20, 10] as Pay,
  /** Gold for every new level. */
  level: 100,
};
/** XP from level 1 to 2, and how much more each further level takes. */
const STEP = { first: 120, more: 80 };

/** The level that opens a song. */
export const SONG_LEVELS: Record<string, number> = {
  'gold-shoes': 1, 'last-bell': 1, 'corner-store-moon': 1,
  'checkerboard-sunday': 2, 'raise-the-roof-off': 3, 'lanterns-on-the-harbor': 4, 'copy-my-move': 5, 'neon-saloon': 6,
  'heartbeat-in-the-machine': 8, 'dance-tyrant-dance': 10, 'lightning-feet': 12, 'hold-the-bridge': 14, 'the-crooked-crown': 16,
};
export const songLevel = (id: string) => SONG_LEVELS[id] ?? 1;

/** XP it takes to get from the start to a level. */
export const xpFor = (level: number) => (level - 1) * STEP.first + (STEP.more * (level - 1) * (level - 2)) / 2;

export interface Standing {
  level: number;
  /** XP collected since that level, and what the next one takes. */
  into: number;
  need: number;
}
export function levelOf(xp: number): Standing {
  let level = 1;
  while (xp >= xpFor(level + 1)) level++;
  return { level, into: xp - xpFor(level), need: xpFor(level + 1) - xpFor(level) };
}

/** Coins that a hit note drops. */
export const coinsFor = (goldEnemy: boolean) => (goldEnemy ? REWARDS.beaten.goldEnemy : REWARDS.beaten.gold);

export interface Run {
  mode: Mode;
  difficulty: Difficulty;
  /** Notes hit, and the coins they dropped. */
  kos: number;
  coins: number;
  accuracy: number;
  rank: string;
  fullCombo: boolean;
  /** Finished, with the boss beaten if there was one. */
  won: boolean;
  record?: 'first' | 'best';
  /** Days in a row, if this run is the one that earns the bonus of today's song. */
  daily?: number;
}
export interface Line { label: string; count?: number; xp: number; gold: number }
export interface Reward { lines: Line[]; xp: number; gold: number }

/** Whoever doesn't make it keeps what the enemies gave. */
export function rewardOf(run: Run): Reward {
  const lines: Line[] = [{ label: { dance: 'Moves hit', street: 'Enemies beaten', boss: 'Blows and blocks' }[run.mode], count: run.kos, xp: run.kos * REWARDS.beaten.xp, gold: run.coins }];
  const add = (label: string, [xp, gold]: Pay, times = 1) => {
    const line = { label, xp: Math.round(xp * times), gold: Math.round(gold * times) };
    if (line.xp || line.gold) lines.push(line);
  };
  if (run.won) {
    add('Stage clear', REWARDS.clear[run.difficulty], run.accuracy);
    if (run.mode === 'boss') add('Boss beaten', REWARDS.boss);
    add(`Rank ${run.rank}`, REWARDS.rank[run.rank]);
    if (run.fullCombo) add('Full combo', REWARDS.fullCombo);
    if (run.record) add(run.record === 'first' ? 'First clear' : 'New best', REWARDS[run.record]);
    if (run.daily) add(`Daily song, day ${run.daily}`, [0, bonusFor(run.daily)]);
  }
  return { lines, xp: lines.reduce((s, l) => s + l.xp, 0), gold: lines.reduce((s, l) => s + l.gold, 0) };
}

export interface Purse { xp: number; gold: number }
/** What a reward does to a purse. */
export interface Growth { before: Purse; after: Purse; from: number; to: number }
export function grow({ xp, gold }: Purse, reward: Purse): Growth {
  const from = levelOf(xp).level, to = levelOf(xp + reward.xp).level;
  return { before: { xp, gold }, after: { xp: xp + reward.xp, gold: gold + reward.gold + (to - from) * REWARDS.level }, from, to };
}
