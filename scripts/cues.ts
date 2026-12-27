// Playable moments of any song: from its score, or from the analysis of its recording.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Cue } from '../src/music/score.ts';
import type { SongDef } from '../src/songs/types.ts';

/** Written by scripts/import-song.ts to music/<id>/analysis.json. */
export interface Analysis {
  bpm: number;
  bars: number;
  /** Where bar 0 starts in the source files, in seconds. */
  start: number;
  /** File in music/<id>/ that holds the full mix. */
  mix: string;
  triplet?: boolean;
  cues: Cue[];
}

export const musicDir = (id: string) => fileURLToPath(new URL(`../music/${id}/`, import.meta.url));

export function readAnalysis(id: string): Analysis {
  const file = `${musicDir(id)}analysis.json`;
  if (!existsSync(file)) throw new Error(`${file} is missing. Run: npm run import-song -- ${id}`);
  return JSON.parse(readFileSync(file, 'utf8')) as Analysis;
}

export function songCues(song: SongDef): Cue[] {
  if (!song.recorded) return song.compose().cues;
  const a = readAnalysis(song.id);
  if (Math.abs(a.bpm - song.bpm) > 1e-6 || a.bars !== song.bars) {
    throw new Error(`${song.id}: the song file says ${song.bpm} BPM and ${song.bars} bars, but the import measured ${a.bpm} and ${a.bars}`);
  }
  if (!!a.triplet !== !!song.triplet) throw new Error(`${song.id}: set triplet to ${!!a.triplet} in the song file, as the import measured`);
  return a.cues;
}
