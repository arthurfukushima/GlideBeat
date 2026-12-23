import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Judge } from '../game/scoring.ts';
import { Face, type Mood } from './face.ts';
import { faceGeometry, hairGeometry, HEAD_R, skullGeometry } from './head.ts';
import { Loft, tube } from './loft.ts';
import { look, outline, toon, type ToonOptions } from './materials.ts';
import { MOVES, type Move } from './moves.ts';
import { type HandPose, type HandShape, type Pose, POSES, type V3 } from './poses.ts';

const DEG = Math.PI / 180;
const HIP_Y = 0.8;
const ANKLE = 0.085;
const THIGH = 0.355;
const SHIN = 0.35;
const UPPER = 0.225;
const FORE = 0.215;
const ARM = UPPER + FORE;

const vec = (v?: V3) => new THREE.Vector3(...(v ?? [0, 0, 0]));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

interface Foot { x: number; z: number; up: number; yaw: number; toe: number }
/** Fully resolved body configuration; blending happens between two of these. */
interface Body {
  hip: THREE.Vector3; hipR: THREE.Vector3; chest: THREE.Vector3; head: THREE.Vector3;
  hand: [THREE.Vector3, THREE.Vector3];
  elbow: [THREE.Vector3, THREE.Vector3];
  foot: [Foot, Foot];
}
const newBody = (): Body => ({
  hip: vec(), hipR: vec(), chest: vec(), head: vec(),
  hand: [vec([-0.2, -0.3, 0]), vec([0.2, -0.3, 0])], elbow: [vec([-1, 0, 0]), vec([1, 0, 0])],
  foot: [{ x: -0.13, z: 0, up: 0, yaw: 0, toe: 0 }, { x: 0.13, z: 0, up: 0, yaw: 0, toe: 0 }],
});
function copyBody(to: Body, from: Body) {
  to.hip.copy(from.hip); to.hipR.copy(from.hipR); to.chest.copy(from.chest); to.head.copy(from.head);
  for (const i of [0, 1] as const) {
    to.hand[i].copy(from.hand[i]);
    to.elbow[i].copy(from.elbow[i]);
    Object.assign(to.foot[i], from.foot[i]);
  }
}

/** Springy strand simulated in world space, used for the ponytail. */
class Strand {
  readonly pts: THREE.Vector3[] = [];
  private readonly old: THREE.Vector3[] = [];
  private readonly seg: number;
  private started = false;
  constructor(n: number, seg: number) {
    this.seg = seg;
    for (let i = 0; i < n; i++) {
      this.pts.push(vec());
      this.old.push(vec());
    }
  }
  step(anchor: THREE.Vector3, dir: THREE.Vector3, dt: number, spheres: [THREE.Vector3, number][]) {
    const { pts, old, seg } = this;
    if (!this.started || pts[0].distanceTo(anchor) > 0.9) {
      pts.forEach((p, i) => { p.copy(anchor).addScaledVector(dir, seg * i); old[i].copy(p); });
      this.started = true;
    }
    const steps = Math.min(4, Math.max(1, Math.round(dt * 120)));
    const h = Math.min(dt, 1 / 30) / steps;
    const prev = pts[0].clone();
    for (let s = 1; s <= steps; s++) {
      pts[0].lerpVectors(prev, anchor, s / steps);
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        const vx = (p.x - old[i].x) * 0.985, vy = (p.y - old[i].y) * 0.985, vz = (p.z - old[i].z) * 0.985;
        old[i].copy(p);
        p.x += vx; p.y += vy - 8.5 * h * h; p.z += vz;
      }
      for (let it = 0; it < 3; it++) {
        // The first link is stiff so the tail springs up and back before it falls.
        pts[1].lerp(tmpA.copy(pts[0]).addScaledVector(dir, seg), 0.5);
        for (let i = 1; i < pts.length; i++) {
          tmpA.subVectors(pts[i], pts[i - 1]);
          const d = tmpA.length() || 1e-4;
          tmpA.multiplyScalar((d - seg) / d);
          if (i === 1) pts[i].sub(tmpA);
          else { pts[i].addScaledVector(tmpA, -0.6); pts[i - 1].addScaledVector(tmpA, 0.4); }
        }
        pts[0].lerpVectors(prev, anchor, s / steps);
        for (const [c, r] of spheres) {
          for (let i = 2; i < pts.length; i++) {
            tmpA.subVectors(pts[i], c);
            const d = tmpA.length();
            if (d < r) pts[i].copy(c).addScaledVector(tmpA, r / (d || 1e-4));
          }
        }
        for (const p of pts) if (p.y < 0.03) p.y = 0.03;
      }
    }
  }
}

const tmpA = vec(), tmpB = vec(), tmpC = vec(), tmpD = vec();
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
const quat = (v: THREE.Vector3, out: THREE.Quaternion) => out.setFromEuler(eul.set(v.x * DEG, v.y * DEG, v.z * DEG));

/** Two-bone inverse kinematics: writes the middle joint and the reachable end point. */
function solve(from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) {
  tmpA.subVectors(to, from);
  const d = Math.min((a + b) * 0.998, Math.max(Math.abs(a - b) + 0.02, tmpA.length()));
  tmpA.normalize();
  end.copy(from).addScaledVector(tmpA, d);
  const along = (a * a - b * b + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, a * a - along * along));
  tmpB.copy(pole).addScaledVector(tmpA, -pole.dot(tmpA));
  if (tmpB.lengthSq() < 1e-4) tmpB.set(0, 0, 1).addScaledVector(tmpA, -tmpA.z);
  tmpB.normalize();
  mid.copy(from).addScaledVector(tmpA, along).addScaledVector(tmpB, off);
}

const LIMB = 19;
const LIMB_U = [0, 0.06, 0.14, 0.28, 0.45, 0.62, 0.76, 0.88, 0.95, 1, 1.05, 1.12, 1.24, 1.42, 1.6, 1.76, 1.84, 1.92, 2];
/** Points along a bent limb with a rounded joint. */
function limbPoints(a: THREE.Vector3, m: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3[]) {
  const us = LIMB_U;
  for (let i = 0; i < LIMB; i++) {
    const u = us[i];
    if (u <= 1) out[i].lerpVectors(a, m, u);
    else out[i].lerpVectors(m, b, u - 1);
  }
  // Two smoothing passes around the joint turn the corner into a curve.
  for (let pass = 0; pass < 2; pass++) for (let i = 7; i <= 11; i++) out[i].lerp(tmpC.lerpVectors(out[i - 1], out[i + 1], 0.5), 0.55);
}
/** Samples a radius profile given as [position 0-2, radius] pairs at every limb ring. */
const profile = (list: [number, number][]) => LIMB_U.map((u) => {
  let i = 1;
  while (i < list.length - 1 && list[i][0] < u) i++;
  const [a, ra] = list[i - 1];
  const [b, rb] = list[i];
  return mix(ra, rb, smooth(clamp01((u - a) / (b - a))));
});
const LEG_R = profile([[0, 0.05], [0.12, 0.09], [0.5, 0.078], [0.95, 0.058], [1.3, 0.061], [1.8, 0.043], [2, 0.041]]);
const SLEEVE_R = profile([[0, 0.036], [0.12, 0.062], [0.4, 0.068], [0.95, 0.056], [1.45, 0.071], [1.78, 0.066], [1.86, 0.04], [2, 0.038]]);

const SKIN: ToonOptions = { color: '#fbd6c0', shade: '#ffc2c8', soft: 0.85 };
const DARK = '#342a68';

function capsule(r: number, len: number, x: number, y: number, z: number, rz = 0, rx = 0) {
  const g = new THREE.CapsuleGeometry(r, len, 4, 8);
  g.translate(0, len / 2, 0).rotateX(rx).rotateZ(rz).translate(x, y, z);
  return g;
}

function handGeometry(s: HandShape, side: number) {
  const palm = new THREE.SphereGeometry(0.036, 14, 10).scale(0.95, 1.15, 0.62).translate(0, 0.036, 0);
  const parts: THREE.BufferGeometry[] = [palm];
  const fingers = [-0.024, -0.008, 0.008, 0.024];
  const straight = s === 'open' ? [1, 1, 1, 1] : s === 'point' ? [0, 0, 0, 0] : s === 'peace' ? [0, 0, 0, 0] : [0, 0, 0, 0];
  if (s === 'point') straight[side > 0 ? 0 : 3] = 1;
  if (s === 'peace') { straight[side > 0 ? 0 : 3] = 1; straight[side > 0 ? 1 : 2] = 1; }
  fingers.forEach((x, i) => {
    if (straight[i]) parts.push(capsule(0.0098, 0.05, x, 0.062, 0, -x * (s === 'open' ? 9 : 14)));
    else parts.push(capsule(0.0115, 0.02, x, 0.062, 0.012, 0, 1.9));
  });
  parts.push(s === 'open' ? capsule(0.0105, 0.036, -side * 0.03, 0.026, 0.004, side * 0.85) : capsule(0.0115, 0.026, -side * 0.026, 0.034, 0.018, side * -0.5));
  return mergeGeometries(parts.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }));
}

function shoeGeometries() {
  // Built around the ankle, pointing towards +z, sole on y = -ANKLE.
  const sole = new Loft(6, 18);
  const upper = new Loft(8, 18);
  const X = vec([1, 0, 0]);
  const Z = vec([0, 0, 1]);
  sole.begin();
  const base = -ANKLE;
  for (const [y, rx, rz] of [[0, 0.01, 0.02], [0.001, 0.05, 0.108], [0.012, 0.056, 0.117], [0.028, 0.056, 0.117], [0.036, 0.051, 0.11], [0.0365, 0.01, 0.02]]) sole.ring(vec([0, base + y, 0.048]), X, Z, rx, rz);
  sole.end();
  upper.begin();
  for (const [y, z, rx, rz] of [[0.03, 0.045, 0.05, 0.106], [0.046, 0.044, 0.05, 0.104], [0.062, 0.032, 0.046, 0.09], [0.078, 0.012, 0.042, 0.066], [0.098, 0, 0.041, 0.053], [0.122, -0.004, 0.044, 0.053], [0.13, -0.004, 0.045, 0.054], [0.131, -0.004, 0.02, 0.02]]) upper.ring(vec([0, base + y, z]), X, Z, rx, rz);
  upper.end();
  const strap = new THREE.TorusGeometry(0.047, 0.009, 8, 20).rotateX(Math.PI / 2 - 0.35).scale(1.02, 1, 1.35).translate(0, base + 0.075, 0.014);
  return { sole: sole.geo, upper: upper.geo, strap };
}

export interface TriggerOptions {
  judge?: Judge;
  t: number;
  spb: number;
  /** Seconds a looping move should last (slider length). */
  hold?: number;
  /** 0 to 3: how fired up the dancer is. */
  tier?: number;
  accent?: boolean;
}

export class Dancer {
  readonly group = new THREE.Group();
  readonly reflection = new THREE.Group();
  readonly face = new Face();
  /** World position of the chest, target for energy orbs. */
  readonly heart = vec();
  private readonly pairs: [THREE.Mesh, THREE.Mesh][] = [];

  private readonly from = newBody();
  private readonly cur = newBody();
  private pose: Pose = POSES.neutral;
  private strength = 1;
  private blendT = 0;
  private blendDur = 0.2;
  private snap = 0;

  private move: Move | null = null;
  private moveT = 0;
  private moveBeats = 1;
  private moveEnd = 0;
  private moveIdx = 0;
  private spb = 0.5;
  private airT = -9;
  private airDur = 0.4;
  private airH = 0;
  private spinT = -9;
  private spinDur = 0.4;
  private spinTurns = 0;
  private travelX = 0;
  private travelEnd = -9;
  private rootX = 0;
  private grooveBeat = -1;
  private mood: Mood = 'smile';
  private moodUntil = -9;
  private flash = 0;
  /** Mood shown between moves. */
  baseMood: Mood = 'smile';
  /** When set, the dancer stays in this pose instead of grooving (results, fail). */
  holdPose: string | null = null;

  private readonly torso: Loft;
  private readonly neck: Loft;
  private readonly jacket: Loft;
  private readonly belt: Loft;
  private readonly sleeves: [Loft, Loft];
  private readonly wrists: [Loft, Loft];
  private readonly legs: [Loft, Loft];
  private readonly tail: Loft;
  private readonly head = new THREE.Group();
  private readonly hands: [THREE.Group, THREE.Group];
  private readonly shoes: [THREE.Group, THREE.Group];
  private readonly strand = new Strand(9, 0.078);
  private readonly shadows: THREE.Mesh[] = [];

  constructor() {
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, o: ToonOptions, ink = true) => {
      const mesh = new THREE.Mesh(geo, toon(o));
      mesh.frustumCulled = false;
      parent.add(mesh);
      if (ink) {
        const line = new THREE.Mesh(geo, outline);
        line.frustumCulled = false;
        parent.add(line);
      }
      const twin = new THREE.Mesh(geo, toon(o, true));
      twin.frustumCulled = false;
      twin.matrixAutoUpdate = false;
      twin.matrixWorldAutoUpdate = false;
      this.reflection.add(twin);
      this.pairs.push([mesh, twin]);
      return mesh;
    };
    const g = this.group;
    this.torso = new Loft(10, 20, { colors: ['#241b45', '#241b45', '#241b45', '#2d2358', '#2d2358', '#1c1538', '#1c1538', '#1c1538', '#1c1538', '#ffd9c2'] });
    add(g, this.torso.geo, { color: '#fff', ringColors: true });
    this.belt = new Loft(4, 20);
    add(g, this.belt.geo, { color: '#7ff0ff', iridescent: 0.8 });
    this.neck = new Loft(4, 12);
    add(g, this.neck.geo, SKIN, false);
    this.jacket = new Loft(8, 26, { arc: [Math.PI / 2 + 0.62, Math.PI * 2.5 - 0.62], colors: ['#6b5bd0', '#6b5bd0', '#fff', '#fff', '#fff', '#fff', '#6b5bd0', '#6b5bd0'] });
    add(g, this.jacket.geo, { color: '#cfe6ff', ringColors: true, iridescent: 0.85, double: true });
    const sleeveColors = [...Array(16).fill('#ffffff'), '#6b5bd0'];
    const pair = <T>(fn: (side: number) => T): [T, T] => [fn(-1), fn(1)];
    this.sleeves = pair(() => { const l = new Loft(LIMB, 18, { colors: sleeveColors }); add(g, l.geo, { color: '#d4e8ff', ringColors: true, iridescent: 0.85 }); return l; });
    this.wrists = pair(() => { const l = new Loft(3, 10); add(g, l.geo, SKIN, false); return l; });
    this.legs = pair((side) => { const l = new Loft(LIMB, 24, { colors: [DARK], stripe: { at: side > 0 ? 0.085 : 0.415, color: '#63f3ff' } }); add(g, l.geo, { color: '#fff', ringColors: true }); return l; });

    const shapes: HandShape[] = ['open', 'fist', 'point', 'peace'];
    this.hands = pair((side) => {
      const hand = new THREE.Group();
      for (const s of shapes) {
        const holder = new THREE.Group();
        holder.name = s;
        add(holder, handGeometry(s, side), SKIN);
        hand.add(holder);
      }
      g.add(hand);
      return hand;
    });
    const shoe = shoeGeometries();
    this.shoes = pair(() => {
      const s = new THREE.Group();
      add(s, shoe.sole, { color: '#8ff6ff', glow: 0.75 });
      add(s, shoe.upper, { color: '#fff4ff', shade: '#c9b4ff', gloss: 0.3 });
      add(s, shoe.strap, { color: '#ff6fc4' }, false);
      g.add(s);
      return s;
    });

    // Head, face, hair, headphones.
    add(this.head, skullGeometry(), SKIN);
    const faceMesh = new THREE.Mesh(faceGeometry(), new THREE.MeshBasicMaterial({ map: this.face.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    faceMesh.renderOrder = 3;
    this.head.add(faceMesh);
    add(this.head, hairGeometry(), { color: '#fff', shade: '#8f7bff', ringColors: true, gloss: 0.32, double: true });
    const band = new THREE.TorusGeometry(0.186, 0.0125, 10, 40, Math.PI).scale(1, 1.03, 1).translate(0, 0.0, -0.012);
    add(this.head, band, { color: '#f4f0ff', gloss: 0.4 });
    for (const s of [-1, 1]) {
      add(this.head, new THREE.CylinderGeometry(0.052, 0.058, 0.042, 24).rotateZ(Math.PI / 2).translate(s * 0.178, -0.005, -0.01), { color: '#3a2a78', gloss: 0.3 });
      add(this.head, new THREE.TorusGeometry(0.036, 0.008, 8, 28).rotateY(Math.PI / 2).translate(s * 0.2, -0.005, -0.01), { color: '#6ff5ff', glow: 0.95 }, false);
    }
    add(this.head, new THREE.TorusGeometry(0.036, 0.014, 10, 20).rotateX(-0.6).rotateZ(-0.62).translate(0.052, 0.142, -0.115), { color: '#ff6fc4', glow: 0.5 });
    g.add(this.head);
    this.tail = new Loft(9, 18, { colors: ['#7a35e0', '#8b3ff0', '#9a48f5', '#a850fa', '#b65aff', '#c868ff', '#e07aff', '#ff8df0', '#ffa3ea'] });
    add(g, this.tail.geo, { color: '#fff', shade: '#8f7bff', ringColors: true, gloss: 0.3 });

    // Soft contact shadows.
    const blob = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uA: { value: 0.6 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform float uA; void main(){ float d = length(u); gl_FragColor = vec4(0.01, 0.0, 0.05, uA * smoothstep(1.0, 0.1, d)); }',
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blob.clone());
      m.renderOrder = 2;
      this.shadows.push(m);
    }
    this.setPose('groove', 0, 0.01, 0);
    this.update(0, 0, 1 / 60, 0.3);
  }

  get shadowMeshes() {
    return this.shadows;
  }

  private setPose(name: string, t: number, dur: number, snap: number, strength = 1) {
    const next = POSES[name];
    if (!next) throw new Error(`Unknown pose "${name}"`);
    copyBody(this.from, this.cur);
    this.pose = next;
    this.blendT = t;
    this.blendDur = dur;
    this.snap = snap;
    this.strength = strength;
  }

  /** Perform a dance move now. */
  trigger(name: string, o: TriggerOptions) {
    const move = MOVES[name];
    if (!move) throw new Error(`Unknown move "${name}"`);
    const tier = o.tier ?? 1;
    const perfect = o.judge === undefined || o.judge === 'perfect';
    const good = o.judge === 'good';
    this.holdPose = null;
    this.move = move;
    this.spb = o.spb;
    this.moveT = o.t;
    this.moveIdx = 0;
    this.moveBeats = move.step ?? 1;
    this.moveEnd = o.t + (move.loop ? Math.max(o.hold ?? 0, o.spb * 0.5) : (move.poses.length > 1 ? (move.poses.length - 1) * this.moveBeats + 0.9 : 1.6) * o.spb);
    this.setPose(move.poses[0], o.t, perfect ? 0.13 : good ? 0.24 : 0.17, perfect ? 1.9 : good ? 0 : 0.9, good ? 0.8 : 1);
    const beats = (move.beats ?? 1) * o.spb;
    const len = Math.min(0.62, Math.max(0.36, beats));
    if (move.jump) { this.airT = o.t; this.airDur = len; this.airH = move.jump * (good ? 0.6 : 0.85 + tier * 0.08); }
    else if (o.accent && tier >= 2 && !move.loop && !move.spin) { this.airT = o.t; this.airDur = 0.34; this.airH = 0.1 + tier * 0.03; }
    if (move.spin) { this.spinT = o.t; this.spinDur = len; this.spinTurns = move.spin * (tier >= 3 && perfect ? 2 : 1); }
    if (move.travel) { this.travelX = move.travel; this.travelEnd = o.t + beats; }
    const m = POSES[move.poses[move.poses.length - 1]].mood ?? 'smile';
    this.setMood(tier >= 3 ? 'star' : good ? 'smile' : m, o.t, 1.2);
    this.flash = Math.max(this.flash, perfect ? 0.7 : 0.35);
  }

  stumble(t: number, spb: number) {
    if (t < this.moveT + 0.2 && this.pose === POSES.stumble) return;
    this.trigger('stumble', { t, spb, judge: 'great', tier: 0 });
    if (Math.floor(t * 7) % 2) this.setPose('stumbleR', t, 0.17, 0.9);
    this.moveEnd = t + Math.max(0.45, spb * 0.9);
    this.setMood('worried', t, 0.9);
    this.flash = 0;
  }

  setMood(m: Mood, t: number, seconds: number) {
    this.mood = m;
    this.moodUntil = t + seconds;
  }

  /** Hold a pose until the next move. Used by the dev pose sheet, results and fail screens. */
  freeze(name: string, t: number, dur = 0.25) {
    this.move = null;
    this.holdPose = name;
    this.setPose(name, t, dur, 1.2);
    const m = POSES[name].mood;
    if (m) this.setMood(m, t, 1e6);
  }

  relax(t: number) {
    this.holdPose = null;
    this.move = null;
    this.moodUntil = t;
    this.grooveBeat = -1;
    // The clock may have jumped (new song), so forget anything timed.
    this.airT = this.spinT = this.travelEnd = this.moveT = -99;
  }

  pulse(v: number) {
    this.flash = Math.max(this.flash, v);
  }

  private choreograph(t: number, beat: number, energy: number) {
    if (this.holdPose) return;
    if (this.move) {
      if (t < this.moveEnd) {
        const idx = Math.floor((t - this.moveT) / (this.moveBeats * this.spb));
        if (idx > this.moveIdx) {
          this.moveIdx = idx;
          const { poses, loop } = this.move;
          if (loop) this.setPose(poses[idx % poses.length], t, Math.min(0.34, this.moveBeats * this.spb * 0.95), 0.3);
          else if (idx < poses.length) this.setPose(poses[idx], t, 0.18, 1.3);
        }
        return;
      }
      this.move = null;
      this.grooveBeat = -1;
    }
    const b = Math.floor(beat);
    if (b !== this.grooveBeat) {
      this.grooveBeat = b;
      const bar = Math.floor(b / 4);
      const flair = energy > 0.35 && bar % 4 === 3;
      const name = flair ? ['armWaveA', 'armWaveAR', 'headphones', 'headphones'][((b % 4) + 4) % 4] : b % 2 ? 'grooveR' : 'groove';
      this.setPose(name, t, Math.min(0.36, this.spb * 0.75), 0.25);
    }
  }

  /** Converts a hand target to an offset from the shoulder, in metres. */
  private resolveHand(h: HandPose, shoulder: THREE.Vector3, hipC: THREE.Vector3, qh: THREE.Quaternion, chest: THREE.Vector3, head: THREE.Vector3, out: THREE.Vector3) {
    out.set(...h.at);
    if (h.from === 'sh') out.multiplyScalar(ARM);
    else if (h.from === 'hip') out.applyQuaternion(qh).add(hipC).sub(shoulder);
    else if (h.from === 'head') out.add(head).sub(shoulder);
    else if (h.from === 'chest') out.add(chest).sub(shoulder);
    else out.sub(shoulder);
  }

  update(t: number, beat: number, dt: number, energy: number) {
    this.choreograph(t, beat, energy);
    const { cur, from, pose, group } = this;
    const x = clamp01((t - this.blendT) / this.blendDur);
    const kc = 1 - (1 - x) ** 3;
    // Overshoot then settle, for the "snap" on perfect hits.
    const c = this.snap;
    const k = x >= 1 ? 1 : 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
    const s = this.strength;
    const N = POSES.neutral;

    const blend3 = (out: THREE.Vector3, a: THREE.Vector3, b: V3, n: V3) =>
      out.set(...([0, 1, 2].map((i) => mix(a.getComponent(i), mix(n[i], b[i], s), k)) as V3));
    blend3(cur.hip, from.hip, pose.hip, N.hip);
    blend3(cur.hipR, from.hipR, pose.hipR, N.hipR);
    blend3(cur.chest, from.chest, pose.chest, N.chest);
    blend3(cur.head, from.head, pose.head, N.head);

    // Root motion: jumps, spins, slides.
    const air = clamp01((t - this.airT) / this.airDur);
    const airY = air > 0 && air < 1 ? 4 * air * (1 - air) * this.airH : 0;
    const spin = clamp01((t - this.spinT) / this.spinDur);
    group.rotation.y = spin > 0 && spin < 1 ? smooth(spin) * Math.PI * 2 * this.spinTurns : 0;
    this.rootX += ((t < this.travelEnd ? this.travelX : 0) - this.rootX) * (1 - Math.exp(-dt * (t < this.travelEnd ? 9 : 4)));
    group.position.set(this.rootX, airY, 0);

    // Always-on groove: sink on the beat, breathe between.
    const ph = beat - Math.floor(beat);
    const dip = 0.5 + 0.5 * Math.cos(ph * Math.PI * 2);
    const amp = (this.holdPose ? 0.35 : 1) * (0.016 + 0.018 * energy) * (airY > 0.01 ? 0 : 1);
    const sway = Math.sin(beat * Math.PI) * 0.012 * (0.5 + energy);

    // Feet.
    const kf = smooth(clamp01(x * 1.15));
    for (const i of [0, 1] as const) {
      const a = from.foot[i];
      const b = i ? pose.fr : pose.fl;
      const o = cur.foot[i];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      o.x = mix(a.x, b.x, kf); o.z = mix(a.z, b.z, kf);
      o.yaw = mix(a.yaw, b.yaw, kf); o.toe = mix(a.toe, b.toe, kf);
      o.up = mix(a.up, b.up, kf);
      const lift = Math.sin(Math.PI * kf) * Math.min(0.08, dist * 0.35);
      this.placeFoot(i, o, lift, ankles[i]);
    }

    // Pelvis, lowered when a leg would otherwise be over-stretched.
    const hip = tmpD.set(cur.hip.x + sway, HIP_Y + cur.hip.y - amp * dip, cur.hip.z);
    const maxLeg = (THIGH + SHIN) * 0.994;
    for (const i of [0, 1] as const) {
      const dx = ankles[i].x - (hip.x + (i ? 0.082 : -0.082));
      const dz = ankles[i].z - hip.z;
      hip.y = Math.min(hip.y, ankles[i].y + Math.sqrt(Math.max(0.02, maxLeg * maxLeg - dx * dx - dz * dz)) + 0.035);
    }
    const qh = quat(tmpA.copy(cur.hipR).setZ(cur.hipR.z + sway * 120), qHip);
    const qc = quat(tmpA.set(cur.chest.x + dip * 2.5 * energy, cur.chest.y, cur.chest.z), qChest).premultiply(qh);
    const pivot = P.pivot.set(0, 0.1, 0).applyQuaternion(qh).add(hip);
    const chestC = P.chest.set(0, 0.18, 0).applyQuaternion(qc).add(pivot);
    const neck = P.neck.set(0, 0.33, 0).applyQuaternion(qc).add(pivot);
    qHead.copy(qc).slerp(qIdent, 0.45);
    qHead.multiply(quat(tmpA.set(cur.head.x + dip * 5 * energy, cur.head.y, cur.head.z), qTmp));
    const headC = P.head.set(0, 0.165, 0.012).applyQuaternion(qHead).add(neck);

    // Arms.
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const h = i ? pose.hr : pose.hl;
      const n = i ? N.hr : N.hl;
      const raise = clamp01(cur.hand[i].y / ARM);
      const sh = P.sh[i].set(side * (0.132 - raise * 0.012), 0.275 + raise * 0.035, 0).applyQuaternion(qc).add(pivot);
      this.resolveHand(h, sh, hip, qh, chestC, headC, tmpA);
      if (s < 1) { this.resolveHand(n, sh, hip, qh, chestC, headC, tmpB); tmpA.lerp(tmpB, 1 - s); }
      const a = from.hand[i];
      const len = mix(a.length(), tmpA.length(), kc);
      const swing = tmpA.distanceTo(a);
      const out = cur.hand[i].lerpVectors(a, tmpA, k);
      // Swing around the front of the body rather than through it.
      out.z += Math.sin(Math.PI * x) * swing * 0.28;
      if (out.lengthSq() > 1e-5) out.setLength(len);
      cur.elbow[i].lerpVectors(from.elbow[i], tmpC.set(...h.elbow), kc);
      tmpC.addVectors(sh, out);
      solve(sh, tmpC, UPPER, FORE, cur.elbow[i], P.el[i], P.wr[i]);
      this.placeArm(i, side);
    }

    // Legs: knees point the way the feet do.
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const j = P.leg.set(side * 0.082, -0.035, 0).applyQuaternion(qh).add(hip);
      const yaw = cur.foot[i].yaw * DEG;
      solve(j, tmpC.copy(ankles[i]), THIGH, SHIN, tmpD2.set(Math.sin(yaw) * 1.1, 0.25, Math.cos(yaw)), P.knee, P.ankle);
      limbPoints(j, P.knee, P.ankle, pts);
      tube(this.legs[i], pts, LEG_R, tmpD2.set(1, 0, 0));
    }

    this.shapeTorso(hip, qh, qc, pivot, neck, headC);
    this.head.position.copy(headC);
    this.head.quaternion.copy(qHead);

    // Hands: pick a shape once most of the way into the pose.
    for (const i of [0, 1] as const) {
      const want = x > 0.35 ? (i ? pose.hr : pose.hl).shape : null;
      if (want) for (const c2 of this.hands[i].children) c2.visible = c2.name === want;
    }

    // Ponytail in world space, so spins and jumps throw it around.
    group.updateMatrixWorld(true);
    const anchor = P.a.set(0.05, 0.15, -0.115).applyQuaternion(qHead).add(headC).applyMatrix4(group.matrixWorld);
    const dir = P.b.set(0.86, 0.5, -0.32).applyQuaternion(qHead).transformDirection(group.matrixWorld);
    const headW = P.c.copy(headC).applyMatrix4(group.matrixWorld);
    const chestW = this.heart.copy(chestC).applyMatrix4(group.matrixWorld);
    this.strand.step(anchor, dir, dt, [[headW, 0.2], [chestW, 0.19]]);
    inv.copy(group.matrixWorld).invert();
    this.strand.pts.forEach((p, i) => tailPts[i].copy(p).applyMatrix4(inv));
    tube(this.tail, tailPts, [0.028, 0.06, 0.084, 0.09, 0.086, 0.074, 0.056, 0.034, 0.004], tmpD2.set(1, 0, 0));

    // Face.
    const blinking = t % 3.7 < 0.11 || (t + 1.3) % 5.9 < 0.1;
    this.face.draw(t < this.moodUntil ? this.mood : this.baseMood, blinking, clamp01(Math.abs(cur.head.y) / 30) * -Math.sign(cur.head.y));

    // Shadows and glow.
    const lift = 1 - clamp01(airY / 0.5);
    for (let i = 0; i < 3; i++) {
      const m = this.shadows[i];
      const p2 = i < 2 ? ankles[i] : hip;
      const size = i < 2 ? 0.34 : 0.95;
      const r = group.rotation.y;
      m.position.set(this.rootX + p2.x * Math.cos(r) + p2.z * Math.sin(r), 0.004 + i * 0.001, p2.z * Math.cos(r) - p2.x * Math.sin(r) + 0.02);
      m.scale.set(size, 1, size * 0.62);
      (m.material as THREE.ShaderMaterial).uniforms.uA.value = (i < 2 ? 0.7 : 0.45) * lift;
    }
    this.flash *= Math.exp(-dt * 6);
    look.uFlash.value = this.flash;

    group.updateMatrixWorld(true);
    for (const [src, twin] of this.pairs) {
      twin.visible = src.visible && src.parent!.visible;
      twin.matrixWorld.multiplyMatrices(MIRROR, src.matrixWorld);
    }
  }

  private placeFoot(i: 0 | 1, o: Foot, lift: number, ankle: THREE.Vector3) {
    const q = qFoot.setFromEuler(eul.set(o.toe * DEG, o.yaw * DEG, 0));
    const yaw = o.yaw * DEG;
    // Pivot on the ball of the foot when the heel lifts, on the heel when the toes do.
    const pz = o.toe >= 0 ? 0.09 : -0.04;
    ankle.set(0, ANKLE, -pz).applyQuaternion(q);
    ankle.x += o.x + Math.sin(yaw) * pz;
    ankle.y += o.up + lift;
    ankle.z += o.z + Math.cos(yaw) * pz;
    this.shoes[i].position.copy(ankle);
    this.shoes[i].quaternion.copy(q);
  }

  private placeArm(i: 0 | 1, side: number) {
    const sh = P.sh[i], el = P.el[i], wr = P.wr[i];
    limbPoints(tmpD2.copy(sh).lerp(P.neck, 0.12), el, wr, pts);
    tube(this.sleeves[i], pts, SLEEVE_R, tmpD2.set(0, 0, 1));
    const dir = tmpA.subVectors(wr, el).normalize();
    wristPts[0].copy(wr).addScaledVector(dir, -0.03);
    wristPts[1].copy(wr).addScaledVector(dir, 0.004);
    wristPts[2].copy(wr).addScaledVector(dir, 0.022);
    tube(this.wrists[i], wristPts, [0.025, 0.024, 0.022], tmpD2.set(0, 0, 1));
    // Hand: fingers along the forearm, back of the hand turned outwards.
    const hand = this.hands[i];
    hand.position.copy(wr).addScaledVector(dir, 0.006);
    const zAxis = tmpB.set(side * -0.35, 0, 1).addScaledVector(dir, -(dir.x * side * -0.35 + dir.z));
    if (zAxis.lengthSq() < 0.02) zAxis.set(0, 1, 0).addScaledVector(dir, -dir.y);
    zAxis.normalize();
    const xAxis = tmpC.crossVectors(dir, zAxis);
    hand.quaternion.setFromRotationMatrix(mat.makeBasis(xAxis, dir, zAxis));
  }

  private shapeTorso(hip: THREE.Vector3, qh: THREE.Quaternion, qc: THREE.Quaternion, pivot: THREE.Vector3, neck: THREE.Vector3, head: THREE.Vector3) {
    const at = (q: THREE.Quaternion, o: THREE.Vector3, y: number, z = 0) => ringP.set(0, y, z).applyQuaternion(q).add(o);
    const axes = (q: THREE.Quaternion) => { rx.set(1, 0, 0).applyQuaternion(q); rz.set(0, 0, 1).applyQuaternion(q); };
    qMid.copy(qh).slerp(qc, 0.5);
    const T = this.torso;
    T.begin();
    axes(qh);
    T.ring(at(qh, hip, -0.105), rx, rz, 0.05, 0.05);
    T.ring(at(qh, hip, -0.075), rx, rz, 0.128, 0.09);
    T.ring(at(qh, hip, -0.03, -0.006), rx, rz, 0.148, 0.108);
    T.ring(at(qh, hip, 0.03), rx, rz, 0.132, 0.098);
    axes(qMid);
    T.ring(at(qMid, pivot, 0.0), rx, rz, 0.106, 0.084);
    axes(qc);
    T.ring(at(qc, pivot, 0.09), rx, rz, 0.11, 0.086);
    T.ring(at(qc, pivot, 0.18, 0.006), rx, rz, 0.126, 0.1);
    T.ring(at(qc, pivot, 0.26), rx, rz, 0.12, 0.084);
    T.ring(at(qc, pivot, 0.305), rx, rz, 0.082, 0.062);
    T.ring(at(qc, pivot, 0.335), rx, rz, 0.045, 0.043);
    T.end();

    const B = this.belt;
    B.begin();
    qMid.copy(qh).slerp(qc, 0.25);
    axes(qMid);
    for (const [y, a, b] of [[-0.04, 0.119, 0.092], [-0.037, 0.126, 0.098], [-0.013, 0.12, 0.094], [-0.01, 0.112, 0.087]]) B.ring(at(qMid, pivot, y), rx, rz, a, b);
    B.end();

    const J = this.jacket;
    J.begin();
    axes(qc);
    for (const [y, a, b, z] of [[0.035, 0.128, 0.104, 0], [0.066, 0.13, 0.106, 0], [0.085, 0.158, 0.13, 0], [0.16, 0.166, 0.134, 0], [0.235, 0.158, 0.118, 0], [0.292, 0.118, 0.092, -0.004], [0.318, 0.082, 0.078, -0.01], [0.366, 0.086, 0.084, -0.022]]) J.ring(at(qc, pivot, y, z), rx, rz, a, b);
    J.end();

    const K = this.neck;
    K.begin();
    for (const u of [-0.08, 0.2, 0.5, 0.75]) K.ring(ringP.lerpVectors(neck, head, u), rx, rz, 0.04, 0.04);
    K.end();
  }

  setLook(a: THREE.Color, b: THREE.Color, rainbow: number) {
    look.uRimA.value.copy(a);
    look.uRimB.value.copy(b);
    look.uRainbow.value = rainbow;
  }
}

const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);
const qIdent = new THREE.Quaternion();
const qHip = new THREE.Quaternion(), qChest = new THREE.Quaternion(), qHead = new THREE.Quaternion(), qTmp = new THREE.Quaternion(), qFoot = new THREE.Quaternion(), qMid = new THREE.Quaternion();
const ankles: [THREE.Vector3, THREE.Vector3] = [vec(), vec()];
const P = {
  pivot: vec(), chest: vec(), neck: vec(), head: vec(), leg: vec(), knee: vec(), ankle: vec(), a: vec(), b: vec(), c: vec(),
  sh: [vec(), vec()], el: [vec(), vec()], wr: [vec(), vec()],
};
const pts = Array.from({ length: LIMB }, () => vec());
const tailPts = Array.from({ length: 9 }, () => vec());
const wristPts = [vec(), vec(), vec()];
const tmpD2 = vec(), ringP = vec(), rx = vec(), rz = vec();
const mat = new THREE.Matrix4(), inv = new THREE.Matrix4();
export { HEAD_R };
