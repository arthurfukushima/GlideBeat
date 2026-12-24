// Draws a boss battle: puts her and the giant into the poses the fight asks for, and leads the fist, knee
// or heel of whoever strikes to the exact spot where it meets the other one.

import * as THREE from 'three';
import type { Dancer, Lead } from '../dancer/dancer.ts';
import { Giant } from '../fight/boss.ts';
import { ballAt, ballPast, ballRadius, type Build, clearance, HER, HIM, type Limb, limbJoints, meet, type Part, sideways } from '../fight/contact.ts';
import type { Actor, Duel, Grip, Hit } from '../fight/duel.ts';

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
const tmp = v();

/** What was measured when a blow landed. */
export interface Touch extends Hit { hers: boolean; gap: number }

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

  constructor(dancer: Dancer) {
    this.dancer = dancer;
  }

  start() {
    this.acts = -1;
    this.touches.length = 0;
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
   * Draws both. The scene is centred on (cx, cz). `land` is told where a blow meets the body, in the scene.
   */
  draw(duel: Duel, cx: number, cz: number, beat: number, dt: number, energy: number, land: (hit: Hit, hers: boolean, at: THREE.Vector3) => void) {
    const { steer, giant, dancer } = this;
    const { grip, her, him, now } = duel;
    steer.grip = grip;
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
    if (!grip) return;
    const gap = steer.measure(hers ? dancer.joints : giant.joints, this.where);
    // A blow that is dodged must not touch her on its whole way.
    if (grip !== this.last) this.closest = Infinity;
    this.last = grip;
    if (grip.dodged && grip.k > 0.5) this.closest = Math.min(this.closest, gap);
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

  private her(a: Actor, cx: number, cz: number, now: number, beat: number, dt: number, energy: number) {
    const { dancer, rail } = this;
    if (a.acts !== this.acts) {
      this.acts = a.acts;
      dancer.freeze(a.pose, a.start, a.blend, a.snap);
    }
    rail.x = a.x - cx;
    rail.y = a.y;
    rail.z = a.z - cz;
    rail.yaw = a.yaw;
    rail.flip = -a.tilt;
    dancer.pulse(a.flash * 0.8);
    dancer.update(now, beat, dt, energy);
  }

  private him(a: Actor, cx: number, cz: number, now: number, dt: number) {
    this.giant.update(a, a.x - cx, a.z - cz, now, dt);
  }
}
