// "Beat my score": a run in the address of the game, ?beat=<song>.<mode>.<difficulty>.<score>. Plain rules without DOM.
// Anybody can write an address, so nothing that was read gets any further: only what the game itself knows by that name.

import { DIFFICULTIES, type Difficulty } from '../charts/types.ts';
import type { Mode } from '../core/store.ts';

const KEY = 'beat';
const MODES: readonly Mode[] = ['dance', 'street', 'boss'];
/** More than any song can bring, in points. */
export const MOST = 2_000_000;

export interface Challenge { song: string; mode: Mode; diff: Difficulty; score: number }

/** The address that asks somebody to beat a run. `page` is the address of the game. */
export const challengeLink = (page: string, { song, mode, diff, score }: Challenge) => `${page}?${KEY}=${song}.${mode}.${diff}.${score}`;

/** The challenge in the query of an address. Null if there is none, or anything about it is off. */
export function readChallenge(query: string, songs: readonly string[]): Challenge | null {
  const parts = new URLSearchParams(query).get(KEY)?.split('.');
  if (parts?.length !== 4) return null;
  const song = songs.find((x) => x === parts[0]), mode = MODES.find((x) => x === parts[1]), diff = DIFFICULTIES.find((x) => x === parts[2]), score = Number(parts[3]);
  if (!song || !mode || !diff || !/^\d+$/.test(parts[3]) || score > MOST) return null;
  return { song, mode, diff, score };
}

/** An address without its challenge. The rest of it stays. */
export function withoutChallenge(address: string) {
  const url = new URL(address);
  url.searchParams.delete(KEY);
  return url.href;
}

/** How a run did against the score to beat. As many points as that is no win. */
export const verdict = (score: number, target: number) => {
  const by = target - score, points = Math.abs(by).toLocaleString('en-US');
  return { beaten: by < 0, text: by < 0 ? `Challenge beaten by ${points}` : by ? `${points} short of ${target.toLocaleString('en-US')}` : 'Challenge tied. One more point!' };
};
