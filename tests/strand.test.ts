// The physics of her hair, with every chain of every hairstyle in its real shape.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALWAYS, type Chain, chainOf, HAIR_MOVES } from '../src/dancer/hair.ts';
import { Strand } from '../src/dancer/strand.ts';
import { HAIRSTYLES } from '../src/dancer/wardrobe.ts';

/** Where the bones of a hairstyle are at rest. */
function rest(id: string) {
  const b = readFileSync(fileURLToPath(new URL(`../src/dancer/hair/${id}.glb`, import.meta.url)));
  const g = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { nodes: { name: string; translation?: [number, number, number] }[]; skins: { joints: number[] }[] };
  return new Map(g.skins[0].joints.map((i) => [g.nodes[i].name, new THREE.Vector3(...(g.nodes[i].translation ?? [0, 0, 0]))]));
}

const LEVEL = new THREE.Quaternion();
const chains = HAIRSTYLES.flatMap(({ id }) => {
  const bones = rest(id);
  return [...HAIR_MOVES[id], ...ALWAYS].filter((c) => bones.has(`${c.name}0`)).map((chain) => ({ id, name: chain.name, chain, shape: chainOf(chain, bones).shape }));
});

/** Moves the root and reports the end after every frame. */
function run(chain: Chain, shape: THREE.Vector3[], seconds: number, fps: number, move: (t: number) => [number, number], each?: (s: Strand) => void) {
  const s = new Strand(shape, chain), root = new THREE.Vector3(), tips: THREE.Vector3[] = [];
  for (let i = 0; i <= Math.round(seconds * fps); i++) {
    const [x, y] = move(i / fps);
    s.update(root.copy(shape[0]).add(new THREE.Vector3(x, y, 0)), LEVEL, LEVEL, 1 / fps, []);
    each?.(s);
    tips.push(s.pts[s.pts.length - 1].clone());
  }
  return tips;
}
const dancing = (t: number): [number, number] => [0.09 * Math.sin(t * 6.3), 0.05 * Math.abs(Math.sin(t * 6.3))];

describe.each(chains)('$id: $name', ({ chain, shape }) => {
  const end = shape[shape.length - 1];

  it('comes to rest in the shape it was modelled in', () => {
    const tips = run(chain, shape, 8, 60, (t) => (t < 1 ? dancing(t) : [0, 0]));
    expect(tips[tips.length - 1].distanceTo(end)).toBeLessThan(0.002);
  });

  it('keeps its length, apart from the stretch it is allowed', () => {
    const most = 1 + (chain.stretch ?? 0), least = 1 - (chain.stretch ?? 0) / 3;
    let far = 0;
    run(chain, shape, 3, 60, dancing, (s) => s.pts.slice(1).forEach((p, i) => {
      const k = p.distanceTo(s.pts[i]) / s.links[i].length();
      far = Math.max(far, k - most, least - k);
    }));
    expect(far).toBeLessThan(0.001);
  });

  it('moves alike on slow and fast screens', () => {
    const slow = run(chain, shape, 3, 30, dancing), fast = run(chain, shape, 3, 120, dancing);
    const apart = Math.sqrt(slow.reduce((n, p, i) => n + p.distanceToSquared(fast[i * 4]), 0) / slow.length);
    expect(apart).toBeLessThan(0.02);
  });
});

it('gives every hairstyle a movement of its own', () => {
  const main: [string, string][] = [['long', 'hair3_'], ['ponytail', 'pony'], ['twintails', 'twinL'], ['bob', 'bob3_'], ['braid', 'braid'], ['halfup', 'tail']];
  const seen = main.map(([id, name]) => {
    const { chain, shape } = chains.find((c) => c.id === id && c.name === name)!;
    // A step to the side: how long one swing takes, and how long until it hangs still.
    const x = run(chain, shape, 6, 120, (t) => [0.1 * Math.min(1, t / 0.12), 0]).map((p) => p.x - shape[shape.length - 1].x - 0.1);
    const crossings = x.flatMap((v, i) => (i > 14 && v * x[i - 1] < 0 ? [i / 120] : []));
    let last = 0;
    x.forEach((v, i) => { if (Math.abs(v) > 0.01) last = i / 120; });
    return { id, swing: crossings.length > 1 ? 2 * (crossings[1] - crossings[0]) : 9, still: last };
  });
  for (const a of seen) for (const b of seen) if (a.id < b.id) expect(Math.max(Math.abs(Math.log(a.swing / b.swing)), Math.abs(Math.log(a.still / b.still))), `${a.id} and ${b.id}`).toBeGreaterThan(0.12);
});
