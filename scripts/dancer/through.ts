// Where a skirt fails to cover her: legs, shorts, pants or hands on the wrong side of the cloth, a hem in the floor or over her hips, shorts that show.
//   node scripts/dancer/through.ts                           all poses and moves in the sundress, for everything she can wear under it
//   node scripts/dancer/through.ts --only kick,spinR         some poses and moves
//   node scripts/dancer/through.ts --under pants --shoes sneakers --fps 20 --part poses
//   --every 1   looks at each frame of a move instead of every third       --all   lists what is fine too

import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'vite';
import type { Watch } from './live.ts';
import { flag, option, ROOT } from './shared.ts';

const args = process.argv.slice(2);
const dress = option(args, 'dress', 'sundress'), unders = option(args, 'under', 'none,pants').split(','), shoes = option(args, 'shoes', 'none,sandals,sneakers').split(',');
const only = option(args, 'only', ''), fps = Number(option(args, 'fps', '60')), part = option(args, 'part', 'poses,moves'), all = flag(args, 'all'), every = Number(option(args, 'every', '3'));

// Each outfit has a program of its own, a few of them at a time.
if (unders.length * shoes.length > 1) {
  const jobs = unders.flatMap((u) => shoes.map((s) => [u, s])), out: Promise<string>[] = [];
  const free = [1, 2, 3].map(() => Promise.resolve() as Promise<unknown>);
  jobs.forEach(([u, s], i) => {
    const rest = process.argv.slice(2).filter((a, k, all) => !['--under', '--shoes'].includes(a) && !['--under', '--shoes'].includes(all[k - 1]));
    out[i] = free[i % free.length].then(() => promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), ...rest, '--under', u, '--shoes', s], { maxBuffer: 1e8 })).then(({ stdout, stderr }) => stdout + stderr);
    free[i % free.length] = out[i];
  });
  for (const text of out) process.stdout.write(await text);
  process.exit(0);
}

const server = await createServer({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false } });
const { dressed, Watch: Look } = (await server.ssrLoadModule('/scripts/dancer/live.ts')) as typeof import('./live.ts');
const { POSES } = (await server.ssrLoadModule('/src/dancer/poses.ts')) as typeof import('../../src/dancer/poses.ts'), { MOVES } = (await server.ssrLoadModule('/src/dancer/moves.ts')) as typeof import('../../src/dancer/moves.ts');
const pick = (names: string[]) => names.filter((n) => !only || only.split(',').includes(n)), mm = (v: number) => `${(v * 1000).toFixed(0)} mm`;
const WAIST = 0.932, SPB = 0.5;

/** One line about everything found in some frames, or nothing. */
function say(name: string, seen: ReturnType<Watch['look']>[], dt: number) {
  const parts = new Map<string, { most: number; frames: number; first: number }>();
  seen.forEach((s, i) => s.through.forEach(({ part, mesh, depth }) => {
    const key = `${part} (${mesh})`, k = parts.get(key) ?? { most: 0, frames: 0, first: i };
    parts.set(key, { most: Math.max(k.most, depth), frames: k.frames + 1, first: k.first });
  }));
  const time = (frames: number) => (dt ? `, ${(frames * dt).toFixed(2)} s` : '');
  const out = [...parts].sort((a, b) => b[1].most - a[1].most).map(([key, { most, frames, first }]) => `${key} ${mm(most)}${time(frames)}${dt ? ` from ${(first * dt).toFixed(2)}` : ''}`);
  const over = Math.max(...seen.map((s) => s.top)), low = Math.min(...seen.map((s) => s.low)), long = Math.max(...seen.map((s) => s.stretch)), short = Math.min(...seen.map((s) => s.squeeze));
  if (over > 0) out.push(`above her hips by ${mm(over)}${time(seen.filter((s) => s.top > 0).length)}`);
  if (low < 0) out.push(`${mm(-low)} below the floor${time(seen.filter((s) => s.low < 0).length)}`);
  const views = ['front', 'side', 'back'].flatMap((v, i) => { const most = Math.max(...seen.map((s) => s.shorts[i] ?? 0)); return most > 0.5 ? [`${v} ${most.toFixed(0)} cm²${time(seen.filter((s) => s.shorts[i] > 0.5).length)}`] : []; });
  if (views.length) out.push(`shorts show: ${views.join(', ')}`);
  if (out.length || all) console.log(`  ${name.padEnd(12)}${out.join('; ') || 'nothing'}${all ? `   (cloth ${short.toFixed(2)} to ${long.toFixed(2)} times its length)` : ''}`);
  return out.length > 0;
}

for (const under of unders) for (const shoe of shoes) {
  const { d, outfit } = await dressed({ dress, under, shoes: shoe }), watch = new Look(d, outfit, WAIST), dt = 1 / fps;
  let t = 1, poses = 0, moves = 0;
  if (part.includes('poses')) {
    console.log(`${dress}, ${under}, ${shoe}: held poses`);
    for (const pose of pick(Object.keys(POSES))) {
      d.relax(t);
      d.freeze(pose, t, 0.1);
      for (let k = 0; k < fps * 2; k++) d.update((t += dt), 0.5, dt, 0.3);
      if (say(pose, [watch.look(true)], 0)) poses++;
    }
  }
  if (part.includes('moves')) {
    console.log(`${dress}, ${under}, ${shoe}: moves at ${fps} frames per second`);
    for (const move of pick(Object.keys(MOVES))) {
      d.relax((t += 1));
      for (let k = 0; k < fps; k++) d.update((t += dt), t / SPB, dt, 0.5);
      d.trigger(move, { t, spb: SPB, tier: 2, hold: 1.5 });
      const seen = [];
      for (let k = 0; k < fps * 2; k++) {
        d.update((t += dt), t / SPB, dt, 0.5);
        if (k % every === 0) seen.push(watch.look(true));
      }
      if (say(move, seen, dt * every)) moves++;
    }
  }
  console.log(`  ${poses} poses and ${moves} moves with something`);
}
await server.close();
process.exit(0);
