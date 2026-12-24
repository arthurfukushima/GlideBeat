import * as THREE from 'three';

/** Something hair can't pass through. With `push` it always moves the hair that way instead of the shortest way out. */
export interface Ball { at: THREE.Vector3; r: number; push?: THREE.Vector3 }

const RATE = 1 / 120;
/** Faster changes of speed than this, in metres per second, come from a jump of the clock and don't throw anything. */
const HARDEST = 4;
const step = new THREE.Vector3(), kick = new THREE.Vector3();
const q = new THREE.Quaternion();
const was = new THREE.Vector3(), now = new THREE.Vector3(), due = new THREE.Vector3();

export interface StrandOptions {
  /** Pull towards the drawn shape near the root and at the tip. Higher is stiffer and swings faster; the lower, the heavier it looks. */
  pull: [number, number];
  /** How fast a swing dies down. */
  drag: number;
  /** 1: hangs down however the head is tilted. 0: keeps its angle to the head. */
  hang: number;
  /** How far a link may bend away from its drawn angle to the one before, in radians. Keeps hair from crumpling. */
  bend: number;
  /** Extra throw: the share of every change of speed at its root that it gets on top of its own inertia. */
  swing?: number;
  /** How much longer it gets when it is thrown, as a share of its length. */
  stretch?: number;
}

/** A springy strand of hair, simulated in world space. At rest it has exactly the shape it was modelled in. */
export class Strand {
  readonly pts: THREE.Vector3[];
  private readonly old: THREE.Vector3[];
  /** Where each point would come to rest. */
  readonly goal: THREE.Vector3[];
  /** Links from each point to the next, as modelled. */
  readonly links: THREE.Vector3[];
  private readonly lengths: number[];
  private readonly pull: number[];
  private readonly o: StrandOptions;
  private readonly speed = new THREE.Vector3();
  private room: number[][] | null = null;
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

  /** Tells it where the balls are in the pose it was modelled in. What it touches there has shaped it and won't push it out of that shape. */
  fit(shape: THREE.Vector3[], balls: Ball[]) {
    this.room = shape.map((p) => balls.map((b) => p.distanceTo(b.at)));
  }

  /** `head` is the orientation of what it grows on, `heading` only the direction that faces.
   *  `carry`: where something else would take its points, and how much of that the tip follows. */
  update(root: THREE.Vector3, head: THREE.Quaternion, heading: THREE.Quaternion, dt: number, balls: Ball[], carry?: { to: THREE.Vector3[]; share: number }) {
    const { pts, old, goal, links, lengths, pull, o, room } = this;
    const last = pts.length - 1;
    goal[0].copy(root);
    for (let i = 1; i <= last; i++) {
      q.copy(head).slerp(heading, o.hang * Math.min(1, i * 0.6));
      goal[i].copy(links[i - 1]).applyQuaternion(q).add(goal[i - 1]);
    }
    if (carry) for (let i = 1; i <= last; i++) goal[i].lerp(carry.to[i], (carry.share * i) / last);
    if (!this.started || pts[0].distanceTo(root) > 0.9) {
      this.started = true;
      this.speed.set(0, 0, 0);
      pts.forEach((p, i) => { p.copy(goal[i]); old[i].copy(p); });
      return;
    }
    const time = Math.min(dt, 1 / 30);
    const n = Math.max(1, Math.round(time / RATE));
    const h = time / n;
    const keep = Math.exp(-o.drag * h);
    const from = old[0].copy(pts[0]);
    if (o.swing && time > 0) {
      kick.subVectors(root, from).divideScalar(time);
      step.copy(kick).sub(this.speed);
      this.speed.copy(kick);
      kick.copy(step).multiplyScalar(o.swing * h * (step.length() > HARDEST ? 0 : 1));
      for (let i = 1; i <= last; i++) old[i].addScaledVector(kick, i / last);
    }
    const slack = o.stretch ?? 0;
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
        for (let j = 0; j < balls.length; j++) {
          const { at, push } = balls[j];
          const r = room ? Math.min(balls[j].r, room[i][j]) : balls[j].r;
          step.subVectors(p, at);
          const d = step.length();
          if (d >= r) continue;
          if (push) {
            const b = step.dot(push);
            p.addScaledVector(push, Math.sqrt(b * b + r * r - d * d) - b);
          } else p.addScaledVector(step, (r - d) / (d || 1e-4));
        }
        if (p.y < 0.03) p.y = 0.03;
        step.subVectors(p, pts[i - 1]);
        const long = Math.min(lengths[i - 1] * (1 + slack), Math.max(lengths[i - 1] * (1 - slack / 3), step.length()));
        step.normalize();
        if (i > 1) {
          q.setFromUnitVectors(was.copy(links[i - 2]).normalize(), now.subVectors(pts[i - 1], pts[i - 2]).normalize());
          due.copy(links[i - 1]).normalize().applyQuaternion(q);
        } else due.subVectors(goal[1], goal[0]).normalize();
        const reach = slack ? long : lengths[i - 1], angle = due.angleTo(step);
        if (angle > o.bend) {
          // Turned back without gaining speed: passed on from link to link, that would crack like a whip.
          old[i].addScaledVector(step, -reach);
          step.lerpVectors(due, step, o.bend / angle).normalize();
          old[i].addScaledVector(step, reach);
        }
        p.copy(pts[i - 1]).addScaledVector(step, reach);
      }
    }
  }

  /** Neighbours drag each other along: evens out how far each is from its place, and how fast it moves. */
  static link(row: Strand[], rate: number, dt: number) {
    const k = 1 - Math.exp(-rate * Math.min(dt, 1 / 30));
    const off = row.map(({ pts, goal }) => pts.map((p, i) => p.clone().sub(goal[i])));
    const move = row.map(({ pts, old }) => pts.map((p, i) => p.clone().sub(old[i])));
    row.forEach((s, j) => {
      const near = [j - 1, j, j + 1].filter((x) => x >= 0 && x < row.length);
      for (let i = 1; i < s.pts.length; i++) {
        const even = (list: THREE.Vector3[][], out: THREE.Vector3) => {
          out.set(0, 0, 0);
          for (const x of near) out.addScaledVector(list[x][i], 1 / near.length);
          return out.sub(list[j][i]).multiplyScalar(k);
        };
        s.pts[i].add(even(off, step));
        s.old[i].copy(s.pts[i]).sub(move[j][i]).sub(even(move, step));
      }
    });
  }
}
