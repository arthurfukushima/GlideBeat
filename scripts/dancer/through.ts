// Where clothes fail to cover what is under them. With a skirt: legs, shorts, pants or hands on the wrong side of the cloth, a hem in the floor or over her
// hips, shorts that show. Without one (--dress none): skin, tops, waistbands and suspenders that come through each other, and arms and hands in the pouches.
//   node scripts/dancer/through.ts                           all poses and moves in the sundress, for everything she can wear under it
//   node scripts/dancer/through.ts --only kick,spinR         some poses and moves
//   node scripts/dancer/through.ts --under pants --shoes sneakers --gloves gloves --fps 20 --part poses
//   node scripts/dancer/through.ts --dress none --top sports,tee --bottom shorts --shoes none      what several pieces do to each other. Places nobody sees
//     from any side, because something else is in front of them, are only listed with --all. --where adds the deepest place in the units of the model sheet:
//     off the middle, row, to the front
//   node scripts/dancer/through.ts --song hyperglide,mirrorball   real dances, where every move follows another one; --song all for every song
//     She dances the hard map as in Fever and the normal one as before it (--diff hard for one of them). Only what is over the limits below is listed.
//   --every 1   looks at each frame of a move instead of every third       --all   lists what is fine too

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'vite';
import type { Vector3 } from 'three';
import type { SongFile } from '../../src/charts/types.ts';
import type { Seen, Slip } from './live.ts';
import { flag, option, ROOT } from './shared.ts';

/** What a program has to say about its poses and moves: the place of each in the order they are danced in. */
interface Line { at: number; kind: 'poses' | 'moves' | 'songs'; found: boolean; text: string }

const args = process.argv.slice(2);
const dress = option(args, 'dress', 'sundress'), skirt = dress !== 'none', unders = option(args, skirt ? 'under' : 'bottom', skirt ? 'none,pants' : 'shorts').split(',');
const gloves = option(args, 'gloves', 'none'), shoes = option(args, 'shoes', skirt ? 'none,sandals,sneakers' : 'none').split(','), tops = skirt ? ['none'] : option(args, 'top', 'sports,tee,none').split(',');
const only = option(args, 'only', ''), fps = Number(option(args, 'fps', '60')), part = option(args, 'part', 'poses,moves'), all = flag(args, 'all'), every = Number(option(args, 'every', '3')), where = flag(args, 'where');
const songs = option(args, 'song', ''), diffs = option(args, 'diff', 'normal,hard').split(',') as ('normal' | 'hard')[];
/** What may come through in a song: this many metres for this many seconds, twice as much for a moment, and this many square centimetres of her shorts. */
const LIMITS = { deep: 0.0055, time: 0.1, shorts: 5 };

// Several programs at a time look at one outfit. All of them dance all of it, so everything starts from where the one before it ended, but each looks at its share only.
const PROGRAMS = Number(option(args, 'programs', '5')), share = option(args, 'share', '');
if (!share) {
  const own = ['--under', '--bottom', '--shoes', '--top'], rest = process.argv.slice(2).filter((a, k, all) => !own.includes(a) && !own.includes(all[k - 1]));
  const run = async (top: string, under: string, shoe: string, i: number) => {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), ...rest, '--top', top, skirt ? '--under' : '--bottom', under, '--shoes', shoe, '--share', `${i}`], { maxBuffer: 1e8 });
    process.stderr.write(stderr);
    return stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line);
  };
  for (const top of tops) for (const under of unders) for (const shoe of songs && !process.argv.includes('--shoes') ? ['none'] : shoes) {
    const lines = (await Promise.all(Array.from({ length: PROGRAMS }, (_, i) => run(top, under, shoe, i)))).flat().sort((a, b) => a.at - b.at);
    for (const kind of songs ? ['songs'] : ['poses', 'moves'].filter((k) => part.includes(k))) {
      console.log(`${skirt ? dress : top}, ${under}, ${shoe}${gloves === 'none' ? '' : `, ${gloves}`}: ${kind === 'poses' ? 'held poses' : `${kind} at ${fps} frames per second`}`);
      for (const { text } of lines.filter((l) => l.kind === kind && (l.found || all))) console.log(text);
    }
    const found = (kind: string) => lines.filter((l) => l.kind === kind && l.found).length;
    console.log(songs ? `  ${found('songs')} of ${lines.length} moves with too much` : `  ${found('poses')} poses and ${found('moves')} moves with something`);
  }
  process.exit(0);
}

const server = await createServer({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false } });
const { dressed, Layers, Watch } = (await server.ssrLoadModule('/scripts/dancer/live.ts')) as typeof import('./live.ts');
const { POSES } = (await server.ssrLoadModule('/src/dancer/poses.ts')) as typeof import('../../src/dancer/poses.ts'), { MOVES } = (await server.ssrLoadModule('/src/dancer/moves.ts')) as typeof import('../../src/dancer/moves.ts');
/** She never fights in a dress, so blows and their poses, and whatever is in mid-air ("~"), only count without one. */
const blows = Object.keys(MOVES).filter((m) => MOVES[m].blow || MOVES[m].flip), fights = new Set([...blows, ...blows.flatMap((m) => MOVES[m].poses)]);
const pick = (names: string[]) => names.filter((n) => (only ? only.split(',').includes(n) : !skirt || !(fights.has(n) || n.endsWith('~')))), mm = (v: number) => `${(v * 1000).toFixed(0)} mm`;
const WAIST = 0.932, SPB = 0.5;

/** What was found in one frame. */
type Look = { skirt?: Seen; slips: { key: string; depth: number; place?: string }[]; loose?: { most: number; at: Vector3 } };
const place = ({ x, y, z }: Vector3) => [x * 695, 1338 - y * 695, z * 695].map(Math.round).join('/');
/** One line about everything found in some frames. */
function say(at: number, kind: Line['kind'], name: string, seen: Look[], dt: number) {
  const parts = new Map<string, { most: number; frames: number; first: number; place?: string }>(), strict = kind === 'songs';
  seen.forEach((s, i) => s.slips.forEach(({ key, depth, place }) => {
    if (strict && depth <= LIMITS.deep) return;
    const k = parts.get(key) ?? { most: 0, frames: 0, first: i };
    parts.set(key, { most: Math.max(k.most, depth), frames: k.frames + 1, first: k.first, place: depth > k.most ? place : k.place });
  }));
  if (strict) for (const [key, { most, frames }] of parts) if (most <= LIMITS.deep * 2 && frames * dt <= LIMITS.time) parts.delete(key);
  const time = (frames: number) => (dt ? `, ${(frames * dt).toFixed(2)} s` : '');
  const out = [...parts].sort((a, b) => b[1].most - a[1].most).map(([key, { most, frames, first, place }]) => `${key} ${mm(most)}${time(frames)}${dt ? ` from ${(first * dt).toFixed(2)}` : ''}${where && place ? ` at ${place}` : ''}`);
  let more = '';
  const cloth = seen.flatMap((s) => s.skirt ?? []);
  if (cloth.length) {
    const over = Math.max(...cloth.map((s) => s.top)), low = Math.min(...cloth.map((s) => s.low)), long = Math.max(...cloth.map((s) => s.stretch)), short = Math.min(...cloth.map((s) => s.squeeze));
    if (over > 0) out.push(`above her hips by ${mm(over)}${time(cloth.filter((s) => s.top > 0).length)}`);
    if (low < 0) out.push(`${mm(-low)} below the floor${time(cloth.filter((s) => s.low < 0).length)}`);
    const views = ['front', 'side', 'back'].flatMap((v, i) => { const most = Math.max(...cloth.map((s) => s.shorts[i] ?? 0)); return most > (strict ? LIMITS.shorts : 0.5) ? [`${v} ${most.toFixed(0)} cm²${time(cloth.filter((s) => s.shorts[i] > 0.5).length)}`] : []; });
    if (views.length) out.push(`shorts show: ${views.join(', ')}`);
    more = `   (cloth ${short.toFixed(2)} to ${long.toFixed(2)} times its length)`;
  } else {
    const { most, at } = seen.map((s) => s.loose!).reduce((a, b) => (b.most > a.most ? b : a));
    if (most) more = `   (suspenders up to ${mm(most)} further off than at rest at ${place(at)})`;
  }
  const line: Line = { at, kind, found: out.length > 0, text: `  ${name.padEnd(12)}${out.join('; ') || 'nothing'}${all ? more : ''}` };
  console.log(JSON.stringify(line));
}

const { d, outfit } = await dressed({ dress, top: tops[0], under: unders[0], bottom: unders[0], shoes: shoes[0], gloves }), dt = 1 / fps;
const watch = skirt ? new Watch(d, outfit, WAIST) : undefined, layers = skirt ? undefined : new Layers(d, outfit);
function look(): Look {
  if (watch) { const seen = watch.look(true); return { skirt: seen, slips: seen.through.map(({ part, mesh, depth }) => ({ key: `${part} (${mesh})`, depth })) }; }
  const slips = layers!.look().filter(({ seen }: Slip) => seen || all).map(({ part, over, depth, seen, rest }) => ({ place: place(rest), key: `${part} > ${over}${seen ? '' : ' (unseen)'}`, depth }));
  return { slips, loose: { ...layers!.loose } };
}
let t = 1, at = 0;
const mine = () => at++ % PROGRAMS === Number(share);
if (songs) {
  const { SONGS } = (await server.ssrLoadModule('/src/songs/index.ts')) as typeof import('../../src/songs/index.ts');
  for (const { id, bpm } of SONGS.filter((s) => songs === 'all' || songs.split(',').includes(s.id))) for (const diff of diffs) {
    if (!mine()) continue;
    const { notes } = (JSON.parse(readFileSync(join(ROOT, 'public/songs', id, 'chart.json'), 'utf8')) as SongFile).charts[diff]!, spb = 60 / bpm;
    d.relax((t = notes[0].t - 1));
    notes.forEach((n, i) => {
      const seen = [], next = notes[i + 1]?.t ?? n.end + 1.5;
      while (t < n.t) d.update((t += dt), t / spb, dt, 0.6);
      d.trigger(n.move, { t, spb, tier: diff === 'hard' ? 3 : 2, hold: n.end - t, accent: n.accent });
      for (let k = 0; t < next; k++) {
        d.update((t += dt), t / spb, dt, 0.6);
        if (k % every === 0) seen.push(look());
      }
      if (seen.length) say(at + i / 1e4, 'songs', `${id} ${diff} ${n.t.toFixed(2)} s, ${notes[i - 1]?.move ?? 'start'} > ${n.move}: `, seen, dt * every);
    });
  }
} else if (part.includes('poses')) for (const pose of pick(Object.keys(POSES))) {
  d.relax(t);
  d.freeze(pose, t, 0.1);
  for (let k = 0; k < fps * 2; k++) d.update((t += dt), 0.5, dt, 0.3);
  if (mine()) say(at, 'poses', pose, [look()], 0);
}
if (!songs && part.includes('moves')) for (const move of pick(Object.keys(MOVES))) {
  const shown = mine(), seen = [];
  d.relax((t += 1));
  for (let k = 0; k < fps; k++) d.update((t += dt), t / SPB, dt, 0.5);
  d.trigger(move, { t, spb: SPB, tier: 2, hold: 1.5 });
  for (let k = 0; k < fps * 2; k++) {
    d.update((t += dt), t / SPB, dt, 0.5);
    if (shown && k % every === 0) seen.push(look());
  }
  if (shown) say(at, 'moves', move, seen, dt * every);
}
await server.close();
process.exit(0);
