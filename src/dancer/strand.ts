import * as THREE from 'three';

/** Something hair can't pass through. With `push` it always moves the hair that way instead of the shortest way out. */
export interface Ball { at: THREE.Vector3; r: number; push?: THREE.Vector3 }

const RATE = 1 / 120;
const step = new THREE.Vector3();
const q = new THREE.Quaternion();
const was = new THREE.Vector3(), now = new THREE.Vector3(), due = new THREE.Vector3();

export interface StrandOptions {
  /** Pull towards the drawn shape near the root and at the tip. Higher is stiffer. */
  pull: [number, number];
  /** How fast a swing dies down. */
  drag: number;
  /** 1: hangs down however the head is tilted. 0: keeps its angle to the head. */
  hang: number;
  /** How far a link may bend away from its drawn angle to the one before, in radians. Keeps hair from crumpling. */
  bend: number;
}

/** A springy strand of hair, simulated in world space. At rest it has exactly the shape it was modelled in. */
export class Strand {
  readonly pts: THREE.Vector3[];
  private readonly old: THREE.Vector3[];
  private readonly goal: THREE.Vector3[];
  /** Links from each point to the next, as modelled. */
  readonly links: THREE.Vector3[];
  private readonly lengths: number[];
  private readonly pull: number[];
  private readonly o: StrandOptions;
  private started = false;

  constructor(shape: THREE.Vector3[], o: StrandOptions) {
    this.o = o;
    this.pts = shape.map((p) => p.clone());
    this.old = shape.map((p) => p.clone());
    this.goal = shape.map((p) => p.clone());
    this.links = shape.slice(1).map((p, i) => p.clone().sub(shape[i]));
    this.lengths = this.links.map((l) => l.length());
    this.pull = shape.map((_, i) => THREE.MathUtils.lerp(o.pull[0], o.pull[1], i / (shape.length - 1)));
  }

  /** `head` is the head's orientation, `heading` only the direction it faces. */
  update(root: THREE.Vector3, head: THREE.Quaternion, heading: THREE.Quaternion, dt: number, balls: Ball[]) {
    const { pts, old, goal, links, lengths, pull, o } = this;
    const last = pts.length - 1;
    goal[0].copy(root);
    for (let i = 1; i <= last; i++) {
      q.copy(head).slerp(heading, o.hang * Math.min(1, i * 0.6));
      goal[i].copy(links[i - 1]).applyQuaternion(q).add(goal[i - 1]);
    }
    if (!this.started || pts[0].distanceTo(root) > 0.9) {
      this.started = true;
      pts.forEach((p, i) => { p.copy(goal[i]); old[i].copy(p); });
      return;
    }
    const time = Math.min(dt, 1 / 30);
    const n = Math.max(1, Math.round(time / RATE));
    const h = time / n;
    const keep = Math.exp(-o.drag * h);
    const from = old[0].copy(pts[0]);
    for (let s = 1; s <= n; s++) {
      pts[0].lerpVectors(from, root, s / n);
      for (let i = 1; i <= last; i++) {
        const p = pts[i];
        step.subVectors(p, old[i]).multiplyScalar(keep);
        old[i].copy(p);
        p.add(step).addScaledVector(step.subVectors(goal[i], p), pull[i] * h * h);
      }
      for (let i = 1; i <= last; i++) {
        const p = pts[i];
        for (const { at, r, push } of balls) {
          step.subVectors(p, at);
          const d = step.length();
          if (d >= r) continue;
          if (push) {
            const b = step.dot(push);
            p.addScaledVector(push, Math.sqrt(b * b + r * r - d * d) - b);
          } else p.addScaledVector(step, (r - d) / (d || 1e-4));
        }
        if (p.y < 0.03) p.y = 0.03;
        step.subVectors(p, pts[i - 1]).normalize();
        if (i > 1) {
          q.setFromUnitVectors(was.copy(links[i - 2]).normalize(), now.subVectors(pts[i - 1], pts[i - 2]).normalize());
          due.copy(links[i - 1]).normalize().applyQuaternion(q);
        } else due.subVectors(goal[1], goal[0]).normalize();
        const angle = due.angleTo(step);
        if (angle > o.bend) step.lerpVectors(due, step, o.bend / angle).normalize();
        p.copy(pts[i - 1]).addScaledVector(step, lengths[i - 1]);
      }
    }
  }
}
