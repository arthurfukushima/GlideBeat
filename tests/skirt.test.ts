// The skirt as she wears it: her model files, her poses and moves, without a browser.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { dressed, Watch } from '../scripts/dancer/live.ts';
import { Cloth } from '../src/dancer/cloth.ts';
import type { Dancer } from '../src/dancer/dancer.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { POSES, SKIRT_POSES } from '../src/dancer/poses.ts';
import { SKIRTS } from '../src/dancer/skirt.ts';
import { choose } from '../src/dancer/wardrobe.ts';

// Whole dances take a while on a busy computer.
vi.setConfig({ testTimeout: 60000 });

const SPB = 0.5;
/** She never fights in a dress (App.change). */
const DANCES = Object.keys(MOVES).filter((m) => !MOVES[m].blow && !MOVES[m].flip);
/** The skirt's bones in the world. */
const places = ({ model }: Dancer) => [...model.bones].filter(([n]) => n.startsWith('skirt')).map(([, b]) => b.getWorldPosition(new THREE.Vector3()));
const furthest = (a: THREE.Vector3[], b: THREE.Vector3[]) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
/** Dances on for some seconds. */
function dance(d: Dancer, from: number, seconds: number, fps: number, each?: (t: number, frame: number) => void) {
  const frames = Math.round(seconds * fps);
  for (let k = 1; k <= frames; k++) {
    const t = from + k / fps;
    d.update(t, t / SPB, 1 / fps, 0.5);
    each?.(t, k);
  }
  return from + frames / fps;
}

describe.each(Object.keys(SKIRTS))('the skirt of %s', (dress) => {
  it('hangs as it was modelled while she stands', async () => {
    const { d } = await dressed({ dress }), { bones, rest, group } = d.model;
    for (const [name, b] of bones) {
      b.position.copy(rest.get(name)!);
      b.quaternion.identity();
    }
    group.position.set(0, 0, 0);
    group.rotation.set(0, 0, 0);
    group.updateMatrixWorld(true);
    const cloth = new Cloth(SKIRTS[dress], d.model);
    for (let k = 0; k < 120; k++) cloth.update(1 / 60, false, group.matrixWorld);
    for (const [name, b] of bones) if (name.startsWith('skirt')) {
      const { elements } = b.matrix, at = rest.get(name)!;
      new THREE.Matrix4().makeTranslation(at).elements.forEach((v, i) => expect(elements[i], name).toBeCloseTo(v, 3));
    }
  });

  it('moves alike on slow and fast screens', async () => {
    const run = async (fps: number) => {
      const { d } = await dressed({ dress }), seen: THREE.Vector3[][] = [];
      let t = dance(d, 1, 1, fps);
      for (const move of ['spinR', 'hipCircle', 'squat']) {
        d.trigger(move, { t, spb: SPB, tier: 2, hold: 1 });
        t = dance(d, t, 1.5, fps, (_, k) => { if (k % (fps / 10) === 0) seen.push(places(d)); });
      }
      return seen;
    };
    const [slow, fast] = [await run(30), await run(120)];
    const off = slow.flatMap((s, i) => s.map((p, k) => p.distanceTo(fast[i][k])));
    expect(off.reduce((a, b) => a + b) / off.length).toBeLessThan(0.02);
  });

  it('comes to rest after a move', async () => {
    const { d } = await dressed({ dress });
    let t = dance(d, 1, 0.5, 60);
    d.trigger('spinR', { t, spb: SPB, tier: 2, hold: 1 });
    t = dance(d, t, 0.6, 60);
    d.freeze('neutral', t, 0.1);
    // The beat stands still, and so does she.
    const wait = (seconds: number) => { for (let k = 0; k < seconds * 60; k++) d.update((t += 1 / 60), 0.5, 1 / 60, 0.5); return places(d); };
    const still = wait(2.5);
    expect(furthest(still, wait(1 / 60))).toBeLessThan(2e-4);
    expect(furthest(still, wait(1))).toBeLessThan(2e-3);
  });

  it.each([60, 20])('never rises above her hips nor sinks into the floor, at %i frames per second', async (fps) => {
    const { d, outfit } = await dressed({ dress }), watch = new Watch(d, outfit, SKIRTS[dress].hips);
    let t = 1;
    // Moves to the right mirror those to the left.
    for (const move of DANCES.filter((m) => fps < 60 || !m.endsWith('R'))) {
      d.relax(t);
      t = dance(d, t, 0.2, fps);
      d.trigger(move, { t, spb: SPB, tier: 2, hold: 1 });
      t = dance(d, t, 1.2, fps, (_, k) => {
        if (fps > 30 && k % 2) return;
        const { top, low } = watch.reach();
        expect(top, move).toBeLessThan(0);
        expect(low, move).toBeGreaterThan(-0.005);
      });
    }
  }, 60_000);

  it('stays where it belongs when the clock jumps', async () => {
    const { d, outfit } = await dressed({ dress }), watch = new Watch(d, outfit, SKIRTS[dress].hips);
    let t = dance(d, 1, 0.5, 60);
    for (const [move, jump, dt] of [['spinR', 0.3, 0.3], ['dropLow', 7, 7], ['starJump', 0.4, 1 / 60], ['kickL', -3, 0], ['floorSlap', 0.2, 0.2]] as const) {
      d.trigger(move, { t, spb: SPB, tier: 2, hold: 1 });
      t = dance(d, t, 0.1, 60);
      d.update((t += jump), t / SPB, dt, 0.5);
      expect(watch.reach().top, move).toBeLessThan(0);
      t = dance(d, t, 0.5, 60, () => expect(watch.reach().top, move).toBeLessThan(0));
    }
    for (const p of places(d)) expect(p.length()).toBeLessThan(3);
  });

  it.each([['heart', 'floorSlap', 2], ['kneeKnock', 'floorSlap', 2], ['waveL', 'spinR', 3], ['headphones', 'spinL', 3], ['tuckJump', 'bodyWave', 2], ['clapUp', 'tuckJump', 2]])('hides her shorts when %s is followed by %s, at level %i', async (first, move, tier) => {
    const { d, outfit } = await dressed({ dress }), watch = new Watch(d, outfit, SKIRTS[dress].hips);
    let t = dance(d, 1, 0.5, 60);
    for (const name of [first, move]) {
      d.trigger(name, { t, spb: SPB, tier, hold: 0.5 });
      t = dance(d, t, name === first ? 0.5 : 0.8, 60, (_, k) => { if (name === move && k % 2) expect(Math.max(...watch.look(true).shorts)).toBeLessThan(5); });
    }
  });

  /** She holds a pose until everything has settled. */
  const hold = (d: Dancer, t: number, pose?: string) => {
    if (pose) d.freeze(pose, t, 0.1);
    for (let k = 0; k < 90; k++) d.update((t += 1 / 60), 0.5, 1 / 60, 0.3);
    return t;
  };
  const height = ({ model }: Dancer, bone: string) => model.bone(bone).getWorldPosition(new THREE.Vector3()).y;

  it('keeps her hips above her knees in every pose', async () => {
    const { d } = await dressed({ dress });
    let t = 1;
    // Blows are for fights, and so is everything in mid-air ("~").
    const fights = new Set(Object.keys(MOVES).filter((m) => !DANCES.includes(m)).flatMap((m) => MOVES[m].poses));
    for (const pose of Object.keys(POSES).filter((n) => !/[R~]$/.test(n) && !fights.has(n))) {
      t = hold(d, t, pose);
      expect(height(d, 'hips') - Math.min(height(d, 'shinL'), height(d, 'shinR')), pose).toBeGreaterThan(0.05);
      // One knee may come up high, as in a kick, but not both.
      if (SKIRT_POSES[pose]) expect(height(d, 'hips'), pose).toBeGreaterThan(Math.max(height(d, 'shinL'), height(d, 'shinR')));
    }
  });

  it('changes a pose she holds when it goes on or off', async () => {
    const { d, outfit } = await dressed({ dress }), other = await dressed({ dress: 'none' });
    let t = hold(d, 1, 'floorSlap');
    hold(other.d, 1, 'floorSlap');
    const high = height(d, 'hips'), low = height(other.d, 'hips');
    expect(high - low).toBeGreaterThan(0.05);
    d.wear(choose(outfit, 'dress', 'none'));
    t = hold(d, t);
    expect(height(d, 'hips')).toBeCloseTo(low, 4);
    d.wear(outfit);
    hold(d, t);
    expect(height(d, 'hips')).toBeCloseTo(high, 4);
  });

  it.each(['squat', 'kick', 'lunge', 'archer', 'tuckJump', 'starJump', 'dropLow', 'floorSlap', 'runA'])('keeps her legs covered in the pose %s', async (pose) => {
    const { d, outfit } = await dressed({ dress }), watch = new Watch(d, outfit, SKIRTS[dress].hips);
    d.relax(1);
    hold(d, 1, pose);
    expect(watch.look().through.filter(({ part, depth }) => /thigh|shin|hips/.test(part) && depth > 0.003)).toEqual([]);
  });
});
