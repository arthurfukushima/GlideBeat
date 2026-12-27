import * as THREE from 'three';

/** Something hair can't pass through. With `push` it always moves the hair that way instead of the shortest way out. `more`: how much further out than it was modelled the hair has to stay. */
export interface Ball { at: THREE.Vector3; r: number; push?: THREE.Vector3; more?: number }

/** A leg or an arm in the way of cloth: a line with a thickness at each end. It knows where it was in the last frame, so nothing slips through it. */
export interface Rod { at: THREE.Vector3; to: THREE.Vector3; r: number; end: number; wasAt: THREE.Vector3; wasTo: THREE.Vector3 }
/** What a rod is to one strand: the side of it on which the strand belongs, and how deep in it each point was modelled. */
export interface Guard { rod: Rod; way: THREE.Vector3; room: number[] }

/** This far behind the middle of a rod a point still comes back to its side. Further away it is somewhere else. */
export const BACK = 0.03;
/** How far a point has to move along `way` to be on its side of a rod. `reach`: comes back from further behind, but not beyond the ends. */
export function depth(p: THREE.Vector3, { at, to, r, end, wasAt, wasTo }: Rod, way: THREE.Vector3, now = 1, reach = BACK) {
  let { x, y, z } = at, u = to.x, v = to.y, w = to.z;
  if (now !== 1) {
    x = wasAt.x + (x - wasAt.x) * now; y = wasAt.y + (y - wasAt.y) * now; z = wasAt.z + (z - wasAt.z) * now;
    u = wasTo.x + (u - wasTo.x) * now; v = wasTo.y + (v - wasTo.y) * now; w = wasTo.z + (w - wasTo.z) * now;
  }
  u -= x; v -= y; w -= z;
  x = p.x - x; y = p.y - y; z = p.z - z;
  const size = u * u + v * v + w * w, t = size ? Math.min(1, Math.max(0, (u * x + v * y + w * z) / size)) : 0;
  x -= u * t; y -= v * t; z -= w * t;
  const thick = r + (end - r) * t, along = x * way.x + y * way.y + z * way.z;
  return deep(x * x + y * y + z * z - along * along, along, thick, t, reach);
}
/** The same for a point that is `along` its way and, squared, `beside` it from the place at the share `t` of a rod that is `thick` there. */
export function deep(beside: number, along: number, thick: number, t: number, reach: number) {
  if (beside >= thick * thick || along <= (t > 0 && t < 1 ? -reach : -BACK)) return 0;
  // The further behind, the more gently, so nothing flips over.
  return Math.max(0, Math.sqrt(thick * thick - beside) - along) * (reach > BACK || along > 0 ? 1 : 1 + along / BACK);
}

/** How far a point is from the middle of a rod, squared. */
export function beside(p: THREE.Vector3, { at, to }: Rod) {
  const u = to.x - at.x, v = to.y - at.y, w = to.z - at.z, x = p.x - at.x, y = p.y - at.y, z = p.z - at.z, size = u * u + v * v + w * w;
  const t = size ? Math.min(1, Math.max(0, (u * x + v * y + w * z) / size)) : 0;
  return (x - u * t) ** 2 + (y - v * t) ** 2 + (z - w * t) ** 2;
}

const RATE = 1 / 120;
/** Neighbours in a ring of twelve and their weights: they leave a push to one side and an even opening as they are, and take out what is uneven. */
const RING = [[-2, -0.0804], [-1, 0.3], [0, 0.5608], [1, 0.3], [2, -0.0804]];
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
  /** How far a link may bend away from its drawn angle to the one before, in radians. Keeps hair from crumpling.
   *  With `firm`, how far it may lead away from where it would come to rest, whatever the one before does. Keeps cloth from turning over. */
  bend: number;
  firm?: true;
  /** Extra throw: the share of every change of speed at its root that it gets on top of its own inertia. */
  swing?: number;
  /** How much longer it gets when it is thrown, as a share of its length. */
  stretch?: number;
  /** The longest it moves on for one picture, in seconds, if that isn't 1/30. On a slow computer less makes it lazy. */
  longest?: number;
  /** Lowest place above the floor, if that isn't 3 cm. */
  floor?: number;
}

/** A springy strand of hair or cloth, simulated in world space. At rest it has exactly the shape it was modelled in. */
export class Strand {
  readonly pts: THREE.Vector3[];
  /** Where they were a step before, which is their speed. */
  readonly old: THREE.Vector3[];
  /** Where each point would come to rest. */
  readonly goal: THREE.Vector3[];
  /** Links from each point to the next, as modelled. */
  readonly links: THREE.Vector3[];
  readonly lengths: number[];
  /** Legs and arms, for cloth. */
  guards: Guard[] = [];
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
    const { goal } = this, last = goal.length - 1;
    goal[0].copy(root);
    for (let i = 1; i <= last; i++) {
      q.copy(head).slerp(heading, this.o.hang * Math.min(1, i * 0.6));
      goal[i].copy(this.links[i - 1]).applyQuaternion(q).add(goal[i - 1]);
    }
    if (carry) for (let i = 1; i <= last; i++) goal[i].lerp(carry.to[i], (carry.share * i) / last);
    this.move(root, dt, balls);
  }

  /** The same when `goal` is known already. */
  move(root: THREE.Vector3, dt: number, balls: Ball[]) {
    const { pts, old, goal, links, lengths, pull, o, room } = this;
    const last = pts.length - 1;
    if (!this.started || pts[0].distanceTo(root) > 0.9) {
      this.started = true;
      this.speed.set(0, 0, 0);
      pts.forEach((p, i) => { p.copy(goal[i]); old[i].copy(p); });
      return;
    }
    const floor = o.floor ?? 0.03, time = Math.min(dt, o.longest ?? 1 / 30);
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
          const { at, push, more = 0 } = balls[j];
          const r = room ? Math.min(balls[j].r, room[i][j] + more) : balls[j].r;
          step.subVectors(p, at);
          const d = step.length();
          if (d >= r) continue;
          if (push) {
            const b = step.dot(push);
            p.addScaledVector(push, Math.sqrt(b * b + r * r - d * d) - b);
          } else p.addScaledVector(step, (r - d) / (d || 1e-4));
        }
        for (const { rod, way, room } of this.guards) {
          const deep = depth(p, rod, way, s / n) - room[i];
          if (deep > 0) p.addScaledVector(way, deep);
        }
        if (p.y < floor) p.y = floor;
        step.subVectors(p, pts[i - 1]);
        const long = Math.min(lengths[i - 1] * (1 + slack), Math.max(lengths[i - 1] * (1 - slack / 3), step.length()));
        step.normalize();
        if (i > 1 && !o.firm) {
          q.setFromUnitVectors(was.copy(links[i - 2]).normalize(), now.subVectors(pts[i - 1], pts[i - 2]).normalize());
          due.copy(links[i - 1]).normalize().applyQuaternion(q);
        } else due.subVectors(goal[i], goal[i - 1]).normalize();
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

  /** Neighbours drag each other along: evens out how far each is from its place, and how fast it moves.
   *  `closed`: the last is next to the first, as round a skirt. That one takes two on each side into account and doesn't hold back what sways or opens as a whole. */
  static link(row: Strand[], rate: number, dt: number, closed = false) {
    const k = 1 - Math.exp(-rate * Math.min(dt, 1 / 30));
    const off = row.map(({ pts, goal }) => pts.map((p, i) => p.clone().sub(goal[i])));
    const move = row.map(({ pts, old }) => pts.map((p, i) => p.clone().sub(old[i])));
    row.forEach((s, j) => {
      const near = closed ? RING.map(([x, w]) => [(j + x + row.length) % row.length, w]) : [j - 1, j, j + 1].filter((x) => x >= 0 && x < row.length).map((x, _, all) => [x, 1 / all.length]);
      for (let i = 1; i < s.pts.length; i++) {
        const even = (list: THREE.Vector3[][], out: THREE.Vector3) => {
          out.set(0, 0, 0);
          for (const [x, w] of near) out.addScaledVector(list[x][i], w);
          return out.sub(list[j][i]).multiplyScalar(k);
        };
        s.pts[i].add(even(off, step));
        s.old[i].copy(s.pts[i]).sub(move[j][i]).sub(even(move, step));
      }
    });
  }
}
