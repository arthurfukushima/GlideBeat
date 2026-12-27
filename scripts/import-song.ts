// Prepares a recorded song: finds its tempo, bars and playable moments. Needs ffmpeg.
//   npm run import-song -- <song-id> [--bpm 112] [--from-bar 0] [--bars 40] [--downbeat 1] [--force]
//
// Reads music/<song-id>/: one full mix ("full", "mix" or "master" in its name, or the only file)
// and, if there are any, stems with "vocal" and "drum" in their names.
//   --bpm       the tempo you asked for; it is measured exactly from there
//   --from-bar  bar of the recording where the game version starts
//   --bars      length of the game version
//   --downbeat  move the bar lines by this many beats, if they landed on the wrong one
//   --force     accept a recording whose tempo drifts

import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { SR } from '../src/music/dsp.ts';
import { decode, draftSections, findCues, findGrid, mono, type Tracks } from './analyse.ts';
import { type Analysis, musicDir } from './cues.ts';

const MAX_DRIFT_MS = 20;
const MIN_FIT = 0.75;
const DEFAULT_SECONDS = 95;

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: { bpm: { type: 'string' }, 'from-bar': { type: 'string' }, bars: { type: 'string' }, downbeat: { type: 'string' }, force: { type: 'boolean' } },
});
const number = (name: 'bpm' | 'from-bar' | 'bars' | 'downbeat') => {
  if (o[name] === undefined) return undefined;
  const v = Number(o[name]);
  return Number.isFinite(v) ? v : stop(`--${name} needs a number, not "${o[name]}"`);
};
const id = positionals[0] ?? stop('Usage: npm run import-song -- <song-id> [--bpm 112]');
if (!/^[a-z0-9-]+$/.test(id)) stop('Song ids use lowercase letters, digits and dashes');
const dir = musicDir(id);
if (!existsSync(dir)) stop(`Put the downloaded files in ${dir} first`);

const files = readdirSync(dir).filter((f) => /\.(wav|flac|mp3|m4a|mp4|ogg)$/i.test(f));
const find = (re: RegExp) => files.find((f) => re.test(f));
const vocalFile = files.find((f) => /vocal|voice/i.test(f) && !/instrumental|no.?vocal/i.test(f));
const drumFile = find(/drum/i);
const isStem = /vocal|voice|drum|bass|other|instrumental|guitar|piano|stem/i;
const mixFile = find(/full|mix|master/i) ?? (files.length === 1 ? files[0] : files.find((f) => !isStem.test(f))) ?? stop(`No full mix found in ${dir}. Name it full.wav`);
console.log(`mix ${mixFile}   vocals ${vocalFile ?? '-'}   drums ${drumFile ?? '-'}`);
if (!vocalFile || !drumFile) console.log('Without separate vocals and drums, the beat map follows the song less closely.');

const load = (f: string) => mono(decode(dir + f));
const tracks: Tracks = { mix: load(mixFile), vocals: vocalFile ? load(vocalFile) : undefined, drums: drumFile ? load(drumFile) : undefined };
for (const name of ['vocals', 'drums'] as const) {
  const t = tracks[name];
  if (t && Math.abs(t.length - tracks.mix.length) > SR * 0.1) stop(`The ${name} file is ${((t.length - tracks.mix.length) / SR).toFixed(2)} s longer than the mix. Download all files from the same take.`);
}

const grid = findGrid(tracks.drums ?? tracks.mix, tracks.mix, number('bpm'), number('downbeat') ?? 0);
const bar = 240 / grid.bpm;
console.log(`${grid.bpm} BPM   first bar at ${grid.start.toFixed(3)} s   drift ${grid.drift.toFixed(1)} ms   on the grid ${(grid.fit * 100).toFixed(0)}%   swing ${grid.swing.toFixed(2)}${grid.triplet ? '   triplets' : ''}`);
if (grid.downbeat[0] - grid.downbeat[1] < 0.6) console.log('Not sure which beat starts the bar. Listen, and use --downbeat 1, 2 or 3 if it is wrong.');
if ((grid.drift > MAX_DRIFT_MS || grid.fit < MIN_FIT) && !o.force) {
  stop('The tempo is not steady enough, so notes would slip off the beat. Try another take, a different --bpm, or --force.');
}

const fromBar = number('from-bar') ?? 0;
const start = grid.start + fromBar * bar;
const available = Math.floor((tracks.mix.length / SR - start) / bar + 0.02);
const bars = number('bars') ?? Math.min(available, Math.floor(DEFAULT_SECONDS / bar)) - (Math.min(available, Math.floor(DEFAULT_SECONDS / bar)) % 4);
if (!Number.isInteger(bars) || bars < 4 || bars > available) stop(`Pick between 4 and ${available} bars`);

const range = { bpm: grid.bpm, start, bars, swing: grid.swing, triplet: grid.triplet };
const cues = findCues(tracks, range);
const analysis: Analysis = { bpm: grid.bpm, bars, start: Math.round(start * 1e5) / 1e5, mix: mixFile, ...(grid.triplet && { triplet: true }), cues };
writeFileSync(`${dir}analysis.json`, JSON.stringify(analysis));

console.log(`${bars} bars, ${(bars * bar).toFixed(1)} s, ${cues.length} playable moments. Saved ${dir}analysis.json`);
console.log(`\nFor src/songs/ (check the sections against the song):\n\n  recorded: true,\n  bpm: ${grid.bpm},\n  bars: ${bars},\n${grid.triplet ? '  triplet: true,\n' : ''}  sections: [`);
for (const s of draftSections(tracks, range)) {
  console.log(`    { kind: '${s.kind}', bar: ${s.bar}, bars: ${s.bars}, energy: ${s.energy}, palette: ${s.palette} }, // from ${(start + s.bar * bar).toFixed(1)} s in the recording`);
}
console.log('  ],');
