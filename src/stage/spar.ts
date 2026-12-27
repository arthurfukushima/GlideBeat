// Draws a boss battle: puts her and the giant into the poses the fight asks for, and leads the fist, knee
// or heel of whoever strikes to the exact spot where it meets the other one.

import * as THREE from 'three';
import type { Dancer } from '../dancer/dancer.ts';
import { J, type Lead } from '../dancer/joints.ts';
import { Giant } from '../fight/boss.ts';
import { ballAt, ballPast, ballRadius, type Build, clearance, HER, HIM, type Limb, limbJoints, meet, type Part, sideOf, sideways } from '../fight/contact.ts';
import type { Actor, Duel, Grip, Hit, Missile } from '../fight/duel.ts';

const v = () => new THREE.Vector3();
const WHOLE: Part[] = ['head', 'chest', 'belly', 'arm0', 'arm1', 'shin0', 'shin1'];
/** Furthest a limb is led away from its pose, and a body from its place, in metres. */
const REACH = 0.62;
const STEP = 0.6;

/** Leads the limbs of a striker to the body of the other one. */
class Steer implements Lead {
  grip: Grip | null = null;
  me: Build = HER;
  you: Build = HIM;
  yaw = 0;
  /** The joints of whoever is struck. */
  target: readonly THREE.Vector3[] = [];
  private readonly ball = v();
  private readonly at = v();
  private readonly side = v();

  private goal(l: Limb, j: readonly THREE.Vector3[]) {
    const { grip, me, you } = this;
    ballAt(j, me, l, this.ball);
    meet(this.ball, j[limbJoints(me, l).root], sideways(grip!.from, me, this.yaw, this.side), ballRadius(me, l), this.target, you, grip!.parts, this.at);
    return this.at;
  }

  limb(end: number, j: readonly THREE.Vector3[], out: THREE.Vector3) {
    const { grip, me } = this;
    if (!grip || grip.dodged || grip.k <= 0) return false;
    const l = grip.limbs.find((q) => (q.kind === 'hand' || q.kind === 'foot') && limbJoints(me, q).end === end);
    if (!l) return false;
    const to = this.goal(l, j);
    // The fist sits past the wrist, along a forearm that turns with it: two rounds settle that.
    const { mid } = limbJoints(me, l);
    out.copy(to).sub(this.ball).add(j[end]);
    for (let i = 0; i < 2; i++) {
      tmp.subVectors(out, j[mid]).setLength(ballPast(me, l));
      out.subVectors(to, tmp);
    }
    tmp.subVectors(out, j[end]).clampLength(0, REACH).multiplyScalar(grip.k);
    out.copy(j[end]).add(tmp);
    return true;
  }

  /** What the limb couldn't make up for, the whole body does. */
  body(j: readonly THREE.Vector3[], out: THREE.Vector3) {
    const { grip } = this;
    if (!grip || grip.dodged || grip.k <= 0) return false;
    const l = grip.limbs[0];
    const to = this.goal(l, j);
    out.subVectors(to, this.ball).multiplyScalar(grip.k).clampLength(0, STEP);
    return true;
  }

  /** Metres between the two surfaces, and where they meet. */
  measure(j: readonly THREE.Vector3[], out: THREE.Vector3) {
    const { grip, me, you } = this;
    let best = Infinity;
    for (const l of grip!.limbs) {
      ballAt(j, me, l, this.ball);
      const d = clearance(this.ball, ballRadius(me, l), this.target, you, grip!.dodged ? WHOLE : grip!.parts);
      if (d >= best) continue;
      best = d;
      out.copy(this.ball);
    }
    return best;
  }
}
const tmp = v(), tmp2 = v();

/** What was measured when a blow landed. */
export interface Touch extends Hit { hers: boolean; gap: number }

/** The way of a spell, in metres of the fight: it leaves the hands at `from` and is due at `to`. */
export interface Flight { from: THREE.Vector3; to: THREE.Vector3; at: THREE.Vector3; dir: THREE.Vector3; loose: boolean; aimed: boolean; hers: boolean }
/** Half the width of a blade, and how thick each of them is. */
const EDGE = 0.45;
const THICK: Partial<Record<Missile['spell'], number>> = { scythe: 0.03, lance: 0.05, quake: 0.12 };

/** The middle of what a spell is aimed at. */
export function aim(parts: readonly Part[], b: Build, j: readonly THREE.Vector3[], out: THREE.Vector3) {
  out.set(0, 0, 0);
  for (const p of parts) {
    if (p === 'head') tmp.copy(j[J.head]);
    else if (p === 'arm0' || p === 'arm1') tmp.lerpVectors(j[J.elbow + sideOf(b, p === 'arm0' ? 0 : 1)], j[J.wrist + sideOf(b, p === 'arm0' ? 0 : 1)], 0.6);
    else if (p === 'shin0' || p === 'shin1') tmp.lerpVectors(j[J.knee + sideOf(b, p === 'shin0' ? 0 : 1)], j[J.ankle + sideOf(b, p === 'shin0' ? 0 : 1)], 0.5);
    else tmp.lerpVectors(j[J.waist], j[J.neck], p === 'chest' ? 0.55 : 0.1);
    out.addScaledVector(tmp, 1 / parts.length);
  }
  return out;
}

export class Spar {
  readonly giant = new Giant();
  readonly dancer: Dancer;
  private readonly steer = new Steer();
  private acts = -1;
  /** Metres between fist and body at every contact so far, for tests and tuning. */
  readonly touches: Touch[] = [];
  private readonly rail = { x: 0, y: 0, z: 0, yaw: 0, flip: 0 };
  private readonly where = v();
  private closest = Infinity;
  private last: Grip | null = null;
  /** Every spell in the air, by its number. */
  readonly flights = new Map<number, Flight>();
  /** What the scene is centred on. */
  private readonly centre = v();

  constructor(dancer: Dancer) {
    this.dancer = dancer;
  }

  start() {
    this.acts = -1;
    this.touches.length = 0;
    this.flights.clear();
    this.dancer.rail = this.rail;
    this.giant.reset();
    this.giant.group.visible = true;
  }

  stop() {
    this.dancer.rail = this.dancer.lead = null;
    this.dancer.holdPose = null;
    this.dancer.goTo(0, 0);
    this.dancer.faceTo(0);
    this.giant.group.visible = false;
  }

  /**
   * Draws both. The scene is centred on `c`. `land` is told where a blow meets the body, in the scene.
   */
  draw(duel: Duel, c: { x: number; y: number; z: number }, beat: number, dt: number, energy: number, land: (hit: Hit, hers: boolean, at: THREE.Vector3) => void) {
    const { steer, giant, dancer } = this;
    const { grip, her, him, now } = duel;
    this.centre.copy(c);
    const { x: cx, z: cz } = c;
    // Nobody has to be led anywhere to throw something.
    steer.grip = grip?.spell ? null : grip;
    const hers = grip?.hers ?? true;
    // Whoever is struck comes first: the other one aims at where they really are.
    if (hers) {
      giant.lead = null;
      this.him(him, cx, cz, now, dt);
      Object.assign(steer, { me: HER, you: HIM, yaw: her.yaw, target: giant.joints });
      dancer.lead = steer;
      this.her(her, cx, cz, now, beat, dt, energy);
    } else {
      dancer.lead = null;
      this.her(her, cx, cz, now, beat, dt, energy);
      Object.assign(steer, { me: HIM, you: HER, yaw: him.yaw, target: dancer.joints });
      giant.lead = steer;
      this.him(him, cx, cz, now, dt);
    }
    this.fly(duel);
    if (!grip) return;
    const gap = grip.spell ? this.pass(grip) : steer.measure(hers ? dancer.joints : giant.joints, this.where);
    // A blow that is dodged must not touch her on its whole way.
    if (grip !== this.last) this.closest = Infinity;
    this.last = grip;
    if (grip.dodged && grip.k > (grip.spell ? 0 : 0.5)) this.closest = Math.min(this.closest, gap);
    const { hit } = grip;
    if (!hit) {
      const touch = this.touches[this.touches.length - 1];
      if (grip.dodged && touch?.kind === 'dodge' && !duel.coming) touch.gap = this.closest;
      return;
    }
    grip.hit = null;
    this.touches.push({ ...hit, hers, gap });
    if (this.touches.length > 2000) this.touches.shift();
    land(hit, hers, this.where);
  }

  /** Moves every spell along. It is aimed at her until she jumps out of the way. */
  private fly(duel: Duel) {
    const { flights, centre } = this;
    for (const id of flights.keys()) if (!duel.missiles.some((m) => m.id === id)) flights.delete(id);
    for (const m of duel.missiles) {
      let f = flights.get(m.id);
      if (!f) flights.set(m.id, (f = { from: v(), to: v(), at: v(), dir: v(), loose: false, aimed: false, hers: m.hers }));
      const [me, mine] = m.hers ? [HER, this.dancer.joints] : [HIM, this.giant.joints];
      const [you, theirs, foe] = m.hers ? [HIM, this.giant.joints, duel.him] : [HER, this.dancer.joints, duel.her];
      if (!f.loose) {
        f.from.set(0, 0, 0);
        for (const l of m.limbs) f.from.addScaledVector(ballAt(mine, me, l, tmp2), 1 / m.limbs.length);
        f.from.add(centre);
        f.loose = m.u !== null;
      }
      if (!m.dodged || !f.aimed) {
        f.aimed = true;
        aim(m.parts, you, theirs, f.to).add(centre);
        // Blades keep to their own height.
        if (THICK[m.spell]) f.to.set(foe.x, foe.y + m.high, foe.z);
        f.dir.subVectors(f.to, f.from).normalize();
        f.to.addScaledVector(f.dir, -0.12 * you.size);
      }
      if (m.spell === 'quake') f.from.y = f.to.y;
      f.at.lerpVectors(f.from, f.to, m.u ?? 0);
    }
  }

  /** Metres between a blade and whoever it passes, and where that is. */
  private pass(grip: Grip) {
    const { where, centre } = this;
    const [you, theirs] = grip.hers ? [HIM, this.giant.joints] : [HER, this.dancer.joints];
    const m = grip.missile;
    const f = m && this.flights.get(m.id);
    if (!m || !f || !grip.dodged) {
      aim(grip.parts, you, theirs, where);
      if (f) where.addScaledVector(f.dir, -0.12);
      return 0;
    }
    where.subVectors(f.at, centre);
    const wide = m.spell === 'lance' ? 0 : EDGE;
    let best = Infinity;
    for (const s of [-1, -0.5, 0, 0.5, 1]) {
      tmp2.copy(where);
      tmp2.x -= f.dir.z * s * wide;
      tmp2.z += f.dir.x * s * wide;
      best = Math.min(best, clearance(tmp2, THICK[m.spell] ?? 0.1, theirs, you, WHOLE));
    }
    return best;
  }

  private her(a: Actor, cx: number, cz: number, now: number, beat: number, dt: number, energy: number) {
    const { dancer, rail } = this;
    if (a.acts !== this.acts) {
      this.acts = a.acts;
      dancer.freeze(a.pose, a.start, a.blend, a.snap);
    }
    rail.x = a.x - cx;
    rail.y = a.y - this.centre.y;
    rail.z = a.z - cz;
    rail.yaw = a.yaw;
    rail.flip = -a.tilt;
    dancer.pulse(a.flash * 0.8);
    dancer.update(now, beat, dt, energy);
  }

  private him(a: Actor, cx: number, cz: number, now: number, dt: number) {
    this.giant.update(a, a.x - cx, a.y - this.centre.y, a.z - cz, now, dt);
  }
}
