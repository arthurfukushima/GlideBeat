// What a body leaves behind and gives off: afterimages of fast moves, and flames of light that rise from it.
// Both fights use them.

import * as THREE from 'three';
import { J, JOINTS } from '../dancer/joints.ts';
import type { Fx } from './fx.ts';

const v = () => new THREE.Vector3();
type V = THREE.Vector3;
type Joints = readonly V[];
const UP = new THREE.Vector3(0, 1, 0);

/** Bones that leave an afterimage: from, to, width. */
export const BONES: [number, number, number][] = [
  [J.hip, J.neck, 0.34], [J.shoulder, J.elbow, 0.12], [J.shoulder + 1, J.elbow + 1, 0.12], [J.elbow, J.wrist, 0.1], [J.elbow + 1, J.wrist + 1, 0.1],
  [J.leg, J.knee, 0.18], [J.leg + 1, J.knee + 1, 0.18], [J.knee, J.ankle, 0.13], [J.knee + 1, J.ankle + 1, 0.13],
];
/** Where flames rise from a body: joint, width, height. */
const FLAMES: [number, number, number][] = [
  [J.ankle, 0.42, 0.7], [J.ankle + 1, 0.42, 0.7], [J.knee, 0.42, 0.75], [J.knee + 1, 0.42, 0.75], [J.hip, 0.7, 0.95], [J.waist, 0.72, 1.0],
  [J.elbow, 0.36, 0.7], [J.elbow + 1, 0.36, 0.7], [J.wrist, 0.32, 0.6], [J.wrist + 1, 0.32, 0.6], [J.neck, 0.8, 1.05], [J.head, 0.62, 0.95],
];
const a = v(), b = v(), d = v();

interface Ghost { j: V[]; age: number; life: number; hers: boolean; on: boolean }

/** Images of where a body just was. */
export class Ghosts {
  private readonly all: Ghost[];
  private next = 0;
  constructor(n = 6) {
    this.all = Array.from({ length: n }, () => ({ j: Array.from({ length: JOINTS }, v), age: 1, life: 0.3, hers: true, on: false }));
  }

  /** Keeps an image of a body as it is now, moved by `off`. */
  take(joints: Joints, hers: boolean, life: number, off?: V) {
    const g = this.all[this.next++ % this.all.length];
    joints.forEach((p, i) => {
      g.j[i].copy(p);
      if (off) g.j[i].add(off);
    });
    Object.assign(g, { on: true, age: 0, life, hers });
  }

  clear() {
    for (const g of this.all) g.on = false;
  }

  /** The scene ran ahead of the world by this much. */
  move(by: V) {
    for (const g of this.all) if (g.on) for (const p of g.j) p.add(by);
  }

  draw(fx: Fx, dt: number, color: (hers: boolean) => THREE.Color, power = 0.5) {
    for (const g of this.all) {
      if (!g.on) continue;
      g.age += dt / g.life;
      if (g.age >= 1) {
        g.on = false;
        continue;
      }
      const size = g.hers ? 1 : 1.3;
      const look = { color: color(g.hers), power, age: g.age, front: -0.1 };
      for (const [from, to, wide] of BONES) {
        const w = wide * size;
        // The bone plus its round ends.
        d.subVectors(g.j[to], g.j[from]).normalize().multiplyScalar(w * 0.4);
        fx.strip('ghost', a.copy(g.j[from]).sub(d), b.copy(g.j[to]).add(d), w, look);
      }
      fx.spot('ghost', g.j[J.head], 0.27 * size, look);
    }
  }
}

/** Flames all over a body, for this frame. `rise` is where they lick to. */
export function flames(fx: Fx, joints: Joints, rise: V, o: { color: THREE.Color; power: number; size: number; time: number; seed: number }) {
  FLAMES.forEach(([at, wide, high], i) => {
    a.copy(joints[at]).addScaledVector(UP, -0.14 * o.size);
    b.copy(a).addScaledVector(rise, high * (0.85 + 0.25 * Math.sin(o.time * 9 + i * 1.7)));
    fx.strip('flame', a, b, wide * o.size, { color: o.color, power: o.power, seed: i * 0.13 + o.seed, front: -0.24 });
  });
}
