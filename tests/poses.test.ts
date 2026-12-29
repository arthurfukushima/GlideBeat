// How her joints move: her real skeleton, her poses and moves, without a browser.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { dressed } from '../scripts/dancer/live.ts';
import type { Dancer } from '../src/dancer/dancer.ts';
import { MOVES } from '../src/dancer/moves.ts';
import { POSES } from '../src/dancer/poses.ts';

vi.setConfig({ testTimeout: 60000 });

const SPB = 0.5, SIDES = ['L', 'R'] as const;
const deg = THREE.MathUtils.radToDeg;
const { d } = await dressed({ top: 'none', bottom: 'none' });
const at = (name: string) => d.model.bone(name).position;
const turn = (name: string) => d.model.bone(name).quaternion;

/** Does a move from her stance, and looks at every frame until she is back in it. */
function perform(name: string, look: (frame: number) => void) {
  const move = MOVES[name], t0 = 10;
  d.relax(t0 - 1);
  d.stance = move.blow || move.flip ? 'guard' : 'groove';
  for (let k = -30; k < 0; k++) d.update(t0 + k / 60, (t0 + k / 60) / SPB, 1 / 60, 0.5);
  d.trigger(name, { t: t0, spb: SPB, tier: 1, hold: 2 });
  for (let k = 0; k < 100; k++) {
    d.update(t0 + k / 60, (t0 + k / 60) / SPB, 1 / 60, 0.5);
    look(k);
  }
}
function hold(d: Dancer, name: string) {
  d.relax(5);
  d.freeze(name, 5, 0.1, 0);
  for (let k = 0; k < 60; k++) d.update(5 + k / 60, 0.5, 1 / 60, 0);
}
/** Metres between two bones, taken as lines. */
function apart(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, e: THREE.Vector3) {
  const line = new THREE.Line3(c, e), p = new THREE.Vector3(), q = new THREE.Vector3();
  return Math.min(...Array.from({ length: 13 }, (_, i) => line.closestPointToPoint(p.lerpVectors(a, b, i / 12), true, q).distanceTo(p)));
}
/** How a joint is turned against the bone it hangs on. */
const against = (parent: string, child: string) => turn(parent).clone().invert().multiply(turn(child));

describe('her joints', () => {
  it('bend knees like hinges, in every pose', () => {
    for (const name of Object.keys(POSES)) {
      hold(d, name);
      for (const s of SIDES) {
        // Seen from the thigh, the shin only turns around the axis from side to side, and only backwards.
        const q = against(`thigh${s}`, `shin${s}`), axis = new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(Math.sign(q.w) || 1);
        if (axis.length() < 0.1) continue;
        expect(axis.normalize().x, `${name} ${s}`).toBeGreaterThan(0.95);
      }
    }
  });

  it('kick from the hip: it goes with the leg, and the leg is not wrung against it', () => {
    for (const name of ['frontKick', 'pushKick', 'roundhouse', 'highKick', 'axeKick', 'backKick']) {
      hold(d, name);
      if (name !== 'backKick') expect(at('thighR').z, name).toBeGreaterThan(at('thighL').z);
      // The knee points where the pelvis does, once the pelvis is swung along with the leg.
      const down = new THREE.Vector3(0, -1, 0), leg = at('footR').clone().sub(at('thighR')).normalize(), pelvis = turn('hips');
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(pelvis).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(down.applyQuaternion(pelvis), leg));
      const knee = new THREE.Vector3(1, 0, 0).applyQuaternion(turn('thighR')).cross(leg).negate();
      expect(deg(front.angleTo(knee)), name).toBeLessThan(50);
    }
  });

  it('never flip a leg over from one frame to the next', () => {
    for (const name of Object.keys(MOVES)) {
      const last = new Map<string, THREE.Quaternion>();
      perform(name, (k) => {
        for (const s of SIDES) for (const [parent, child] of [['hips', `thigh${s}`], [`thigh${s}`, `shin${s}`]]) {
          const q = against(parent, child), was = last.get(child);
          // A blow is there within 75 ms, so a lot happens in its first frames.
          if (was) expect(deg(was.angleTo(q)), `${name} ${child} ${k}`).toBeLessThan(120);
          last.set(child, q);
        }
      });
    }
  });

  it('turn a foot in the air no further than an ankle can', () => {
    for (const name of Object.keys(MOVES)) perform(name, (k) => {
      for (const s of SIDES) if (at(`foot${s}`).y > 0.3) expect(deg(against(`shin${s}`, `foot${s}`).angleTo(new THREE.Quaternion())), `${name} ${s} ${k}`).toBeLessThan(60);
    });
  });

  it('turn hands over in more than one frame', () => {
    for (const name of Object.keys(MOVES)) {
      const last = new Map<string, THREE.Quaternion>();
      perform(name, (k) => {
        for (const s of SIDES) {
          const q = against(`fore${s}`, `hand${s}`), was = last.get(s);
          if (was) expect(deg(was.angleTo(q)), `${name} ${s} ${k}`).toBeLessThan(25);
          last.set(s, q);
        }
      });
    }
  });

  it('keep her arms out of her head while she strikes a pose around it', () => {
    perform('vogue', (k) => {
      const head = new THREE.Vector3(0, 0.127, 0.004).applyQuaternion(turn('head')).add(at('head'));
      for (const s of SIDES) expect(apart(at(`fore${s}`), at(`hand${s}`), head, head), `${s} ${k}`).toBeGreaterThan(0.12);
    });
  });

  it('keep her knees out of her chest in somersaults and when she lands', () => {
    for (const name of Object.keys(MOVES).filter((m) => MOVES[m].land)) perform(name, (k) => {
      const mid = new THREE.Vector3();
      for (const s of SIDES) expect(apart(mid.lerpVectors(at(`thigh${s}`), at(`shin${s}`), 0.6), at(`shin${s}`), at('chest'), at('neck')), `${name} ${s} ${k}`).toBeGreaterThan(0.08);
    });
  });
});
