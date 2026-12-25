// Swings a skirt: a closed ring of strands (strand.ts) that hang on her hips, keep together, and lie on her legs. Settings are in skirt.ts.

import * as THREE from 'three';
import type { DancerModel } from './model.ts';
import { chainsOf, type Skirt } from './skirt.ts';
import { BACK, beside, deep, depth, type Guard, type Rod, Strand } from './strand.ts';

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DOWN = vec(0, -1, 0), UP = vec(0, 1, 0);
/** How far below the middle of a lifted leg cloth is still taken to be under it, and has to go over. */
const UNDER = 0.14;
/** What is left of its folds where it lies level, spread out over something or opened by a spin. */
const SPREAD = 0.3;
/** How much closer than usual cloth can lie on something, in metres. */
const FLAT = 0.015;
/** Where on the first link it has to be clear of her legs. Above that the dress belongs to her waist. */
const LAP = 0.5;
/** Rounds of putting everything right after each step. */
const ROUNDS = 4;
/** The furthest a link is lifted from hanging down, in radians. */
const HIGHEST = 2;
/** The least of its length that a chain slides together to. */
const SHORTEST = 0.2;
/** How fast it does, in shares per second, and how long it takes to get going, in seconds. */
const SLIDE = 8, START = 0.08;
/** The furthest a leg or anything else throws cloth, in metres per second and seen from her hips. */
const FASTEST = 7;
/** Cloth that is held back by this much, in metres, is late, and this is how fast it catches up, per second. */
const LAG = [0.05, 12];
/** What a hand on her hip leaves for the skirt to sway, in metres. */
const HAND = 0.006;
/** Whatever is further from a chain than this can't touch it before the next picture, in metres. */
const NEAR = 0.25;
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

interface Limb { /** 1 while it hangs as modelled, 0 once it is lifted. */ calm: number; rod: Rod; from: THREE.Bone; to: THREE.Bone; /** Direction at rest. */ rest: THREE.Vector3; leg: boolean; thigh: boolean; turn: THREE.Quaternion }
interface Chain {
  strand: Strand; bones: THREE.Bone[];
  /** Its root seen from the hips. */
  root: THREE.Vector3; /** On the line round the top of her hips, seen from them. */ line: THREE.Vector3; place: THREE.Vector3;
  /** How far each link is lifted from hanging, in radians. */
  lift: number[];
  /** The share of it that has room under a leg above her hips, and the share it has slid together to so far. */
  reach: number; slid: number;
  /** For how long it has been sliding. */
  sliding: number;
  /** Which way is out, at rest and now. */
  out: THREE.Vector3; now: THREE.Vector3;
  /** Where its points were in the last frame, seen from its root. */
  was: THREE.Vector3[];
  /** Links as modelled, and opened by turning. */
  drawn: THREE.Vector3[]; links: THREE.Vector3[];
  /** What is in its way, how deep in it each point was modelled, the middle of the link above it (half), and the cloth halfway to the next chain
   *  (middle, and half a link further up inner). */
  guards: (Guard & { drawn: number[]; middle: number[]; inner: number[]; half: number[] })[];
}

const a = vec(), b = vec(), c = vec(), along = vec(), round = vec(), away = vec();
const qHips = new THREE.Quaternion(), qLevel = new THREE.Quaternion(), qTurn = new THREE.Quaternion(), qBone = new THREE.Quaternion();
const frame = new THREE.Matrix4(), inverse = new THREE.Matrix4();

export class Cloth {
  readonly skirt: Skirt;
  readonly chains: Chain[];
  /** The share of it that has slid back from the left and the right leg. */
  readonly bare: [number, number] = [0, 0];
  /** How much it lags behind something that is faster than cloth can be thrown, from 0 to 1. */
  late = 0;
  private readonly hips: THREE.Bone;
  private readonly pelvis: { rod: Rod; at: THREE.Vector3; to: THREE.Vector3 }[];
  private readonly limbs: Limb[];
  /** Distance of neighbours at rest, and how far the cloth between them bulges beyond a straight line. */
  private readonly gaps: number[][];
  private readonly bulge: number[];
  /** Where each thigh leads, and how far it is lifted, from 0 to 1. */
  private readonly legs: { limb: Limb; to: number; up: number }[];
  /** Its chains as modelled, seen from her hips. */
  private readonly ring: THREE.Vector3[][];
  /** Turns the frame of each bone at rest upright, and how steeply the cloth falls there: -1 is straight down. */
  private readonly frames: THREE.Quaternion[][];
  private readonly falls: number[][];
  /** Which way each chain leads now. */
  private readonly turns: number[] = [];
  /** How far from straight down its link would hang. */
  private readonly least: number[] = [];
  private readonly most: number[] = [];
  /** Height of the top of her hips now, and the highest place of each point, folds and all below it. */
  private line = 9;
  private readonly top: number[];
  /** How much further out it hangs over trousers. */
  private extra = 0;
  private heading = 0;
  private speed = 0;
  /** What is in the way, in plain numbers, because it is asked for thousands of times in each picture. For each rod: its start, the way to its end, one over the square of
   *  its length, its thickness there and how much more it has at its end. */
  private readonly rods: Float64Array;
  /** For each chain and rod: which way the chain is pushed, and which way the cloth halfway to the next chain. */
  private readonly ways: Float64Array;
  /** How much of a limb hangs as modelled (Limb), 1 for her hips. */
  private readonly calm: Float64Array;
  /** Where its points were when they were last compared with all that. */
  private readonly seen: THREE.Vector3[][];
  private started = false;

  constructor(skirt: Skirt, model: DancerModel) {
    this.skirt = skirt;
    const at = (name: string) => model.rest.get(name)!, hips = at('hips'), { over } = skirt;
    this.hips = model.bone('hips');
    const rod = (from: THREE.Vector3, to: THREE.Vector3, r: number, end = r): Rod => ({ at: from.clone(), to: to.clone(), r, end, wasAt: from.clone(), wasTo: to.clone() });
    this.pelvis = [at('thighL').y, hips.y + 0.012].map((y) => {
      const from = vec(-0.05, y, 0), to = vec(0.05, y, 0);
      return { rod: rod(from, to, over.hips), at: from.sub(hips), to: to.sub(hips) };
    });
    const limb = (from: string, to: string, r: number, end: number, leg: boolean): Limb => ({ calm: 1, rod: rod(at(from), at(to), r, end), from: model.bone(from), to: model.bone(to), rest: at(to).clone().sub(at(from)).normalize(), leg, thigh: from.startsWith('thigh'), turn: new THREE.Quaternion() });
    // Arms first: what pushes last wins, and cloth between a hand and a leg stays off the leg.
    this.limbs = [
      ...['L', 'R'].flatMap((s) => [limb(`fore${s}`, `hand${s}`, over.arm, over.arm, false), limb(`hand${s}`, `middle${s}2`, over.arm, over.arm * 0.8, false)]),
      ...['L', 'R'].flatMap((s) => [limb(`thigh${s}`, `shin${s}`, ...over.thigh, true), limb(`shin${s}`, `foot${s}`, ...over.shin, true)]),
    ];
    const ring = chainsOf(skirt, model.rest), n = ring.length;
    this.chains = ring.map(({ bones, shape }, i) => {
      const out = vec(Math.sin((2 * Math.PI * i) / n), 0, Math.cos((2 * Math.PI * i) / n)), strand = new Strand(shape, skirt);
      const guard = (rod: Rod, way: THREE.Vector3) => ({ rod, way, drawn: shape.map((p) => depth(p, rod, way)), room: shape.map((p) => depth(p, rod, way)), middle: shape.map(() => 0), inner: shape.map(() => 0), half: shape.map((p, k) => (k ? depth(shape[k - 1].clone().lerp(p, k === 1 ? LAP : 0.5), rod, way, 1, UNDER) : 0)) });
      const guards = [...this.limbs.map(({ rod, leg }) => guard(rod, out.clone().multiplyScalar(leg ? 1 : -1))), ...this.pelvis.map(({ rod }) => guard(rod, out.clone()))];
      strand.guards = guards;
      const own = bones.map((name) => model.bone(name));
      for (const bone of own) bone.matrixAutoUpdate = false;
      return { strand, bones: own, root: shape[0].clone().sub(hips), line: shape[0].clone().sub(hips).setY(skirt.hips - hips.y), place: shape[0].clone(), lift: shape.map(() => 0), reach: 1, slid: 1, sliding: 0, out, now: out.clone(), was: shape.map(() => vec()), drawn: strand.links.map((l) => l.clone()), links: strand.links.map((l) => l.clone()), guards };
    });
    this.ring = ring.map(({ shape }) => shape.map((p) => p.clone().sub(hips)));
    this.gaps = this.chains.map(({ strand }, j) => strand.pts.map((p, i) => p.distanceTo(this.next(j).strand.pts[i])));
    this.bulge = this.chains[0].strand.pts.map((_, i) => (this.gaps.reduce((s, g) => s + g[i], 0) / n) * Math.tan(Math.PI / n / 2) * 0.5);
    this.top = this.bulge.map(() => 9);
    this.seen = this.chains.map(({ strand }) => strand.pts.map(() => vec()));
    const { length } = this.chains[0].guards;
    this.rods = new Float64Array(length * 9);
    this.ways = new Float64Array(n * length * 6);
    this.calm = new Float64Array(length).fill(1);
    this.note();
    this.legs = this.limbs.filter((l) => l.thigh).map((limb) => ({ limb, to: 0, up: 0 }));
    // How deep in her the cloth between two chains is as modelled.
    const depths = this.chains.map((one, j) => one.guards.map((_, g) => one.strand.pts.map((_, i) => [this.between(j, i, g, 'pts') + this.bulge[i], i ? this.centre(j, i, g, 'pts') + this.bulge[i] : 0])));
    depths.forEach((all, j) => all.forEach((list, g) => list.forEach(([middle, inner], i) => {
      this.chains[j].guards[g].middle[i] = middle;
      this.chains[j].guards[g].inner[i] = inner;
    })));
    this.frames = this.chains.map(({ bones }, j) => bones.map((_, k) => this.frame(j, k + 1, new THREE.Quaternion()).invert()));
    this.falls = this.chains.map(({ bones }, j) => bones.map((_, k) => { this.frame(j, k + 1, qBone); return along.y; }));
  }

  private next(j: number) {
    return this.chains[(j + 1) % this.chains.length];
  }

  /** Writes down where everything is that could be in the way. */
  private note() {
    const { chains, rods, ways, calm, limbs } = this, { guards } = chains[0], count = guards.length;
    guards.forEach(({ rod: { at, to, r, end } }, g) => {
      a.subVectors(to, at);
      rods.set([at.x, at.y, at.z, a.x, a.y, a.z, 1 / (a.lengthSq() || 1), r, end - r], g * 9);
      calm[g] = limbs[g]?.calm ?? 1;
    });
    chains.forEach((one, j) => one.guards.forEach(({ way }, g) => {
      a.addVectors(way, this.next(j).guards[g].way).normalize();
      ways.set([way.x, way.y, way.z, a.x, a.y, a.z], (j * count + g) * 6);
    }));
  }

  /** How deep a place is in a rod: the same as `depth` in strand.ts. `way`: where in `ways` its way out is written. */
  private dive(x: number, y: number, z: number, g: number, way: number, reach: number) {
    const { rods, ways } = this, k = g * 9, u = rods[k + 3], v = rods[k + 4], w = rods[k + 5];
    x -= rods[k]; y -= rods[k + 1]; z -= rods[k + 2];
    const t = Math.min(1, Math.max(0, (u * x + v * y + w * z) * rods[k + 6]));
    x -= u * t; y -= v * t; z -= w * t;
    const thick = rods[k + 7] + rods[k + 8] * t, along = x * ways[way] + y * ways[way + 1] + z * ways[way + 2];
    return deep(x * x + y * y + z * z - along * along, along, thick, t, reach);
  }

  /** How the cloth lies at a point: down along its chain, and round to its neighbours, but no steeper than `most` that way. */
  private frame(j: number, i: number, out: THREE.Quaternion, most = 1) {
    const { pts } = this.chains[j].strand, n = this.chains.length;
    along.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[i - 1]).normalize();
    round.subVectors(this.chains[(j + 1) % n].strand.pts[i], this.chains[(j + n - 1) % n].strand.pts[i]);
    round.addScaledVector(along, -round.dot(along)).normalize();
    if (Math.abs(round.y) > most) {
      const y = Math.max(0, most) * Math.sign(round.y);
      round.setY(0).setLength(Math.sqrt(1 - y * y)).setY(y);
      along.addScaledVector(round, -round.dot(along)).normalize();
    }
    return out.setFromRotationMatrix(frame.makeBasis(round, along, away.crossVectors(round, along)));
  }

  /** How far a hand has to move to be outside the skirt as it hangs on her hips, or nothing if it is. All of it in her own space. */
  outside(hand: THREE.Vector3, hips: THREE.Vector3, turn: THREE.Quaternion, out: THREE.Vector3) {
    const p = out.subVectors(hand, hips).applyQuaternion(qBone.copy(turn).invert()), n = this.ring.length, k = ((Math.atan2(p.x, p.z) / (2 * Math.PI)) * n + n) % n, j = Math.floor(k);
    // Only up where it hardly swings.
    const [top, low] = [this.ring[0][0].y, this.ring[0][3].y], near = Math.min(smooth((top + 0.09 - p.y) / 0.06), smooth((p.y - low) / 0.06));
    if (!near) return false;
    const wide = (shape: THREE.Vector3[]) => {
      const i = Math.max(1, shape.findIndex(({ y }) => y < p.y));
      a.lerpVectors(shape[i - 1], shape[i], Math.max(0, (shape[i - 1].y - p.y) / (shape[i - 1].y - shape[i].y)));
      return Math.hypot(a.x, a.z);
    };
    const far = Math.hypot(p.x, p.z), more = near * (THREE.MathUtils.lerp(wide(this.ring[j]), wide(this.ring[(j + 1) % n]), k - j) + this.skirt.over.arm + HAND + this.extra - far);
    if (more <= 0) return false;
    p.setY(0).multiplyScalar(more / far).applyQuaternion(turn);
    return true;
  }

  /** `trousers`: she wears some under it. `group`: her place in the world. */
  update(dt: number, trousers: boolean, group: THREE.Matrix4) {
    const { chains, skirt, hips } = this, { over } = skirt, extra = this.extra = trousers ? skirt.trousers : 0;
    qTurn.setFromRotationMatrix(group);
    qHips.copy(qTurn).multiply(hips.quaternion);
    const facing = a.set(0, 0, 1).applyQuaternion(qHips), heading = Math.atan2(facing.x, facing.z);
    qLevel.setFromAxisAngle(UP, heading);

    // Where her body is now.
    for (const { rod, at, to } of this.pelvis) {
      rod.at.copy(at).applyQuaternion(hips.quaternion).add(hips.position).applyMatrix4(group);
      rod.to.copy(to).applyQuaternion(hips.quaternion).add(hips.position).applyMatrix4(group);
      rod.r = rod.end = over.hips + extra;
    }
    for (const limb of this.limbs) {
      const { rod, from, to, rest, turn, leg, thigh } = limb;
      rod.at.copy(from.position).applyMatrix4(group);
      rod.to.copy(to.position).applyMatrix4(group);
      if (leg) {
        const [r, end] = thigh ? over.thigh : over.shin;
        rod.r = r + extra;
        rod.end = end + extra;
      }
      // Cloth in front of a leg stays on top of it when the leg goes up.
      turn.setFromUnitVectors(a.copy(rest).applyQuaternion(qHips), b.subVectors(rod.to, rod.at).normalize());
      limb.calm = leg ? 1 - smooth((2 * Math.acos(Math.min(1, Math.abs(turn.w))) - 0.3) / 0.8) : 1;
      turn.multiply(qHips);
    }
    const rods = [...this.limbs.map((l) => l.rod), ...this.pelvis.map((p) => p.rod)];
    const jumped = !this.started || rods[0].at.distanceTo(rods[0].wasAt) > 0.9;
    if (jumped) for (const r of rods) { r.wasAt.copy(r.at); r.wasTo.copy(r.to); }
    for (const { out, guards, now } of chains) {
      now.copy(out).applyQuaternion(qHips);
      this.limbs.forEach(({ turn, leg, calm }, i) => {
        const { way, room, drawn } = guards[i];
        if (leg) way.copy(out).applyQuaternion(turn);
        else way.copy(now).negate();
        drawn.forEach((deep, k) => { room[k] = deep * calm; });
      });
      this.pelvis.forEach((_, i) => guards[this.limbs.length + i].way.copy(now));
    }

    this.note();

    // Turning carries it along, not all the way, and opens it.
    const time = Math.min(dt, 1 / 30), by = jumped ? 0 : Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
    this.heading = heading;
    if (jumped) this.speed = 0;
    else if (dt > 0) this.speed += (Math.abs(by) / dt - this.speed) * (1 - Math.exp(-time * 14));
    const x = (this.speed / skirt.flare[1]) ** 2, open = (skirt.flare[0] * x) / (1 + x);
    b.copy(hips.position).applyMatrix4(group);
    qTurn.setFromAxisAngle(UP, by * skirt.follow);
    for (const { strand, root, place, out, links, drawn } of chains) {
      if (by) for (const list of [strand.pts, strand.old]) for (const p of list) p.sub(b).applyQuaternion(qTurn).add(b);
      qBone.setFromAxisAngle(c.crossVectors(DOWN, out), open);
      links.forEach((l, i) => l.copy(drawn[i]).applyQuaternion(qBone));
      place.copy(root).applyQuaternion(hips.quaternion).add(hips.position).applyMatrix4(group);
    }
    for (const leg of this.legs) {
      const { rod: { at, to } } = leg.limb, d = a.subVectors(to, at).normalize();
      leg.to = Math.atan2(d.x, d.z);
      leg.up = smooth(Math.acos(Math.max(-1, Math.min(1, -d.y))) / 1.4);
    }
    this.aim(qHips, jumped ? 1 : dt);
    for (const { strand, place } of chains) strand.move(place, dt, []);
    Strand.link(chains.map((l) => l.strand), skirt.linked, dt, true);
    this.settle(jumped ? 30 : ROUNDS, jumped ? Infinity : FASTEST * dt, dt);
    for (const r of rods) { r.wasAt.copy(r.at); r.wasTo.copy(r.to); }
    this.started = true;
    this.pose(group);
  }

  /** Where everything would come to rest: each link hangs, or is lifted outwards as far as what is under it needs, a leg, her hips or the floor.
   *  Its neighbours hang from it in turn, so a lifted knee spans the skirt like a tent. */
  private aim(toHips: THREE.Quaternion, dt: number) {
    const { chains } = this;
    const top = this.line = Math.max(...chains.map(({ line }) => a.copy(line).applyMatrix4(this.hips.matrixWorld).y)), [first, last] = this.skirt.folds;
    this.top.forEach((_, i) => { this.top[i] = top - THREE.MathUtils.lerp(first, last, Math.sqrt((i - 1) / (this.top.length - 2))); });
    for (const { strand, place } of chains) {
      strand.goal[0].copy(place);
      strand.short = 1;
    }
    this.lay(toHips);
    // A knee over her hips would lift the cloth higher than it may go. It slides back towards her lap instead, and the knee comes out under the hem.
    for (const chain of chains) {
      const to = Math.max(SHORTEST, chain.reach) - chain.slid;
      chain.sliding = to < 0 ? chain.sliding + dt : 0;
      chain.strand.short = chain.slid += Math.max(-dt * SLIDE * Math.min(1, chain.sliding / START), Math.min(dt * SLIDE, to));
    }
    if (chains.some(({ slid }) => slid < 1)) this.lay(toHips);
    this.legs.forEach(({ to }, k) => {
      const near = this.turns.map((turn) => Math.exp(-6 * Math.abs(Math.atan2(Math.sin(to - turn), Math.cos(to - turn)))));
      this.bare[k] = near.reduce((s, x, j) => s + x * (1 - chains[j].slid), 0) / near.reduce((s, x) => s + x);
    });
  }

  private lay(toHips: THREE.Quaternion) {
    const { chains, skirt, turns, least, most, top, legs, limbs, ways, calm } = this, n = chains.length, count = chains[0].guards.length, last = chains[0].strand.pts.length - 1;
    const east: number[] = [], north: number[] = [];
    const lead = (j: number, angle: number, out: THREE.Vector3) => {
      const s = Math.sin(angle);
      return out.set(east[j] * s, -Math.cos(angle), north[j] * s);
    };
    for (const chain of chains) chain.reach = 1;
    // Arms come first, and nothing hangs over them.
    const first = limbs.findIndex(({ leg }) => leg);
    // Between two knees that are up and close together the cloth is taut. Where they are apart, it falls between them.
    const [one, two] = legs, wide = Math.abs(Math.atan2(Math.sin(one.to - two.to), Math.cos(one.to - two.to))), taut = skirt.tent * (0.6 + 0.4 * smooth((wide - 0.65) / 0.45));
    for (let i = 1; i <= last; i++) {
      chains.forEach((chain, j) => {
        const { strand, guards, lift, links } = chain, from = strand.goal[i - 1], length = strand.lengths[i - 1] * strand.short;
        const h = a.copy(links[i - 1]).normalize().applyQuaternion(qBone.copy(toHips).slerp(qLevel, skirt.hang * Math.min(1, i * 0.6))), at = Math.atan2(h.x, h.z);
        // Cloth near a lifted leg runs along it, between two of them along the nearer one.
        const offs = legs.map(({ to }) => Math.atan2(Math.sin(to - at), Math.cos(to - at))), near = legs.map(({ up }, k) => up * Math.exp(-6 * Math.abs(offs[k]))), sum = near[0] + near[1] || 1;
        turns[j] = at + legs.reduce((s, { up }, k) => s + (near[k] / sum) * skirt.along * up * offs[k] * smooth((1.8 - Math.abs(offs[k])) / 1.1), 0);
        east[j] = Math.sin(turns[j]);
        north[j] = Math.cos(turns[j]);
        least[j] = Math.acos(Math.max(-1, Math.min(1, -h.y)));
        // Never over the top of her hips, whatever a leg does.
        most[j] = Math.max(least[j], Math.min(HIGHEST, Math.acos(Math.max(-1, Math.min(1, (from.y - top[i]) / length)))));
        const free = (angle: number, share = 1, close = 0) => {
          lead(j, angle, c);
          a.copy(from).addScaledVector(c, length * share);
          b.copy(from).addScaledVector(c, length * share * (i === 1 ? LAP : 0.5));
          if (a.y < skirt.floor) return false;
          for (let g = first; g < count; g++) {
            const { room, half } = guards[g], way = (j * count + g) * 6;
            if (this.dive(a.x, a.y, a.z, g, way, UNDER) > room[i] + close + 1e-4 || this.dive(b.x, b.y, b.z, g, way, UNDER) > Math.max(room[i], half[i] * calm[g]) + close + 1e-4) return false;
          }
          return true;
        };
        lift[i] = 0;
        if (free(least[j])) return;
        let low = least[j], high = low, found = false;
        while (high < most[j] && !found) {
          high = Math.min(most[j], high + 0.2);
          found = free(high);
          if (!found) low = high;
        }
        lift[i] = high - least[j];
        // Just below the highest it may go, it lies flat on her knee.
        if (!found && free(high, 1, FLAT)) return;
        if (!found) {
          if (chain.reach < 1 || strand.short < 1) return;
          let share = 0;
          for (let k = 1; k <= 8; k++) if (free(high, k / 8)) share = k / 8; else break;
          const { lengths } = strand, all = lengths.reduce((x, y) => x + y);
          chain.reach = (lengths.slice(0, i - 1).reduce((x, y) => x + y, 0) + share * lengths[i - 1]) / all;
          return;
        }
        for (let k = 0; k < 5; k++) {
          const middle = (low + high) / 2;
          if (free(middle)) high = middle; else low = middle;
        }
        lift[i] = high - least[j];
      });
      const moved = chains.map(() => true);
      for (let r = 0; ; r++) {
        // What has slid back to her lap doesn't pull its neighbours up.
        const all = chains.map(({ lift, strand }) => lift[i] * smooth((strand.short - 0.4) / 0.6));
        chains.forEach(({ strand, lift }, j) => {
          const side = (way: number, falls: number) => {
            let most = -9;
            for (let k = 1; k <= 4; k++) most = Math.max(most, all[(j + way * k + n) % n] - k * falls);
            return most;
          };
          lift[i] = Math.max(lift[i], side(1, skirt.tent), side(-1, skirt.tent), Math.min(side(1, taut), side(-1, taut)));
          lift[i] = Math.min(lift[i], most[j] - least[j]);
          a.copy(strand.goal[i - 1]).addScaledVector(lead(j, least[j] + lift[i], c), strand.lengths[i - 1] * strand.short);
          moved[j] = r === 0 || a.distanceToSquared(strand.goal[i]) > 1e-9;
          strand.goal[i].copy(a);
        });
        if (r === 3 || !moved.includes(true)) break;
        // The cloth between two chains has to be clear of her too.
        chains.forEach((one, j) => {
          if (!moved[j] && !moved[(j + 1) % n]) return;
          const next = (j + 1) % n, two = chains[next];
          let up = 0;
          for (let g = first; g < count; g++) {
            const deep = Math.max(this.between(j, i, g, 'goal'), this.centre(j, i, g, 'goal'));
            if (deep <= up) continue;
            // Only if lifting helps.
            const way = (j * count + g) * 6 + 3, angle = least[j] + one.lift[i] + 0.4, by = Math.cos(angle) * (ways[way] * east[j] + ways[way + 2] * north[j]) + Math.sin(angle) * ways[way + 1];
            if (by > 0.2) up = deep;
          }
          if (up) for (const x of [one, two]) x.lift[i] = Math.min(HIGHEST, x.lift[i] + up / (x.strand.lengths[i - 1] * x.strand.short));
        });
      }
    }
  }

  /** How deep the cloth halfway to the next chain is in something, compared with how it was modelled. */
  private between(j: number, i: number, g: number, where: 'pts' | 'goal') {
    const { guards, strand } = this.chains[j], p = strand[where][i], q = this.next(j).strand[where][i];
    return this.dive((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, g, (j * guards.length + g) * 6 + 3, where === 'goal' ? UNDER : BACK) - Math.max(this.bulge[i], guards[g].middle[i] * this.calm[g]);
  }
  /** The same half a link further up. */
  private centre(j: number, i: number, g: number, where: 'pts' | 'goal') {
    const { guards, strand } = this.chains[j], p = strand[where], q = this.next(j).strand[where], k = p[i], l = q[i], m = p[i - 1], n = q[i - 1];
    return this.dive((k.x + l.x + m.x + n.x) / 4, (k.y + l.y + m.y + n.y) / 4, (k.z + l.z + m.z + n.z) / 4, g, (j * guards.length + g) * 6 + 3, where === 'goal' ? UNDER : BACK) - Math.max(this.bulge[i], guards[g].inner[i] * this.calm[g]);
  }

  /** Puts right what the strands can't see alone: their distance, and the cloth between them, which has to stay off her legs too. Nothing gains speed by it. */
  private settle(rounds: number, most: number, dt: number) {
    const { chains, skirt } = this, last = chains[0].strand.pts.length - 1, n = chains.length;
    const before = chains.map(({ strand }) => strand.pts.map((p) => p.clone()));
    const clear = () => { for (const { strand: { pts } } of chains) for (let i = 1; i <= last; i++) pts[i].y = Math.max(skirt.floor, Math.min(this.top[i], pts[i].y)); };
    const { length } = chains[0].guards, { seen } = this, moved = chains.map(() => true);
    // Most of what could be in the way of a chain is nowhere near it.
    const near = chains.map(({ strand: { pts }, guards }) => guards.map(({ rod }) => rounds > ROUNDS || pts.some((p) => beside(p, rod) < (Math.max(rod.r, rod.end) + NEAR) ** 2)));
    for (let r = 0; r < rounds; r++) {
      for (let i = 1; i <= last; i++) for (let j = 0; j < n; j++) {
        const p = chains[j].strand.pts[i], q = this.next(j).strand.pts[i], far = p.distanceTo(q), rest = this.gaps[j][i];
        const aim = chains[j].strand.goal[i].distanceTo(this.next(j).strand.goal[i]), due = Math.min(Math.max(rest, aim) * skirt.gap[1], Math.max(Math.min(rest, aim) * skirt.gap[0], far));
        if (due === far) continue;
        a.subVectors(q, p).multiplyScalar(((far - due) / (far || 1e-4)) * 0.5);
        p.add(a);
        q.sub(a);
      }
      for (const { strand: { pts, lengths, short } } of chains) for (let i = 1; i <= last; i++) {
        a.subVectors(pts[i], pts[i - 1]).setLength(lengths[i - 1] * short);
        pts[i].copy(pts[i - 1]).add(a);
      }
      // What hasn't moved since it was last looked at is still all right.
      chains.forEach(({ strand: { pts } }, j) => {
        moved[j] = r === 0 || pts.some((p, i) => p.distanceToSquared(seen[j][i]) > 1e-8);
        if (moved[j]) pts.forEach((p, i) => seen[j][i].copy(p));
      });
      for (let g = 0; g < length; g++) for (let j = 0; j < n; j++) {
        const next = (j + 1) % n;
        if ((!moved[j] && !moved[next]) || (!near[j][g] && !near[next][g])) continue;
        const { way, room, half } = chains[j].guards[g], p = chains[j].strand.pts, q = this.next(j).strand.pts, at = (j * length + g) * 6;
        c.fromArray(this.ways, at + 3);
        for (let i = 1; i <= last; i++) {
          const m = p[i], o = p[i - 1];
          let deep = this.dive(m.x, m.y, m.z, g, at, BACK) - room[i];
          if (deep > 0) m.addScaledVector(way, deep);
          deep = this.dive((m.x + o.x) / 2, (m.y + o.y) / 2, (m.z + o.z) / 2, g, at, BACK) - Math.max(room[i], room[i - 1], half[i] * this.calm[g]);
          if (deep > 0) {
            p[i].addScaledVector(way, i > 1 ? deep : 2 * deep);
            if (i > 1) p[i - 1].addScaledVector(way, deep);
          }
          deep = this.between(j, i, g, 'pts');
          if (deep > 0) {
            p[i].addScaledVector(c, deep);
            q[i].addScaledVector(c, deep);
          }
          if (i === 1) continue;
          deep = this.centre(j, i, g, 'pts');
          if (deep > 0) for (const x of [p[i], q[i], p[i - 1], q[i - 1]]) x.addScaledVector(c, deep);
        }
      }
      clear();
    }
    // What a leg meets within a single frame doesn't get out of its way at once.
    let late = 0;
    for (const { strand: { pts }, was } of chains) for (let i = 1; i <= last; i++) {
      a.subVectors(pts[i], pts[0]).sub(was[i]);
      const far = a.length();
      if (far <= most) continue;
      pts[i].addScaledVector(a, most / far - 1);
      late = Math.max(late, far - most);
    }
    this.late = Math.max(this.late * Math.exp(-LAG[1] * dt), smooth(late / LAG[0]));
    clear();
    for (const { strand: { pts }, was } of chains) pts.forEach((p, i) => was[i].subVectors(p, pts[0]));
    chains.forEach(({ strand: { pts, old } }, j) => pts.forEach((p, i) => old[i].add(p).sub(before[j][i])));
  }

  /** Moves the bones to where the strands are now. */
  private pose(group: THREE.Matrix4) {
    inverse.copy(group).invert();
    const n = this.chains.length;
    this.chains.forEach(({ strand: { pts, lengths }, bones }, j) => bones.forEach((bone, k) => {
      const i = k + 1, room = this.line - pts[i].y, gap = (this.gaps[j][i] + this.gaps[(j + n - 1) % n][i]) / 4, link = lengths[k] / 2;
      this.frame(j, i, qBone, (0.6 * room) / gap);
      const flat = 1 - (1 - SPREAD) * smooth((along.y - this.falls[j][k] - 0.03) / 0.4);
      // Next to a chain that hangs much lower the cloth it carries would reach over the top of her hips.
      const over = gap * Math.abs(round.y) + link * Math.abs(along.y) + this.skirt.folds[1] * flat * Math.abs(away.y) - room - 0.004;
      bone.matrix.makeRotationFromQuaternion(this.frames[j][k]).premultiply(frame.makeScale(1, 1, flat)).premultiply(frame.makeRotationFromQuaternion(qBone));
      bone.matrix.setPosition(a.copy(pts[i]).setY(pts[i].y - Math.max(0, over))).premultiply(inverse);
    }));
  }
}
