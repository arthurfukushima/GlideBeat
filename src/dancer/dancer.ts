import * as THREE from 'three';
import type { Judge } from '../game/scoring.ts';
import { Cloth } from './cloth.ts';
import type { Mood } from './face.ts';
import { ALWAYS, type Chain, chainOf, HAIR_MOVES } from './hair.ts';
import { J, JOINTS, kneeOf, type Lead, solve } from './joints.ts';
import { look } from './materials.ts';
import { type Clothes, type DancerFile, DancerModel } from './model.ts';
import { type Hairstyle, type Outfit, shown } from './wardrobe.ts';
import { blowLasts, MOVES, type Move } from './moves.ts';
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

const axisX = vec(), axisY = vec(), axisZ = vec();
const basis = new THREE.Matrix4();
/** Orientation of a leg bone that points along `dir` and bends around `hinge`, which is at a right angle to it and points to her left side at rest. */
function hinged(dir: THREE.Vector3, hinge: THREE.Vector3, out: THREE.Quaternion) {
  axisY.copy(dir).normalize().negate();
  axisX.copy(hinge).addScaledVector(axisY, -hinge.dot(axisY)).normalize();
  axisZ.crossVectors(axisX, axisY);
  return out.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
}
/** How far an ankle bends in the air, in degrees: toes up, toes down, and to either side. */
const ANKLE = { up: 20, down: 55, aside: 14 };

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
  /** How far the hand is turned against the forearm, in radians. */
  roll: number;
  /** The way her elbow goes round the arm into the pose, in radians, once that is known. */
  way: number | null;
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
  /** Seconds a jump, spin or somersault takes, instead of the length in the move. */
  seconds?: number;
  /** 0 to 3: how fired up the dancer is. */
  tier?: number;
  accent?: boolean;
}

export class Dancer {
  readonly group: THREE.Group;
  readonly reflection: THREE.Group;
  /** World position of the chest, target for energy orbs. */
  readonly heart = vec();
  /** The chest, hands and feet in the scene, for trails of light. */
  readonly body = [this.heart, vec(), vec(), vec(), vec()] as const;
  /** Every joint in the scene. Only kept up to date while `rail` or `tracked` is set. */
  readonly joints = Array.from({ length: JOINTS }, () => vec());
  tracked = false;
  /** In a boss battle the fight says exactly where she is: metres, and radians. */
  rail: { x: number; y: number; z: number; yaw: number; flip: number } | null = null;
  lead: Lead | null = null;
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
  /** Height off the floor, and what is left of it when a new move cuts a jump short. */
  private airY = 0;
  private airRest = 0;
  private landing: string | null = null;
  /** When she last began to come down in one. */
  private landed = -9;
  private flipT = -9;
  private flipDur = 0.4;
  private flipFrom = 0;
  private flipTo = 0;
  /** A leap crosses the stage in a set time. */
  private leapT = -9;
  private leapDur = 0.1;
  private readonly leapFrom = { x: 0, z: 0 };
  private travelX = 0;
  private travelEnd = -9;
  private rootX = 0;
  private rootZ = 0;
  /** Where she belongs, in metres from the middle of the stage. */
  private readonly place = { x: 0, z: 0 };
  private grooveBeat = -1;
  private mood: Mood = 'smile';
  private moodUntil = -9;
  private flash = 0;
  /** Mood shown between moves. */
  baseMood: Mood = 'smile';
  /** When set, the dancer stays in this pose instead of grooving (results, fail). */
  holdPose: string | null = null;
  /** What she does between moves: dance on the spot, or keep her fists up. */
  stance: 'groove' | 'guard' = 'groove';
  /** Metres per second that she walks between moves. Backwards if it is negative. */
  walking = 0;
  /** Where she turns to, in radians: by hand on the style screen, towards enemies in a fight. */
  private turn = 0;
  private turned = 0;
  private turnRate = 7;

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
    this.group.rotation.order = 'YXZ';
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
        foreDir: between(`fore${s}`, `hand${s}`).normalize(), palm, shape: 'open', roll: 0, way: null,
      };
    }) as [Arm, Arm];
    const hinge = vec([1, 0, 0]);
    this.legs = ['L', 'R'].map((s): Leg => ({
      thigh: model.bone(`thigh${s}`), shin: model.bone(`shin${s}`), foot: model.bone(`foot${s}`), toe: model.bone(`toe${s}`),
      hip: between('hips', `thigh${s}`),
      thighRest: hinged(between(`thigh${s}`, `shin${s}`), hinge, new THREE.Quaternion()).invert(),
      shinRest: hinged(between(`shin${s}`, `foot${s}`), hinge, new THREE.Quaternion()).invert(),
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
    for (const arm of this.arms) arm.way = null;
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
    if (move.blow) {
      // A blow has to land the moment the player taps.
      if (!move.loop) this.moveEnd = o.t + blowLasts(o.spb);
      this.setPose(move.poses[0], o.t, 0.075, 0.8);
    } else this.setPose(move.poses[0], o.t, perfect ? 0.13 : good ? 0.24 : 0.17, perfect ? 1.9 : good ? 0 : 0.9, good ? 0.8 : 1);
    const beats = (move.beats ?? 1) * o.spb;
    const len = o.seconds ?? Math.min(0.62, Math.max(0.36, beats));
    if (this.stance === 'guard') this.tumble(move, o.t, len);
    if (move.jump) { this.airT = o.t; this.airDur = len; this.airH = move.jump * (good ? 0.6 : 0.85 + tier * 0.08); }
    else if (o.accent && tier >= 2 && !move.loop && !move.spin && !move.blow) { this.airT = o.t; this.airDur = 0.34; this.airH = 0.1 + tier * 0.03; }
    if (move.spin) { this.spinT = o.t; this.spinDur = len; this.spinTurns = move.spin * (tier >= 3 && perfect ? 2 : 1); }
    if (move.travel) { this.travelX = move.travel; this.travelEnd = o.t + beats; }
    const m = POSES[move.poses[move.poses.length - 1]].mood ?? 'smile';
    this.setMood(tier >= 3 ? 'star' : good ? 'smile' : m, o.t, 1.2);
    this.flash = Math.max(this.flash, perfect ? 0.7 : 0.35);
  }

  /** Somersaults, and what becomes of a jump that is cut short. */
  private tumble(move: Move, t: number, len: number) {
    const flipped = this.flipAngle(t);
    this.airRest = this.airY;
    this.landing = move.land ?? null;
    if (move.flip) {
      this.flipFrom = 0;
      this.flipTo = move.flip * Math.PI * 2;
      this.flipDur = len;
      this.flipT = t;
    } else if (flipped) {
      // Cut short: whips round the rest of the way.
      this.flipFrom = flipped;
      this.flipTo = Math.abs(flipped) > 2 ? Math.sign(flipped) * Math.PI * 2 : 0;
      this.flipDur = 0.07;
      this.flipT = t;
    }
    // Stays in the pose until she is back on the floor.
    if (move.land) this.moveEnd = t + len + 0.1;
    if (this.airY > 0) this.airT = -99;
  }

  private flipAngle(t: number) {
    const u = (t - this.flipT) / this.flipDur;
    return u >= 0 && u < 1 ? mix(this.flipFrom, this.flipTo, u) : 0;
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
  freeze(name: string, t: number, dur = 0.25, snap = 1.2) {
    this.move = null;
    this.holdPose = name;
    this.setPose(name, t, dur, snap);
    const m = POSES[name].mood;
    if (m) this.setMood(m, t, 1e6);
  }

  relax(t: number) {
    this.holdPose = null;
    this.move = null;
    this.moodUntil = t;
    this.grooveBeat = -1;
    // The clock may have jumped (new song), so forget anything timed.
    this.airT = this.spinT = this.flipT = this.leapT = this.travelEnd = this.moveT = -99;
    this.airY = this.airRest = 0;
    this.landing = null;
  }

  /** Where she faces now, in radians from the camera. */
  get facing() {
    return this.turned;
  }

  /** Turns her back to the front, the short way round. */
  faceFront() {
    this.faceTo(0);
    this.turnRate = 7;
  }

  /** Turns towards an angle the short way round (0 = the camera, positive = screen right). */
  faceTo(yaw: number) {
    this.turned = Math.atan2(Math.sin(this.turned), Math.cos(this.turned));
    const off = yaw - this.turned;
    this.turn = this.turned + Math.atan2(Math.sin(off), Math.cos(off));
    this.turnRate = this.stance === 'guard' ? 30 : 14;
  }

  /** Lets the player turn her by an angle. */
  turnBy(angle: number) {
    this.turn = this.turned += angle;
  }

  /** Steps to a place on the stage. */
  goTo(x: number, z: number) {
    this.place.x = x;
    this.place.z = z;
  }

  /** Crosses the stage to a place, starting now and arriving on time. */
  leap(x: number, z: number, t: number, seconds: number) {
    this.leapFrom.x = this.rootX;
    this.leapFrom.z = this.rootZ;
    this.leapT = t;
    this.leapDur = seconds;
    this.goTo(x, z);
  }

  get position(): { x: number; z: number } {
    return { x: this.rootX, z: this.rootZ };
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
    if (this.stance === 'guard' && Math.abs(this.walking) > 0.3) {
      // Steps on the beat, or twice per beat, whichever comes closest to half a metre. On her way back they are quick and short.
      const rate = Math.min(this.walking > 0 ? 2 : 4, Math.max(1, Math.round((Math.abs(this.walking) * this.spb) / 0.5)));
      const step = Math.floor(beat * rate), since = t - this.blendT;
      // When the rate changes, the next step waits until this one can be seen.
      if (step === this.grooveBeat || (since >= 0 && since < 0.1)) return;
      this.grooveBeat = step;
      const run = this.walking > 0 && Math.cos(this.turn) < -0.6;
      this.setPose((run ? 'runA' : 'march') + (step % 2 ? 'R' : ''), t, Math.min(0.32, (this.spb / rate) * 0.95), 0.1);
      return;
    }
    const b = Math.floor(beat);
    if (b !== this.grooveBeat) {
      this.grooveBeat = b;
      if (this.stance === 'guard') {
        this.setPose(b % 2 ? 'guardLow' : 'guard', t, Math.min(0.3, this.spb * 0.7), 0.25);
        return;
      }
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
    const arc = air > 0 && air < 1 ? 4 * air * (1 - air) * this.airH : 0;
    const { rail } = this, tracked = !!rail || this.tracked;
    const airY = rail ? rail.y : Math.max(arc, this.airRest * (1 - clamp01((t - this.moveT) / 0.16)));
    this.airY = airY;
    if (this.landing && air >= 0.74) {
      this.setPose(this.landing, t, 0.13, 0.3);
      this.landed = t;
      this.landing = null;
    }
    const spin = clamp01((t - this.spinT) / this.spinDur);
    this.turned += (this.turn - this.turned) * (1 - Math.exp(-dt * this.turnRate));
    group.rotation.y = this.turned + (spin > 0 && spin < 1 ? smooth(spin) * Math.PI * 2 * this.spinTurns : 0);
    const pace = this.stance === 'guard' ? 18 : t < this.travelEnd ? 9 : 4;
    const leap = (t - this.leapT) / this.leapDur;
    if (leap >= 0 && leap < 1) {
      // Fast from the first frame, and still fast when the blow lands.
      const u = 1 - (1 - leap) ** 1.35;
      this.rootX = mix(this.leapFrom.x, this.place.x, u);
      this.rootZ = mix(this.leapFrom.z, this.place.z, u);
    } else {
      this.rootX += (this.place.x + (t < this.travelEnd ? this.travelX : 0) - this.rootX) * (1 - Math.exp(-dt * pace));
      this.rootZ += (this.place.z - this.rootZ) * (1 - Math.exp(-dt * pace));
    }
    if (rail) {
      this.rootX = this.place.x = rail.x;
      this.rootZ = this.place.z = rail.z;
      this.turn = this.turned = group.rotation.y = rail.yaw;
    }
    // Somersaults turn around the hips, not the feet.
    const flip = rail ? rail.flip : this.flipAngle(t);
    const waist = this.model.rest.get('hips')!.y, back = Math.sin(flip) * waist, yaw = group.rotation.y;
    group.rotation.x = flip;
    group.position.set(this.rootX - back * Math.sin(yaw), airY + (1 - Math.cos(flip)) * waist, this.rootZ - back * Math.cos(yaw));
    if (tracked) {
      group.updateMatrix();
      fromScene.copy(group.matrix).invert();
    }

    // Always-on groove: sink on the beat, breathe between.
    const ph = beat - Math.floor(beat);
    const dip = 0.5 + 0.5 * Math.cos(ph * Math.PI * 2);
    const amp = (this.holdPose ? 0.35 : 1) * (0.016 + 0.018 * energy) * (airY > 0.01 ? 0 : 1);
    const sway = Math.sin(beat * Math.PI) * 0.012 * (0.5 + energy);

    // Feet.
    // Coming down from a jump they lead: hips that drop first would push her knees into her chest.
    const kf = this.landed === this.blendT ? Math.max(kc, smooth(clamp01(x * 1.6))) : pose.slow ? kc : smooth(clamp01(x * 1.15));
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

    // Legs: knees point the way the feet do. Thigh and shin turn around the same hinge, however far the knee is bent.
    for (const i of [0, 1] as const) {
      const L = legs[i];
      const j = P.leg.copy(L.hip).applyQuaternion(qh).add(hip);
      const yaw = cur.foot[i].yaw * DEG;
      const front = kneeOf(tmpA.subVectors(ankles[i], j), yaw, P.front);
      const hinge = P.hinge.crossVectors(front, tmpA);
      solve(j, tmpC.copy(ankles[i]), this.thigh, this.shin, front, P.knee, P.ankle);
      if (tracked) {
        this.locate(J.leg + i, j);
        this.locate(J.knee + i, P.knee);
        this.locate(J.ankle + i, P.ankle);
        if (this.lead?.limb(J.ankle + i, this.joints, ledTo)) {
          ledTo.applyMatrix4(fromScene);
          kneeOf(tmpA.subVectors(ledTo, j), yaw, front);
          hinge.crossVectors(front, tmpA);
          solve(j, ledTo, this.thigh, this.shin, front, P.knee, P.ankle);
          const off = tmpC.subVectors(P.ankle, ankles[i]);
          for (const o of [ankles[i], L.foot.position, L.toe.position]) o.add(off);
          this.locate(J.knee + i, P.knee);
          this.locate(J.ankle + i, P.ankle);
        }
      }
      L.thigh.position.copy(j);
      hinged(tmpA.subVectors(P.knee, j), hinge, L.thigh.quaternion).multiply(L.thighRest);
      L.shin.position.copy(P.knee);
      hinged(tmpA.subVectors(P.ankle, P.knee), hinge, L.shin.quaternion).multiply(L.shinRest);
      this.hangFoot(i, ankles[i]);
      if (tracked) this.locate(J.toe + i, tmpC.copy(L.ball).applyQuaternion(L.foot.quaternion).add(ankles[i]));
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
      this.turnElbow(i, tmpA, h.elbow, kc);
      tmpC.addVectors(sh, out);
      solve(sh, tmpC, this.upper, this.fore, cur.elbow[i], P.el[i], P.wr[i]);
      // A hand on her hip lies on the skirt or the pouch, not in it.
      if (this.cloth?.outside(tmpA.subVectors(P.wr[i], P.el[i]).setLength(FIST).add(P.wr[i]), hip, qh, tmpB) || this.pouches?.outside(P.el[i], P.wr[i], tmpB)) solve(sh, tmpC.add(tmpB), this.upper, this.fore, cur.elbow[i], P.el[i], P.wr[i]);
      if (tracked) {
        this.locate(J.shoulder + i, sh);
        this.locate(J.elbow + i, P.el[i]);
        this.locate(J.wrist + i, P.wr[i]);
        if (this.lead?.limb(J.wrist + i, this.joints, ledTo)) this.reach(i, ledTo);
      }
      // Fingers take the new shape once most of the way into the pose.
      if (x > 0.35) this.arms[i].shape = h.shape;
      this.placeArm(i, dt);
    }

    if (tracked) {
      this.locate(J.hip, hip);
      this.locate(J.waist, pivot);
      this.locate(J.neck, neck);
      this.locate(J.head, headC);
      this.locate(J.face, tmpC.set(0, 0, 0.2).applyQuaternion(qHead).add(headC));
      this.locate(J.crown, tmpC.set(0, 0.2, 0).applyQuaternion(qHead).add(headC));
      if (this.lead?.body(this.joints, ledTo)) {
        const shift = lean.copy(ledTo);
        group.position.add(shift);
        for (const q of this.joints) q.add(shift);
        // The body moved for the hand that fell short. The other one had arrived already, so both look again.
        for (const i of [0, 1] as const) {
          if (shift.lengthSq() < 1e-6 || !this.lead.limb(J.wrist + i, this.joints, ledTo)) continue;
          this.reach(i, ledTo.sub(shift));
          this.joints[J.elbow + i].add(shift);
          this.joints[J.wrist + i].add(shift);
          this.placeArm(i, 0);
        }
      }
    }

    // Hair, simulated in world space, so spins and jumps throw it around.
    group.updateMatrixWorld(true);
    this.heart.copy(chestC).applyMatrix4(group.matrixWorld);
    for (const i of [0, 1] as const) {
      this.body[1 + i].copy(P.wr[i]).applyMatrix4(group.matrixWorld);
      this.body[3 + i].copy(ankles[i]).applyMatrix4(group.matrixWorld);
    }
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
      m.position.set(this.rootX + p2.x * Math.cos(r) + p2.z * Math.sin(r), 0.004 + i * 0.001, this.rootZ + p2.z * Math.cos(r) - p2.x * Math.sin(r) + 0.02);
      m.scale.set(size, 1, size * 0.62);
      (m.material as THREE.ShaderMaterial).uniforms.uA.value = (i < 2 ? 0.7 : 0.45) * lift;
    }
    this.flash *= Math.exp(-dt * 6);
    look.uFlash.value = this.flash;
    group.updateMatrixWorld(true);
  }

  private locate(joint: number, at: THREE.Vector3) {
    this.joints[joint].copy(at).applyMatrix4(this.group.matrix);
  }

  /** Swings an elbow round the line from shoulder to hand, into the direction `to`. In a straight line it would cut through the arm whenever it changes sides,
   *  and bend the wrong way on the other side of it. `goal`: where the hand will be, from the shoulder. */
  private turnElbow(i: 0 | 1, goal: THREE.Vector3, to: V3, k: number) {
    const A = this.arms[i], { cur, from } = this, out = cur.elbow[i], end = P.end.copy(goal).normalize();
    const b = P.b.set(...to).addScaledVector(end, -P.b.dot(end)), a = P.a.copy(from.elbow[i]), start = tmpB.copy(from.hand[i]).normalize();
    a.addScaledVector(start, -a.dot(start)).applyQuaternion(qTmp.setFromUnitVectors(start, end));
    if (a.lengthSq() < 1e-4 || b.lengthSq() < 1e-4) return void out.lerpVectors(from.elbow[i], tmpB.set(...to), k);
    let angle = Math.atan2(tmpB.crossVectors(a, b).dot(end), a.dot(b));
    // From one side to the other it goes behind her arm, as elbows do.
    if (A.way === null) A.way = Math.abs(angle) > 2 && tmpB.copy(a).applyAxisAngle(end, angle / 2).z > 0 ? angle - Math.sign(angle) * Math.PI * 2 : angle;
    angle += Math.round((A.way - angle) / (Math.PI * 2)) * Math.PI * 2;
    out.copy(a).normalize().applyAxisAngle(end, angle * k).applyQuaternion(qTmp.setFromUnitVectors(end, tmpB.copy(cur.hand[i]).normalize()));
  }

  /** Leads a hand to a place in the scene. */
  private reach(i: 0 | 1, to: THREE.Vector3) {
    solve(P.sh[i], to.applyMatrix4(fromScene), this.upper, this.fore, this.cur.elbow[i], P.el[i], P.wr[i]);
    this.locate(J.elbow + i, P.el[i]);
    this.locate(J.wrist + i, P.wr[i]);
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

  /** Off the floor a foot belongs to its shin: it points where the pose wants it as far as her ankle goes, and never rolls over. */
  private hangFoot(i: 0 | 1, ankle: THREE.Vector3) {
    const L = this.legs[i], k = smooth(clamp01((this.cur.foot[i].up - 0.04) / 0.14));
    if (!k) return;
    const { foot, toe } = L, was = P.q.copy(foot.quaternion).invert();
    tmpA.set(0, 0, 1).applyQuaternion(foot.quaternion).applyQuaternion(qTmp.copy(L.shin.quaternion).invert());
    const bend = Math.max(-ANKLE.up, Math.min(ANKLE.down, Math.asin(Math.max(-1, Math.min(1, -tmpA.y))) / DEG));
    const aside = Math.max(-ANKLE.aside, Math.min(ANKLE.aside, Math.asin(Math.max(-1, Math.min(1, tmpA.x))) / DEG));
    foot.quaternion.slerp(P.qOn.copy(L.shin.quaternion).multiply(qTmp.setFromEuler(eul.set(bend * DEG, aside * DEG, 0))), k);
    // The toes come along.
    toe.quaternion.premultiply(was.premultiply(foot.quaternion));
    toe.position.copy(L.ball).applyQuaternion(foot.quaternion).add(ankle);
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
    // Near the end of its reach a hand stays on the side it is on. Only far past it, it turns back the other way, which takes it a moment.
    let goal = Math.atan2(tmpC.crossVectors(now, want).dot(dir), now.dot(want));
    goal += Math.round((A.roll - goal) / (Math.PI * 2)) * Math.PI * 2;
    if (Math.abs(goal) > 3.7) goal -= Math.sign(goal) * Math.PI * 2;
    const most = 22 * dt;
    A.roll += Math.max(-most, Math.min(most, (Math.max(-2.4, Math.min(2.4, goal)) - A.roll) * (1 - Math.exp(-dt * 30))));
    const { roll } = A;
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
  behind: vec(), before: vec(), over: vec(), pivot: vec(), chest: vec(), neck: vec(), skull: vec(), head: vec(), leg: vec(), knee: vec(), ankle: vec(), front: vec(), hinge: vec(), dir: vec(), a: vec(), b: vec(), end: vec(),
  sh: [vec(), vec()], el: [vec(), vec()], wr: [vec(), vec()],
  q: new THREE.Quaternion(), qOn: new THREE.Quaternion(), level: new THREE.Quaternion(), onBack: new THREE.Quaternion(), qGroup: new THREE.Quaternion(), qWorld: new THREE.Quaternion(), heading: new THREE.Quaternion(),
};
const ledTo = vec(), lean = vec();
const fromScene = new THREE.Matrix4(), inv = new THREE.Matrix4(), unmoved = new THREE.Matrix4();
