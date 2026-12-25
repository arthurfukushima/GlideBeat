// Swings a skirt: a closed ring of strands (strand.ts) that hang on her hips, keep together, and lie on her legs. Settings are in skirt.ts.

import * as THREE from 'three';
import type { DancerModel } from './model.ts';
import { chainsOf, type Skirt } from './skirt.ts';
import { depth, type Guard, type Rod, Strand } from './strand.ts';

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DOWN = vec(0, -1, 0), UP = vec(0, 1, 0);
/** Rounds of putting everything right after each step. */
const ROUNDS = 4;
/** The furthest a link is lifted from hanging down, in radians. */
const HIGHEST = 2;
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

interface Limb { rod: Rod; from: THREE.Bone; to: THREE.Bone; /** Direction at rest. */ rest: THREE.Vector3; leg: boolean; thigh: boolean; turn: THREE.Quaternion }
interface Chain {
  strand: Strand; bones: THREE.Bone[];
  /** Its root seen from the hips. */
  root: THREE.Vector3; place: THREE.Vector3;
  /** How far each link is lifted from hanging, in radians. */
  lift: number[];
  /** Which way is out, at rest and now. */
  out: THREE.Vector3; now: THREE.Vector3;
  /** Links as modelled, and opened by turning. */
  drawn: THREE.Vector3[]; links: THREE.Vector3[];
  guards: Guard[];
}

const a = vec(), b = vec(), c = vec(), along = vec(), round = vec(), away = vec();
const qHips = new THREE.Quaternion(), qWorld = new THREE.Quaternion(), qLevel = new THREE.Quaternion(), qTurn = new THREE.Quaternion(), qBone = new THREE.Quaternion();
const frame = new THREE.Matrix4(), inverse = new THREE.Matrix4(), identity = new THREE.Matrix4();

export class Cloth {
  readonly skirt: Skirt;
  readonly chains: Chain[];
  private readonly hips: THREE.Bone;
  private readonly pelvis: { rod: Rod; at: THREE.Vector3; to: THREE.Vector3 }[];
  private readonly limbs: Limb[];
  /** Distance of neighbours at rest, and how far the cloth between them bulges beyond a straight line. */
  private readonly gaps: number[][];
  private readonly bulge: number[];
  /** Turns the frame of each bone at rest upright. */
  private readonly frames: THREE.Quaternion[][];
  /** Which way each chain leads now. */
  private readonly turns: number[] = [];
  /** How far from straight down its link would hang. */
  private readonly least: number[] = [];
  private heading = 0;
  private speed = 0;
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
    const limb = (from: string, to: string, r: number, end: number, leg: boolean): Limb => ({ rod: rod(at(from), at(to), r, end), from: model.bone(from), to: model.bone(to), rest: at(to).clone().sub(at(from)).normalize(), leg, thigh: from.startsWith('thigh'), turn: new THREE.Quaternion() });
    this.limbs = ['L', 'R'].flatMap((s) => [
      limb(`fore${s}`, `hand${s}`, over.arm, over.arm, false), limb(`hand${s}`, `middle${s}2`, over.arm, over.arm * 0.8, false),
      limb(`thigh${s}`, `shin${s}`, ...over.thigh, true), limb(`shin${s}`, `foot${s}`, ...over.shin, true),
    ]);
    const ring = chainsOf(skirt, model.rest), n = ring.length;
    this.chains = ring.map(({ bones, shape }, i) => {
      const out = vec(Math.sin((2 * Math.PI * i) / n), 0, Math.cos((2 * Math.PI * i) / n)), strand = new Strand(shape, skirt);
      const guard = (rod: Rod, way: THREE.Vector3): Guard => ({ rod, way, room: shape.map((p) => depth(p, rod, way)) });
      const guards = [...this.limbs.map(({ rod, leg }) => guard(rod, out.clone().multiplyScalar(leg ? 1 : -1))), ...this.pelvis.map(({ rod }) => guard(rod, out.clone()))];
      strand.guards = guards;
      return { strand, bones: bones.map((name) => model.bone(name)), root: shape[0].clone().sub(hips), place: shape[0].clone(), lift: shape.map(() => 0), out, now: out.clone(), drawn: strand.links.map((l) => l.clone()), links: strand.links.map((l) => l.clone()), guards };
    });
    this.gaps = this.chains.map(({ strand }, j) => strand.pts.map((p, i) => p.distanceTo(this.next(j).strand.pts[i])));
    this.bulge = this.chains[0].strand.pts.map((_, i) => (this.gaps.reduce((s, g) => s + g[i], 0) / n) * Math.tan(Math.PI / n / 2) * 0.5);
    this.frames = this.chains.map((_, j) => this.chains[j].bones.map((_, k) => this.frame(j, k + 1, new THREE.Quaternion()).invert()));
  }

  private next(j: number) {
    return this.chains[(j + 1) % this.chains.length];
  }

  /** How the cloth lies at a point: down along its chain, and round to its neighbours. */
  private frame(j: number, i: number, out: THREE.Quaternion) {
    const { pts } = this.chains[j].strand, n = this.chains.length;
    along.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[i - 1]).normalize();
    round.subVectors(this.chains[(j + 1) % n].strand.pts[i], this.chains[(j + n - 1) % n].strand.pts[i]);
    round.addScaledVector(along, -round.dot(along)).normalize();
    return out.setFromRotationMatrix(frame.makeBasis(round, along, away.crossVectors(round, along)));
  }

  /** `trousers`: she wears some under it. `group`: her place in the world. */
  update(dt: number, trousers: boolean, group: THREE.Matrix4) {
    const { chains, skirt, hips } = this, { over } = skirt, extra = trousers ? skirt.trousers : 0;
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
    for (const { rod, from, to, rest, turn, leg, thigh } of this.limbs) {
      rod.at.copy(from.position).applyMatrix4(group);
      rod.to.copy(to.position).applyMatrix4(group);
      if (leg) {
        const [r, end] = thigh ? over.thigh : over.shin;
        rod.r = r + extra;
        rod.end = end + extra;
      }
      // Cloth in front of a leg stays on top of it when the leg goes up.
      turn.setFromUnitVectors(a.copy(rest).applyQuaternion(qHips), b.subVectors(rod.to, rod.at).normalize()).multiply(qHips);
    }
    const rods = [...this.limbs.map((l) => l.rod), ...this.pelvis.map((p) => p.rod)];
    const jumped = !this.started || rods[0].at.distanceTo(rods[0].wasAt) > 0.9;
    if (jumped) for (const r of rods) { r.wasAt.copy(r.at); r.wasTo.copy(r.to); }
    for (const { out, guards, now } of chains) {
      now.copy(out).applyQuaternion(qHips);
      this.limbs.forEach(({ turn, leg }, i) => (leg ? guards[i].way.copy(out).applyQuaternion(turn) : guards[i].way.copy(now).negate()));
      this.pelvis.forEach((_, i) => guards[this.limbs.length + i].way.copy(now));
    }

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
    this.aim(qHips);
    for (const { strand, place } of chains) strand.move(place, dt, []);
    Strand.link(chains.map((l) => l.strand), skirt.linked, dt, true);
    this.settle(jumped ? 30 : ROUNDS);
    if (typeof location !== 'undefined' && location.search.includes('goal') || (globalThis as any).GOAL) for (const { strand } of chains) strand.pts.forEach((p, i) => p.copy(strand.goal[i])); // TEMP
    for (const r of rods) { r.wasAt.copy(r.at); r.wasTo.copy(r.to); }
    this.started = true;
    this.pose(group);
  }

  /** Where everything would come to rest: each link hangs, or is lifted outwards as far as what is under it needs, a leg, her hips or the floor.
   *  Its neighbours hang from it in turn, so a lifted knee spans the skirt like a tent. */
  private aim(toHips: THREE.Quaternion) {
    const { chains, skirt } = this, n = chains.length, last = chains[0].strand.pts.length - 1;
    // Cloth near a lifted leg runs along it.
    const legs = this.limbs.filter((l) => l.leg && l.thigh).map(({ rod }) => {
      a.subVectors(rod.to, rod.at).normalize();
      return { to: Math.atan2(a.x, a.z), up: smooth(Math.acos(Math.max(-1, Math.min(1, -a.y))) / 1.4) };
    });
    const { turns, least } = this, lead = (j: number, angle: number, out: THREE.Vector3) => out.set(Math.sin(turns[j]) * Math.sin(angle), -Math.cos(angle), Math.cos(turns[j]) * Math.sin(angle));
    for (const { strand, place } of chains) strand.goal[0].copy(place);
    for (let i = 1; i <= last; i++) {
      chains.forEach(({ strand, guards, lift, links }, j) => {
        const from = strand.goal[i - 1], length = strand.lengths[i - 1], h = a.copy(links[i - 1]).applyQuaternion(qBone.copy(toHips).slerp(qLevel, skirt.hang * Math.min(1, i * 0.6)));
        const at = Math.atan2(h.x, h.z);
        turns[j] = at + legs.reduce((s, { to, up }) => {
          const off = Math.atan2(Math.sin(to - at), Math.cos(to - at));
          return s + skirt.along * up * off * Math.max(0, 1 - Math.abs(off) / 1.6);
        }, 0);
        least[j] = Math.acos(Math.max(-1, Math.min(1, -h.y / length)));
        const free = (angle: number) => {
          lead(j, angle, c);
          a.copy(from).addScaledVector(c, length);
          b.copy(from).addScaledVector(c, length / 2);
          if (a.y < skirt.floor) return false;
          return guards.every(({ rod, way, room }, g) => this.limbs[g]?.leg === false || (depth(a, rod, way) <= room[i] + 1e-4 && (i === 1 || depth(b, rod, way) <= Math.max(room[i], room[i - 1]) + 1e-4)));
        };
        lift[i] = 0;
        if (free(least[j])) return;
        let low = least[j], high = low;
        while (high < HIGHEST) {
          high = Math.min(HIGHEST, high + 0.2);
          if (free(high)) break;
          low = high;
        }
        for (let k = 0; k < 5; k++) {
          const middle = (low + high) / 2;
          if (free(middle)) high = middle; else low = middle;
        }
        lift[i] = high - least[j];
      });
      for (let r = 0; r < 3; r++) {
        const all = chains.map(({ lift }) => lift[i]);
        chains.forEach(({ strand, lift }, j) => {
          for (let k = 1 - n / 2; k <= n / 2; k++) lift[i] = Math.max(lift[i], all[(j + k + n) % n] - Math.abs(k) * skirt.tent);
          strand.goal[i].copy(strand.goal[i - 1]).addScaledVector(lead(j, least[j] + lift[i], c), strand.lengths[i - 1]);
        });
        // The cloth between two chains has to be clear of her too.
        chains.forEach((one, j) => {
          const two = this.next(j);
          a.addVectors(one.strand.goal[i], two.strand.goal[i]).multiplyScalar(0.5);
          one.guards.forEach(({ rod, way, room }, g) => {
            if (this.limbs[g]?.leg === false) return;
            c.addVectors(way, two.guards[g].way).normalize();
            const deep = depth(a, rod, c) - this.bulge[i] - Math.max(room[i], two.guards[g].room[i]);
            if (deep > 0) for (const x of [one, two]) x.lift[i] = Math.min(HIGHEST - 0.1, x.lift[i] + deep / one.strand.lengths[i - 1]);
          });
        });
      }
      for (const { strand } of chains) strand.links[i - 1].subVectors(strand.goal[i], strand.goal[i - 1]);
    }
  }

  /** Puts right what the strands can't see alone: their distance, and the cloth between them, which has to stay off her legs too. Nothing gains speed by it. */
  private settle(rounds: number) {
    const { chains, skirt } = this, last = chains[0].strand.pts.length - 1, n = chains.length;
    const before = chains.map(({ strand }) => strand.pts.map((p) => p.clone()));
    const { length } = chains[0].guards;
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
      for (let g = 0; g < length; g++) for (let j = 0; j < n; j++) {
        const one = chains[j], two = this.next(j), { rod, way, room } = one.guards[g], other = two.guards[g];
        c.addVectors(way, other.way).normalize();
        for (let i = 1; i <= last; i++) {
          const p = one.strand.pts, q = two.strand.pts;
          let deep = depth(p[i], rod, way) - room[i];
          if (deep > 0) p[i].addScaledVector(way, deep);
          deep = depth(a.addVectors(p[i], p[i - 1]).multiplyScalar(0.5), rod, way) - Math.max(room[i], room[i - 1]);
          if (deep > 0) {
            p[i].addScaledVector(way, i > 1 ? deep : 2 * deep);
            if (i > 1) p[i - 1].addScaledVector(way, deep);
          }
          deep = depth(a.addVectors(p[i], q[i]).multiplyScalar(0.5), rod, c) - this.bulge[i] - Math.max(room[i], other.room[i]);
          if (deep > 0) {
            p[i].addScaledVector(c, deep);
            q[i].addScaledVector(c, deep);
          }
          if (i === 1) continue;
          deep = depth(a.addVectors(p[i], q[i]).add(p[i - 1]).add(q[i - 1]).multiplyScalar(0.25), rod, c) - this.bulge[i] - Math.max(room[i], other.room[i], room[i - 1], other.room[i - 1]);
          if (deep > 0) for (const x of [p[i], q[i], p[i - 1], q[i - 1]]) x.addScaledVector(c, deep);
        }
      }
      for (const { strand: { pts } } of chains) for (const p of pts) p.y = Math.max(p.y, skirt.floor);
    }
    chains.forEach(({ strand: { pts, old } }, j) => pts.forEach((p, i) => old[i].add(p).sub(before[j][i])));
  }

  /** Moves the bones to where the strands are now. */
  private pose(group: THREE.Matrix4) {
    inverse.copy(group).invert();
    qWorld.setFromRotationMatrix(group).invert();
    this.chains.forEach(({ strand, bones }, j) => bones.forEach((bone, k) => {
      bone.position.copy(strand.pts[k + 1]).applyMatrix4(inverse);
      this.frame(j, k + 1, qBone).multiply(this.frames[j][k]);
      bone.quaternion.copy(qWorld).multiply(qBone);
    }));
  }

  /** Back to how it was modelled, for a dancer who has taken it off. */
  reset() {
    this.started = false;
    void identity;
  }
}
