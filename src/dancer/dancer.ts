import * as THREE from 'three';
import type { Judge } from '../game/scoring.ts';
import { Cloth } from './cloth.ts';
import type { Mood } from './face.ts';
import { ALWAYS, type Chain, chainOf, HAIR_MOVES } from './hair.ts';
import { look } from './materials.ts';
import { type Clothes, type DancerFile, DancerModel } from './model.ts';
import { type Hairstyle, type Outfit, shown } from './wardrobe.ts';
import { MOVES, type Move } from './moves.ts';
import { type HandPose, type HandShape, type Pose, POSES, SKIRT_POSES, type V3 } from './poses.ts';
import { Pouches } from './pouches.ts';
import { SKIRTS } from './skirt.ts';
import { type Ball, Strand } from './strand.ts';

const DEG = Math.PI / 180;
/** From her wrist to the middle of her hand. */
const FIST = 0.06;
/** Middle of the head above its joint. */
const HEAD_MIDDLE = 0.127;
/** Hand positions in the poses are given for a head of this size. */
const HEAD_S = 0.92;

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

const axisX = vec(), axisY = vec(), axisZ = vec();
const basis = new THREE.Matrix4();
/** Orientation of a leg bone that points along `dir` with its front towards `front`. */
function facing(dir: THREE.Vector3, front: THREE.Vector3, out: THREE.Quaternion) {
  axisY.copy(dir).normalize().negate();
  axisZ.copy(front).addScaledVector(axisY, -front.dot(axisY)).normalize();
  axisX.crossVectors(axisY, axisZ);
  return out.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
}

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'] as const;
/** The back as balls that hair rests on: x, y, z from the chest bone, and radius. */
const BACK = [-0.09, 0, 0.12, 0.22].flatMap((y) => [-0.07, 0, 0.07].map((x) => [x, y, y > 0.2 ? 0.02 : 0, x ? 0.088 : 0.1]));
/** Her chest and the slope beside her neck, for hair that falls to the front. */
const FRONT = [[0.256, -0.01, 0.065], [0.206, 0.024, 0.065], [0.148, 0.047, 0.065], [0.083, 0.035, 0.065], [0.249, -0.029, 0.055]].flatMap(([y, z, r]) => [-1, 1].map((s) => [s * (r < 0.06 ? 0.079 : 0.042), y, z, r]));
/** How far each finger is bent at the knuckle and at the middle joint, in radians. */
const CURL: Record<HandShape, [number, number][]> = {
  open: [[0, 0], [0.02, 0.05], [0.05, 0.1], [0.08, 0.14], [0.1, 0.18]],
  fist: [[0.12, 1], [1.45, 1.6], [1.5, 1.6], [1.5, 1.6], [1.45, 1.6]],
  point: [[0.12, 1], [0, 0], [1.5, 1.6], [1.5, 1.6], [1.45, 1.6]],
  peace: [[0.12, 1], [0, 0], [0, 0], [1.5, 1.6], [1.45, 1.6]],
};

interface Finger { bones: [THREE.Bone, THREE.Bone]; /** From the wrist, then from the knuckle. */ at: [THREE.Vector3, THREE.Vector3]; axis: [THREE.Vector3, THREE.Vector3]; bend: [number, number] }
interface Arm {
  arm: THREE.Bone; fore: THREE.Bone; twist: THREE.Bone; hand: THREE.Bone; fingers: Finger[];
  shoulder: THREE.Vector3;
  /** Turns the arm as modelled straight out to the side. */
  toSide: THREE.Quaternion;
  foreDir: THREE.Vector3;
  palm: THREE.Vector3;
  shape: HandShape;
}
interface Leg {
  thigh: THREE.Bone; shin: THREE.Bone; foot: THREE.Bone; toe: THREE.Bone;
  hip: THREE.Vector3;
  thighRest: THREE.Quaternion; shinRest: THREE.Quaternion;
  /** Ball of the foot and heel, seen from the ankle. */
  ball: THREE.Vector3; heel: THREE.Vector3;
}
/** A strand and the bones it moves. */
interface Lock {
  chain: Chain; strand: Strand; bones: THREE.Bone[];
  /** Its root seen from the bone it grows on. */
  root: THREE.Vector3; on: THREE.Bone;
  /** Its points seen from the chest, if that carries it. */
  onChest?: THREE.Vector3[]; carried?: THREE.Vector3[];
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
  readonly group: THREE.Group;
  readonly reflection: THREE.Group;
  /** World position of the chest, target for energy orbs. */
  readonly heart = vec();
  /** Where she is watched from. The sheet draws the face a little differently in profile. */
  readonly viewer = vec([0, 1, 5]);

  private readonly from = newBody();
  private readonly cur = newBody();
  private pose: Pose = POSES.neutral;
  private poseName = 'neutral';
  /** The time of the last picture. */
  private now = 0;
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
  /** Turned by the player on the style screen, in radians. */
  turn = 0;
  private front = false;

  readonly model: DancerModel;
  private readonly arms: [Arm, Arm];
  private readonly legs: [Leg, Leg];
  private locks: Lock[] = [];
  private style = 'long';
  private readonly upper: number;
  private readonly fore: number;
  private readonly thigh: number;
  private readonly shin: number;
  /** What hair at her back and hair at her front runs into. */
  private readonly balls: Record<Chain['side'], Ball[]> = { back: [], front: [] };
  private readonly shadows: THREE.Mesh[] = [];
  /** Thickness of what she wears on her back. */
  private padding = 0;
  private paddingFront = 0;
  /** The ones at her sides, if what she wears has any. */
  private pouches?: Pouches;
  /** The skirt she wears, and whether there are trousers under it. */
  private cloth?: Cloth;
  private trousers = false;

  /** `hair` is the file of `style`. */
  constructor(file: DancerFile, hair: DancerFile, style: Hairstyle) {
    const model = this.model = new DancerModel(file, hair, style.shadows);
    this.group = model.group;
    this.reflection = model.reflection;
    const at = (name: string) => model.rest.get(name)!;
    const between = (a: string, b: string) => at(b).clone().sub(at(a));
    this.upper = between('armL', 'foreL').length();
    this.fore = between('foreL', 'handL').length();
    this.thigh = between('thighL', 'shinL').length();
    this.shin = between('shinL', 'footL').length();

    this.arms = (['L', 'R'] as const).map((s, i): Arm => {
      const side = i ? 1 : -1;
      const along = between(`hand${s}`, `middle${s}1`).normalize();
      const palm = between(`little${s}1`, `index${s}1`).cross(along).multiplyScalar(-side).normalize();
      const across = between(`index${s}1`, `little${s}1`).normalize();
      const fingers = FINGERS.map((f): Finger => {
        const dir = between(`${f}${s}1`, `${f}${s}2`).normalize();
        // Fingers close onto the palm. The thumb lifts off it, then folds over them.
        const over = f === 'thumb' ? across.clone().addScaledVector(palm, -0.8) : palm;
        const axis = [palm, over].map((to) => dir.clone().cross(to).normalize()) as Finger['axis'];
        return { bones: [model.bone(`${f}${s}1`), model.bone(`${f}${s}2`)], at: [between(`hand${s}`, `${f}${s}1`), between(`${f}${s}1`, `${f}${s}2`)], axis, bend: [0, 0] };
      });
      return {
        arm: model.bone(`arm${s}`), fore: model.bone(`fore${s}`), twist: model.bone(`twist${s}`), hand: model.bone(`hand${s}`), fingers,
        shoulder: between('chest', `arm${s}`),
        toSide: new THREE.Quaternion().setFromUnitVectors(between(`arm${s}`, `fore${s}`).normalize(), vec([side, 0, 0])),
        foreDir: between(`fore${s}`, `hand${s}`).normalize(), palm, shape: 'open',
      };
    }) as [Arm, Arm];
    const front = vec([0, 0, 1]);
    this.legs = ['L', 'R'].map((s): Leg => ({
      thigh: model.bone(`thigh${s}`), shin: model.bone(`shin${s}`), foot: model.bone(`foot${s}`), toe: model.bone(`toe${s}`),
      hip: between('hips', `thigh${s}`),
      thighRest: facing(between(`thigh${s}`, `shin${s}`), front, new THREE.Quaternion()).invert(),
      shinRest: facing(between(`shin${s}`, `foot${s}`), front, new THREE.Quaternion()).invert(),
      ball: between(`foot${s}`, `toe${s}`), heel: vec([0, -at(`foot${s}`).y, -0.03]),
    })) as [Leg, Leg];

    this.grow(style);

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

  /** Gives her another hairstyle, which falls into place at once. */
  setHair(hair: DancerFile, style: Hairstyle) {
    this.model.setHair(hair, style.shadows);
    this.grow(style);
  }

  /** The strands that swing her hairstyle. */
  private grow(style: Hairstyle) {
    this.style = style.id;
    const { model } = this;
    const at = (name: string) => model.rest.get(name)!;
    const chest = at('chest');
    this.placeBalls(at('head').clone().add(tmpA.set(0, HEAD_MIDDLE, 0.004)), chest, qIdent, (i) => [at(i ? 'armR' : 'armL'), at(i ? 'foreR' : 'foreL'), at(i ? 'handR' : 'handL')], unmoved, 0);
    this.locks = [];
    for (const chain of [...HAIR_MOVES[style.id], ...ALWAYS]) {
      const { bones: names, shape } = chainOf(chain, model.rest);
      // A chain on another one grows from the bone nearest to its root.
      const on = chain.on === undefined ? 'head' : this.locks.find((l) => l.chain.name === chain.on)!.bones.map((o) => o.name).reduce((x, y) => (at(y).distanceTo(shape[0]) < at(x).distanceTo(shape[0]) ? y : x));
      const strand = new Strand(shape, chain);
      if (style.id !== 'long') strand.fit(shape, this.balls[chain.side]);
      this.locks.push({
        chain, strand, bones: names.map((n) => model.bone(n)), root: shape[0].clone().sub(at(on)), on: model.bone(on),
        ...(chain.lies && chain.side === 'front' && { onChest: shape.map((p) => p.clone().sub(chest)), carried: shape.map((p) => p.clone()) }),
      });
    }
  }

  /** `clothes`: files of pieces that are new to her (model.ts). */
  wear(outfit: Outfit, clothes?: Clothes) {
    this.model.wear(outfit, clothes);
    const now = shown(outfit).map(({ piece }) => piece), skirt = now.map(({ id }) => SKIRTS[id]).find(Boolean);
    this.padding = now.reduce((sum, { thick = 0 }) => sum + thick, 0);
    this.paddingFront = now.reduce((sum, { front = 0 }) => sum + front, 0);
    this.pouches = now.some(({ pouches }) => pouches) ? new Pouches(this.model, outfit.worn.gloves !== 'none') : undefined;
    this.trousers = now.some(({ trousers }) => trousers);
    if (skirt !== this.cloth?.skirt) this.cloth = skirt && new Cloth(skirt, this.model);
    // A pose she holds may look different in a skirt.
    if (this.posed(this.poseName) !== this.pose) this.setPose(this.poseName, this.now, 0.25, 0, this.strength);
  }

  /** A pose the way she does it in what she wears. */
  private posed(name: string) {
    const pose = (this.cloth && SKIRT_POSES[name]) ?? POSES[name];
    if (!pose) throw new Error(`Unknown pose "${name}"`);
    return pose;
  }

  get shadowMeshes() {
    return this.shadows;
  }

  private setPose(name: string, t: number, dur: number, snap: number, strength = 1) {
    this.pose = this.posed(name);
    this.poseName = name;
    copyBody(this.from, this.cur);
    this.blendT = t;
    const { slow } = this.pose;
    this.blendDur = Math.max(dur, slow ?? 0);
    this.snap = slow ? Math.min(snap, 0.6) : snap;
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
    if (t < this.moveT + 0.2 && this.poseName === 'stumble') return;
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

  /** Turns her back to the front, the short way round. */
  faceFront() {
    this.turn = Math.atan2(Math.sin(this.turn), Math.cos(this.turn));
    this.front = true;
  }

  /** Lets the player turn her by an angle. */
  turnBy(angle: number) {
    this.turn += angle;
    this.front = false;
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
    if (h.from === 'sh') out.multiplyScalar(this.upper + this.fore);
    else if (h.from === 'hip') out.applyQuaternion(qh).add(hipC).sub(shoulder);
    else if (h.from === 'head') out.multiplyScalar(HEAD_S).add(head).sub(shoulder);
    else if (h.from === 'chest') out.add(chest).sub(shoulder);
    else out.sub(shoulder);
  }

  update(t: number, beat: number, dt: number, energy: number) {
    this.now = t;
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
    if (this.front) this.turn *= Math.exp(-dt * 7);
    group.rotation.y = this.turn + (spin > 0 && spin < 1 ? smooth(spin) * Math.PI * 2 * this.spinTurns : 0);
    this.rootX += ((t < this.travelEnd ? this.travelX : 0) - this.rootX) * (1 - Math.exp(-dt * (t < this.travelEnd ? 9 : 4)));
    group.position.set(this.rootX, airY, 0);

    // Always-on groove: sink on the beat, breathe between.
    const ph = beat - Math.floor(beat);
    const dip = 0.5 + 0.5 * Math.cos(ph * Math.PI * 2);
    const amp = (this.holdPose ? 0.35 : 1) * (0.016 + 0.018 * energy) * (airY > 0.01 ? 0 : 1);
    const sway = Math.sin(beat * Math.PI) * 0.012 * (0.5 + energy);

    // Feet.
    const kf = pose.slow ? kc : smooth(clamp01(x * 1.15));
    for (const i of [0, 1] as const) {
      const a = from.foot[i];
      const b = i ? pose.fr : pose.fl;
      const o = cur.foot[i];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      o.x = mix(a.x, b.x, kf); o.z = mix(a.z, b.z, kf);
      o.yaw = mix(a.yaw, b.yaw, kf); o.toe = mix(a.toe, b.toe, kf);
      o.up = mix(a.up, b.up, kf);
      const lift = Math.sin(Math.PI * kf) * Math.min(0.08, dist * 0.35) * (pose.slow ? 0.3 : 1);
      this.placeFoot(i, o, lift, ankles[i]);
    }

    // Pelvis, lowered when a leg would otherwise be over-stretched.
    const { model, legs } = this;
    const rest = (name: string) => model.rest.get(name)!;
    const hip = tmpD.set(cur.hip.x + sway, rest('hips').y + cur.hip.y - amp * dip, cur.hip.z);
    const maxLeg = (this.thigh + this.shin) * 0.994;
    for (const i of [0, 1] as const) {
      const j = legs[i].hip;
      const dx = ankles[i].x - (hip.x + j.x);
      const dz = ankles[i].z - (hip.z + j.z);
      hip.y = Math.min(hip.y, ankles[i].y + Math.sqrt(Math.max(0.02, maxLeg * maxLeg - dx * dx - dz * dz)) - j.y);
    }
    const qh = quat(tmpA.copy(cur.hipR).setZ(cur.hipR.z + sway * 120), qHip);
    const qc = quat(tmpA.set(cur.chest.x + dip * 2.5 * energy, cur.chest.y, cur.chest.z), qChest).premultiply(qh);
    /** Where a joint ends up when it is carried by another one. */
    const carried = (name: string, by: string, pos: THREE.Vector3, q: THREE.Quaternion, out: THREE.Vector3) => out.copy(rest(name)).sub(rest(by)).applyQuaternion(q).add(pos);
    const pivot = carried('chest', 'hips', hip, qh, P.pivot);
    const chestC = P.chest.set(0, 0.18, 0).applyQuaternion(qc).add(pivot);
    const neck = carried('neck', 'chest', pivot, qc, P.neck);
    qHead.copy(qc).slerp(qIdent, 0.45);
    qHead.multiply(quat(tmpA.set(cur.head.x + dip * 5 * energy, cur.head.y, cur.head.z), qTmp));
    qNeck.copy(qc).slerp(qHead, 0.5);
    const skull = carried('head', 'neck', neck, qNeck, P.skull);
    const headC = P.head.set(0, HEAD_MIDDLE, 0.004).applyQuaternion(qHead).add(skull);
    const put = (name: string, pos: THREE.Vector3, q: THREE.Quaternion) => {
      const b = model.bone(name);
      b.position.copy(pos);
      b.quaternion.copy(q);
    };
    put('hips', hip, qh);
    put('chest', pivot, qc);
    // The waist follows half of both.
    carried('waist', 'hips', hip, qh, tmpA).add(carried('waist', 'chest', pivot, qc, tmpB)).multiplyScalar(0.5);
    put('waist', tmpA, qTmp.copy(qh).slerp(qc, 0.5));
    put('neck', neck, qNeck);
    put('head', skull, qHead);

    // Legs: knees point the way the feet do.
    for (const i of [0, 1] as const) {
      const L = legs[i];
      const j = P.leg.copy(L.hip).applyQuaternion(qh).add(hip);
      const yaw = cur.foot[i].yaw * DEG;
      const front = P.front.set(Math.sin(yaw) * 1.1, 0.25, Math.cos(yaw));
      solve(j, tmpC.copy(ankles[i]), this.thigh, this.shin, front, P.knee, P.ankle);
      L.thigh.position.copy(j);
      facing(tmpA.subVectors(P.knee, j), front, L.thigh.quaternion).multiply(L.thighRest);
      L.shin.position.copy(P.knee);
      facing(tmpA.subVectors(P.ankle, P.knee), front, L.shin.quaternion).multiply(L.shinRest);
    }
    this.pouches?.update();

    // Arms.
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const h = i ? pose.hr : pose.hl;
      const n = i ? N.hr : N.hl;
      const raise = clamp01(cur.hand[i].y / (this.upper + this.fore));
      const sh = P.sh[i].set(side * -0.012 * raise, 0.035 * raise, 0).add(this.arms[i].shoulder).applyQuaternion(qc).add(pivot);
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
      solve(sh, tmpC, this.upper, this.fore, cur.elbow[i], P.el[i], P.wr[i]);
      // A hand on her hip lies on the skirt or the pouch, not in it.
      if (this.cloth?.outside(tmpA.subVectors(P.wr[i], P.el[i]).setLength(FIST).add(P.wr[i]), hip, qh, tmpB) || this.pouches?.outside(P.el[i], P.wr[i], tmpB)) solve(sh, tmpC.add(tmpB), this.upper, this.fore, cur.elbow[i], P.el[i], P.wr[i]);
      // Fingers take the new shape once most of the way into the pose.
      if (x > 0.35) this.arms[i].shape = h.shape;
      this.placeArm(i, dt);
    }

    // Hair, simulated in world space, so spins and jumps throw it around.
    group.updateMatrixWorld(true);
    this.heart.copy(chestC).applyMatrix4(group.matrixWorld);
    this.swingHair(dt, skull, headC, pivot, qc);
    if (this.cloth) {
      this.cloth.update(dt, this.trousers, group.matrixWorld);
      model.dressed();
    }

    // Face.
    const blinking = t % 3.7 < 0.11 || (t + 1.3) % 5.9 < 0.1;
    const nose = tmpA.set(0, 0, 1).applyQuaternion(qHead).transformDirection(group.matrixWorld);
    const eye = tmpB.copy(headC).applyMatrix4(group.matrixWorld).sub(this.viewer).negate();
    const turned = Math.abs(Math.sin(Math.atan2(nose.x, nose.z) - Math.atan2(eye.x, eye.z)));
    model.face.draw(t < this.moodUntil ? this.mood : this.baseMood, blinking, clamp01(Math.abs(cur.head.y) / 30) * -Math.sign(cur.head.y), clamp01(turned * 2 - 1));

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
  }

  private placeFoot(i: 0 | 1, o: Foot, lift: number, ankle: THREE.Vector3) {
    const L = this.legs[i];
    const up = o.up + lift;
    const q = L.foot.quaternion.setFromEuler(eul.set(o.toe * DEG, o.yaw * DEG, 0));
    // Pivot on the ball of the foot when the heel lifts, on the heel when the toes do.
    const pivot = o.toe >= 0 ? L.ball : L.heel;
    ankle.copy(pivot).applyQuaternion(qTmp.setFromEuler(eul.set(0, o.yaw * DEG, 0))).sub(tmpA.copy(pivot).applyQuaternion(q));
    ankle.x += o.x;
    ankle.y += up - L.heel.y;
    ankle.z += o.z;
    L.foot.position.copy(ankle);
    // On the floor the toes stay flat under a lifted heel.
    L.toe.position.copy(L.ball).applyQuaternion(q).add(ankle);
    L.toe.quaternion.setFromEuler(eul.set(o.toe * DEG * (o.toe > 0 ? clamp01(up / 0.08) : 1), o.yaw * DEG, 0));
  }

  private placeArm(i: 0 | 1, dt: number) {
    const A = this.arms[i];
    const side = i ? 1 : -1;
    const sh = P.sh[i], el = P.el[i], wr = P.wr[i];
    // Swung from straight out to the side, the way a shoulder turns, so the skin twists as little as possible.
    tmpA.subVectors(el, sh).normalize().applyQuaternion(qTmp.copy(qChest).invert());
    A.arm.position.copy(sh);
    A.arm.quaternion.copy(qChest).multiply(qTmp.setFromUnitVectors(tmpB.set(side, 0, 0), tmpA)).multiply(A.toSide);
    const dir = P.dir.subVectors(wr, el).normalize();
    A.fore.position.copy(el);
    A.fore.quaternion.setFromUnitVectors(tmpA.copy(A.foreDir).applyQuaternion(A.arm.quaternion), dir).multiply(A.arm.quaternion);
    // Raised palms face the viewer, hanging ones the body, and hands held out in front face down.
    const down = clamp01(-dir.y * 1.4 - 0.2);
    const want = tmpB.set(side * mix(-0.35, -1, down), -1.3 * Math.max(0, dir.z) ** 2, mix(1, 0.2, down));
    want.addScaledVector(dir, -want.dot(dir)).normalize();
    const now = tmpA.copy(A.palm).applyQuaternion(A.fore.quaternion);
    now.addScaledVector(dir, -now.dot(dir)).normalize();
    const roll = Math.max(-2.4, Math.min(2.4, Math.atan2(tmpC.crossVectors(now, want).dot(dir), now.dot(want))));
    A.twist.position.lerpVectors(el, wr, 0.5);
    A.twist.quaternion.setFromAxisAngle(dir, roll * 0.5).multiply(A.fore.quaternion);
    A.hand.position.copy(wr);
    A.hand.quaternion.setFromAxisAngle(dir, roll).multiply(A.fore.quaternion);
    const k = 1 - Math.exp(-dt * 22);
    A.fingers.forEach((f, j) => {
      const [a, b] = f.bones;
      const goal = CURL[A.shape][j];
      f.bend[0] += (goal[0] - f.bend[0]) * k;
      f.bend[1] += (goal[1] - f.bend[1]) * k;
      a.position.copy(f.at[0]).applyQuaternion(A.hand.quaternion).add(wr);
      a.quaternion.copy(A.hand.quaternion).multiply(qTmp.setFromAxisAngle(f.axis[0], f.bend[0]));
      b.position.copy(f.at[1]).applyQuaternion(a.quaternion).add(a.position);
      b.quaternion.copy(a.quaternion).multiply(qTmp.setFromAxisAngle(f.axis[1], f.bend[1]));
    });
  }

  /** Puts head, chest, back, shoulders and arms in the way of her hair. `arm`: shoulder, elbow and wrist. */
  private placeBalls(headC: THREE.Vector3, chest: THREE.Vector3, qc: THREE.Quaternion, arm: (i: 0 | 1) => THREE.Vector3[], matrixWorld: THREE.Matrix4, padding: number) {
    // Arms sweep it behind her: lifted from below, long hair would pile up on the shoulder. Bent over, it falls past them.
    const upright = tmpA.set(0, 1, 0).applyQuaternion(qc).y > 0.88;
    const behind = upright ? P.behind.set(0, 0, -1).applyQuaternion(qc).setY(0).transformDirection(matrixWorld) : undefined;
    const before = P.before.set(0, 0, 1).applyQuaternion(qc).transformDirection(matrixWorld);
    // Bent over, hair hangs down through her back: the shortest way out could be through the chest.
    const over = upright ? undefined : P.over.copy(before).negate();
    for (const side of ['back', 'front'] as const) {
      const balls = this.balls[side];
      let used = 0;
      const ball = (r: number, set: (at: THREE.Vector3) => THREE.Vector3, push?: THREE.Vector3, more = 0) => {
        const b = balls[used++] ??= { at: vec(), r };
        set(b.at).applyMatrix4(matrixWorld);
        b.r = r + more;
        b.push = push;
        b.more = more;
      };
      const sweep = side === 'back' ? behind : before;
      ball(0.11, (at) => at.copy(headC));
      for (const [x, y, z, r] of side === 'back' ? BACK : FRONT) ball(r + padding, (at) => at.set(x, y, z).applyQuaternion(qc).add(chest), side === 'back' ? over : before, side === 'back' ? 0 : this.paddingFront);
      for (const i of [0, 1] as const) {
        const [sh, el, wr] = arm(i);
        ball(0.07 + padding, (at) => at.copy(sh), sweep);
        ball(0.052, (at) => at.lerpVectors(sh, el, 0.5), sweep);
        ball(0.05, (at) => at.copy(el), sweep);
        if (this.style === 'long') continue;
        ball(0.045, (at) => at.lerpVectors(el, wr, 0.5), sweep);
        ball(0.045, (at) => at.copy(wr), sweep);
      }
    }
  }

  private swingHair(dt: number, skull: THREE.Vector3, headC: THREE.Vector3, chest: THREE.Vector3, qc: THREE.Quaternion) {
    const { matrixWorld } = this.group;
    this.placeBalls(headC, chest, qc, (i) => [P.sh[i], P.el[i], P.wr[i]], matrixWorld, this.padding);
    const qGroup = P.qGroup.setFromRotationMatrix(matrixWorld);
    const qWorld = P.qWorld.copy(qGroup).multiply(qHead);
    tmpA.set(0, 0, 1).applyQuaternion(qWorld);
    const heading = P.heading.setFromAxisAngle(tmpB.set(0, 1, 0), Math.atan2(tmpA.x, tmpA.z));
    const toGroup = inv.copy(matrixWorld).invert();
    // Leaning far forward, long hair slides along her back; straight down it would hang through her.
    const lean = Math.asin(Math.max(0, Math.min(1, -P.before.y))) / DEG;
    const onBack = P.onBack.copy(heading).slerp(P.qOn.copy(qGroup).multiply(qc), smooth(clamp01((lean - 17) / 16)) * Math.min(1, 42 / Math.max(lean, 1)));
    // Bent over, hair hangs off her chest instead of lying on it.
    const lying = clamp01(tmpA.set(0, 1, 0).applyQuaternion(qc).y * 1.6 - 0.6);
    /** Moves the bones to where the strand is now. */
    const pose = ({ strand, bones, on }: Lock) => {
      const q = P.q.copy(on.quaternion);
      bones.forEach((b, k) => {
        b.position.copy(strand.pts[k]).applyMatrix4(toGroup);
        tmpB.copy(strand.pts[k + 1]).applyMatrix4(toGroup).sub(b.position).normalize();
        q.premultiply(qTmp.setFromUnitVectors(tmpC.copy(strand.links[k]).normalize().applyQuaternion(q), tmpB));
        b.quaternion.copy(q);
      });
    };
    const together: Lock[] = [];
    for (const lock of this.locks) {
      const { chain, strand, root, on, onChest, carried } = lock;
      tmpA.copy(root).applyQuaternion(on.quaternion).add(on.position).applyMatrix4(matrixWorld);
      onChest?.forEach((p, i) => carried![i].copy(p).setZ(p.z + this.paddingFront).applyQuaternion(qc).add(chest).applyMatrix4(matrixWorld));
      const turn = chain.on ? P.qOn.copy(qGroup).multiply(on.quaternion) : qWorld;
      strand.update(tmpA, turn, chain.on ? P.level.copy(turn).slerp(heading, 0.5) : chain.lies && chain.side === 'back' ? onBack : heading, dt, this.balls[chain.side], carried && { to: carried, share: chain.lies! * lying });
      if (chain.linked) together.push(lock);
      else pose(lock);
    }
    if (!together.length) return;
    Strand.link(together.map((l) => l.strand), together[0].chain.linked!, dt);
    together.forEach(pose);
  }

  setLook(a: THREE.Color, b: THREE.Color, rainbow: number) {
    look.uRimA.value.copy(a);
    look.uRimB.value.copy(b);
    look.uRainbow.value = rainbow;
  }
}

const qIdent = new THREE.Quaternion();
const qHip = new THREE.Quaternion(), qChest = new THREE.Quaternion(), qNeck = new THREE.Quaternion(), qHead = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
const ankles: [THREE.Vector3, THREE.Vector3] = [vec(), vec()];
const P = {
  behind: vec(), before: vec(), over: vec(), pivot: vec(), chest: vec(), neck: vec(), skull: vec(), head: vec(), leg: vec(), knee: vec(), ankle: vec(), front: vec(), dir: vec(),
  sh: [vec(), vec()], el: [vec(), vec()], wr: [vec(), vec()],
  q: new THREE.Quaternion(), qOn: new THREE.Quaternion(), level: new THREE.Quaternion(), onBack: new THREE.Quaternion(), qGroup: new THREE.Quaternion(), qWorld: new THREE.Quaternion(), heading: new THREE.Quaternion(),
};
const inv = new THREE.Matrix4(), unmoved = new THREE.Matrix4();
