// Clothes that lie on each other as she wears them: her model files and poses, without a browser.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { dressed, Layers, read } from '../scripts/dancer/live.ts';
import type { Dancer } from '../src/dancer/dancer.ts';
import { POUCH, type Pouches } from '../src/dancer/pouches.ts';

vi.setConfig({ testTimeout: 60000 });

/** She holds a pose until everything has settled. */
function hold(d: Dancer, pose: string) {
  let t = 1;
  d.relax(t);
  d.freeze(pose, t, 0.1);
  for (let k = 0; k < 120; k++) d.update((t += 1 / 60), 0.5, 1 / 60, 0.3);
}

describe('the pouches', () => {
  it('are where the code that keeps her hands off them expects them', async () => {
    const { d } = await dressed({ top: 'sports', bottom: 'shorts' }), { geometry: g, bones } = d.model.meshes.get('short_pants_leather')!, { position, skinIndex, skinWeight } = g.attributes;
    const bone = bones.indexOf('pouchR'), at = d.model.rest.get('pouchR')!, { at: [x, y, z], out: [ox, oy], half } = POUCH;
    const reach = [0, 0, 0];
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== bone || skinWeight.getX(i) < 0.99) continue;
      const p = new THREE.Vector3().fromBufferAttribute(position, i).sub(at), [a, b] = [p.x - x, p.y - y];
      [a * ox + b * oy, b * ox - a * oy, p.z - z].forEach((v, k) => { reach[k] = Math.max(reach[k], Math.abs(v)); });
    }
    reach.forEach((v, k) => expect(Math.abs(v - half[k]), `side ${k}`).toBeLessThan(0.006));
  });

  it('keep hands on her hips out, which otherwise go into them', async () => {
    const { d, outfit } = await dressed({ top: 'sports', bottom: 'shorts' }), layers = new Layers(d, outfit), pouches = (d as unknown as { pouches: Pouches }).pouches;
    const hands = () => layers.look().filter(({ part, over }) => over === 'pouch' && /^(arm|hand)/.test(part)).map(({ depth }) => depth);
    for (const pose of ['shoulder', 'hipPop', 'hipPopR']) { hold(d, pose); expect(hands(), pose).toEqual([]); }
    const outside = vi.spyOn(pouches, 'outside').mockReturnValue(false);
    hold(d, 'shoulder');
    expect(Math.max(...hands())).toBeGreaterThan(0.008);
    outside.mockRestore();
  });

  it('keep hands in gloves out too, which are thicker', async () => {
    const { d, outfit } = await dressed({ top: 'sports', bottom: 'shorts', gloves: 'gloves' }), layers = new Layers(d, outfit);
    for (const pose of ['shoulder', 'shoulderR', 'hipPop', 'hipPopR']) {
      hold(d, pose);
      expect(layers.look().filter(({ part, over, depth }) => over === 'pouch' && /^(arm|hand)/.test(part) && depth > 0.001).map(({ depth }) => depth), pose).toEqual([]);
    }
  });

  it('only move her hands with these shorts on', async () => {
    const place = async (bottom: string) => { const { d } = await dressed({ top: 'sports', bottom }); hold(d, 'hipPop'); return ['handL', 'handR'].map((n) => d.model.bone(n).getWorldPosition(new THREE.Vector3())); };
    const [pants, bare, shorts] = [await place('pants'), await place('none'), await place('shorts')];
    pants.forEach((p, i) => expect(p.distanceTo(bare[i])).toBeLessThan(1e-9));
    expect(Math.max(...pants.map((p, i) => p.distanceTo(shorts[i])))).toBeGreaterThan(0.005);
  });
});

describe('clothes that have just arrived', () => {
  it('stay out of sight until she wears them', async () => {
    const { d, outfit } = await dressed(), { model } = d;
    const drawn = () => model.group.children.flatMap((o) => (o instanceof THREE.SkinnedMesh && o.visible ? [Math.min(o.geometry.index!.count, o.geometry.drawRange.count)] : []));
    const shows = [...model.shows], triangles = drawn();
    for (const id of ['shorts', 'sundress', 'shorts']) model.take(await read(`clothes/${id}`));
    expect([...model.shows]).toEqual(shows);
    expect(drawn()).toEqual(triangles);
    d.wear({ ...outfit, worn: { ...outfit.worn, bottom: 'shorts' } });
    expect(model.shows.has('short_pants')).toBe(true);
    expect(drawn()).not.toEqual(triangles);
    d.wear(outfit);
    expect(drawn()).toEqual(triangles);
  });
});

describe('clothes on top of each other', () => {
  // Two places are known and look right: the skin of a raised arm over the armhole, and a thigh in front of a pouch. scripts/dancer/through.ts looks at all poses.
  const known = /^skin_(top|sports) > top$|^cloth[LR] > pouch$/;
  it.each(['sports', 'tee', 'none'])('stay in their order with the shorts and top "%s"', async (top) => {
    const { d, outfit } = await dressed({ top, bottom: 'shorts', shoes: 'boots', gloves: 'gloves' }), layers = new Layers(d, outfit);
    for (const pose of ['neutral', 'squat', 'lunge', 'elbowR', 'slump', 'bodyWaveB', 'floorSlap']) {
      hold(d, pose);
      const wrong = layers.look().filter(({ part, over, seen, depth }) => seen && depth > 0.006 && !known.test(`${part} > ${over}`));
      expect(wrong.map(({ part, over, depth }) => `${part} > ${over} ${(depth * 1000).toFixed(1)} mm`), pose).toEqual([]);
    }
  });
});
