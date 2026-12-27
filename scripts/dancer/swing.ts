// How hair and skirts move, in numbers, for tuning src/dancer/hair.ts and skirt.ts.
//   node scripts/dancer/swing.ts [hairstyle or skirt ...]   every chain: how far its tip gets from its place (typical, most) and how long a swing takes,
//                                                           while she grooves and through all moves; and how often hair is in front of her face
//   node scripts/dancer/swing.ts ponytail --try pony '{"drag":5}' '{"pull":[200,40]}' ...      the groove with other settings of one chain
//   node scripts/dancer/swing.ts sundress --try front '{"drag":3}' ...                         the same for a skirt, all of it

import type { Cloth } from '../../src/dancer/cloth.ts';
import type { Dancer } from '../../src/dancer/dancer.ts';
import type { Chain } from '../../src/dancer/hair.ts';
import type { Strand, StrandOptions } from '../../src/dancer/strand.ts';
import { run } from './shared.ts';

const args = process.argv.slice(2), i = args.indexOf('--try'), [chain, ...tries] = i < 0 ? [''] : args.splice(i).slice(1);
/** The private parts these measurements look at. */
type Swinging = Omit<Strand, 'o' | 'pull'> & { o: StrandOptions; pull: number[] };
export type Inside = Omit<Dancer, 'locks' | 'cloth'> & { locks: { chain: Pick<Chain, 'name'>; strand: Swinging }[]; cloth?: Omit<Cloth, 'chains'> & { chains: { strand: Swinging }[] } };

await run(async (t) => {
  const p = await t.open('only=neutral', 400, 400);
  const lines = await p.evaluate(async ({ styles, chain, tries }) => {
    // Loaded by the dev server.
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Dancer } = await load('/src/dancer/dancer.ts'), { loadClothes, loadDancer, loadHair } = await load('/src/dancer/model.ts'), { MOVES } = await load('/src/dancer/moves.ts');
    const { defaultOutfit, HAIRSTYLES } = await load('/src/dancer/wardrobe.ts'), { SKIRTS } = await load('/src/dancer/skirt.ts');
    const moves = Object.keys(MOVES), out: string[] = [];
    const make = async (id: string): Promise<Inside> => {
      const outfit = defaultOutfit(), hair = id in SKIRTS ? outfit.hair : id;
      if (id in SKIRTS) outfit.worn.dress = id;
      const d = new Dancer(await loadDancer(), await loadHair(hair), HAIRSTYLES.find((h: { id: string }) => h.id === hair));
      d.wear(outfit, await loadClothes(outfit));
      return d;
    };
    const chainsOf = (d: Inside) => {
      const ring = d.cloth?.chains;
      return ring ? ['front', 'side', 'back'].map((name, k) => ({ chain: { name }, strand: ring[(k * ring.length) / 4].strand })) : d.locks.filter((l) => !/^(lock|ahoge)/.test(l.chain.name));
    };
    const measure = (d: Inside, seconds: number, dance: boolean) => {
      const locks = chainsOf(d);
      const { position, quaternion } = d.group, path = locks.map(() => [] as typeof position[]);
      let time = 1, beat = -1, next = 0, covered = 0, frames = 0;
      d.relax(time);
      while (time < 1 + seconds) {
        time += 1 / 60;
        if (Math.floor(time / 0.5) !== beat) {
          beat = Math.floor(time / 0.5);
          if (dance && beat % 2 === 0) d.trigger(moves[next++ % moves.length], { t: time, spb: 0.5, tier: 2, hold: 0.9 });
        }
        d.update(time, time / 0.5, 1 / 60, 0.5);
        const head = d.model.bone('head'), back = head.getWorldQuaternion(quaternion.clone()).invert(), at = head.getWorldPosition(position.clone());
        let hit = false;
        locks.forEach(({ strand }, k) => {
          const last = strand.pts.length - 1;
          if (time > 2) path[k].push(strand.pts[last].clone().sub(strand.goal[last]));
          for (const x of strand.pts) { const v = x.clone().sub(at).applyQuaternion(back); if (v.z > 0.1 && Math.abs(v.x) < 0.08 && v.y > 0 && v.y < 0.2) hit = true; }
        });
        frames++;
        if (hit) covered++;
      }
      return { locks, covered: (100 * covered) / frames, stats: path.map((p) => {
        let turns = 0;
        for (let j = 1; j < p.length; j++) if (p[j].x * p[j - 1].x < 0) turns++;
        const cm = (v: number) => `${(v * 100).toFixed(1).padStart(5)} cm`;
        return `${cm(Math.sqrt(p.reduce((n, v) => n + v.lengthSq(), 0) / p.length))}, most ${cm(Math.max(...p.map((v) => v.length())))}, ${turns ? ((2 * p.length) / 60 / turns).toFixed(2) : '  - '} s`;
      }) };
    };
    for (const id of styles) {
      if (tries.length) for (const set of ['{}', ...tries]) {
        const d = await make(id), o = JSON.parse(set) as Partial<StrandOptions>, l = [...chainsOf(d), ...d.locks].find((x) => x.chain.name === chain);
        if (!l) throw new Error(`${id} has no chain "${chain}": ${[...chainsOf(d), ...d.locks].map((x) => x.chain.name)}`);
        for (const { strand } of d.cloth?.chains ?? [l]) {
          strand.o = { ...strand.o, ...o };
          if (o.pull) strand.pull.forEach((_, k, all) => { all[k] = o.pull![0] + ((o.pull![1] - o.pull![0]) * k) / (all.length - 1); });
        }
        const { stats, locks } = measure(d, 8, false);
        out.push(`${id} ${chain} ${set.padEnd(44)} groove ${stats[locks.findIndex((x) => x.chain.name === chain)]}`);
      } else {
        const groove = measure(await make(id), 8, false), wild = measure(await make(id), 24, true);
        groove.locks.forEach(({ chain, strand }, k) => {
          // Of seven chains round the head one is enough.
          if (/\d_$/.test(chain.name) && !chain.name.endsWith('3_')) return;
          const long = strand.links.reduce((n, x) => n + x.length(), 0) * 100;
          out.push(`${id.padEnd(10)}${chain.name.padEnd(9)}${long.toFixed(0).padStart(3)} cm long   groove ${groove.stats[k]}   moves ${wild.stats[k]}   in her face ${groove.covered.toFixed(0)}% / ${wild.covered.toFixed(0)}%`);
        });
      }
    }
    return out;
  }, { styles: args.length ? args : ['long', 'ponytail', 'twintails', 'bob', 'braid', 'halfup', 'sundress'], chain, tries });
  console.log(lines.join('\n'));
});
