import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Judge } from '../game/scoring.ts';
import { Face, type Mood } from './face.ts';
import { bridgeGeometry, brimGeometry, capGeometry, earGeometry, faceGeometry, glassesGeometry, hairGeometry, skullGeometry } from './head.ts';
import { Loft, tube } from './loft.ts';
import { look, outline, toon, type ToonOptions } from './materials.ts';
import { MOVES, type Move } from './moves.ts';
import { type HandPose, type HandShape, type Pose, POSES, type V3 } from './poses.ts';
import { type Cloth, type DancerStyle, DEFAULT_STYLE, type Profile, type Tail, worn } from './wardrobe.ts';

const DEG = Math.PI / 180;
/** Body proportions in metres, shared with the enemies. */
export const BONES = { hipY: 0.85, ankle: 0.085, thigh: 0.378, shin: 0.373, upper: 0.225, fore: 0.215 };
const { hipY: HIP_Y, ankle: ANKLE, thigh: THIGH, shin: SHIN, upper: UPPER, fore: FORE } = BONES;
const ARM = UPPER + FORE;
/** The head is modelled at 1 and worn slightly smaller. */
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

const TAIL_R = [0.028, 0.06, 0.084, 0.09, 0.086, 0.074, 0.056, 0.034, 0.004];

/** Springy strand simulated in world space, used for tails of hair. */
class Strand {
  readonly pts: THREE.Vector3[] = [];
  private readonly old: THREE.Vector3[] = [];
  private readonly seg: number;
  private started = false;
  readonly tail: Tail;
  readonly loft: Loft;
  readonly radii: number[];
  constructor(n: number, tail: Tail, loft: Loft) {
    this.tail = tail;
    this.loft = loft;
    this.radii = TAIL_R.map((r) => r * tail.width * HEAD_S);
    this.seg = tail.seg * HEAD_S;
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

/** Two-bone inverse kinematics: writes the middle joint and the reachable end point. `from` and `to` must not be the outputs. */
export function solve(from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) {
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
const profile = (list: Profile) => LIMB_U.map((u) => {
  let i = 1;
  while (i < list.length - 1 && list[i][0] < u) i++;
  const [a, ra] = list[i - 1];
  const [b, rb] = list[i];
  return mix(ra, rb, smooth(clamp01((u - a) / (b - a))));
});
/** How many limb rings a garment covers when it ends at position `to`. */
const ringsTo = (to: number) => LIMB_U.findLastIndex((u) => u <= to) + 1;
const BARE_LEG_R = profile([[0, 0.046], [0.12, 0.08], [0.5, 0.071], [0.95, 0.053], [1.3, 0.057], [1.8, 0.04], [2, 0.038]]);
const BARE_ARM_R = profile([[0, 0.04], [0.12, 0.05], [0.4, 0.045], [0.95, 0.034], [1.25, 0.036], [1.8, 0.026], [2, 0.025]]);

/** Undershirt, visible in open jackets. */
const UNDER = '#1c1538';
/** Material for cloth: holographic foil, or plain colours painted per ring. */
const fabric = (c: Cloth): ToonOptions => (c.holo ? { color: '#cfe6ff', ringColors: true, iridescent: 0.85 } : { color: '#fff', ringColors: true });

/** A sleeve or leg: a tube over the first few rings of a limb. */
interface Cover { loft: Loft; radii: number[]; points: THREE.Vector3[] }
interface Part { key: string; pieces: [THREE.Mesh, THREE.Mesh | null, THREE.Mesh][] }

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

const HAND_SHAPES: HandShape[] = ['open', 'fist', 'point', 'peace'];
const pair = <T>(fn: (side: number) => T): [T, T] => [fn(-1), fn(1)];
const topRings = (body: [number, number, number, number, string][]) => body.map(([y, rx, rz, z]) => ({ y, rx, rz, z }));

function starGeometry(r: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const d = i % 2 ? r * 0.46 : r;
    if (i) s.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    else s.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
}

/** A coil of hair: a ball with a swirl of the lighter colour. */
function bunGeometry(root: string, mid: string) {
  const g = new THREE.SphereGeometry(0.064, 24, 18).scale(1, 1, 0.86);
  const p = g.attributes.position;
  const a = new THREE.Color(root);
  const b = new THREE.Color(mid);
  const c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const turn = Math.atan2(p.getY(i), p.getX(i)) + p.getZ(i) * 70;
    c.lerpColors(a, b, 0.5 + 0.5 * Math.sin(turn * 2)).toArray(col, i * 3);
  }
  g.setAttribute('ringColor', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Where each joint is in a list of them. Pairs are left, then right. */
export const J = { hip: 0, waist: 1, neck: 2, head: 3, face: 4, crown: 5, shoulder: 6, elbow: 8, wrist: 10, leg: 12, knee: 14, ankle: 16, toe: 18 } as const;
export const JOINTS = 20;
/** Whoever leads the limbs of a body: given its joints in the scene, moves the ends of arms and legs, then the body. */
export interface Lead {
  /** Where the wrist or ankle of a limb (its number in the list) has to go, into `out`. False to leave it alone. */
  limb(end: number, joints: readonly THREE.Vector3[], out: THREE.Vector3): boolean;
  /** Metres the whole body has to move for the limbs to arrive, into `out`. */
  body(joints: readonly THREE.Vector3[], out: THREE.Vector3): boolean;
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
  readonly group = new THREE.Group();
  readonly reflection = new THREE.Group();
  readonly face = new Face();
  /** World position of the chest, target for energy orbs. */
  readonly heart = vec();
  /** The chest, hands and feet in the scene, for trails of light. */
  readonly body = [this.heart, vec(), vec(), vec(), vec()] as const;
  /** Every joint in the scene. Only kept up to date while `rail` is set. */
  readonly joints = Array.from({ length: JOINTS }, () => vec());
  /** In a boss battle the fight says exactly where she is: metres, and radians. */
  rail: { x: number; y: number; z: number; yaw: number; flip: number } | null = null;
  lead: Lead | null = null;
  private readonly pairs = new Set<[THREE.Mesh, THREE.Mesh]>();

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
  /** Height off the floor, and what is left of it when a new move cuts a jump short. */
  private airY = 0;
  private airRest = 0;
  private landing: string | null = null;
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
  /** Where the character stands, in metres from the middle of the stage. */
  private readonly place = { x: 0, z: 0 };
  private grooveBeat = -1;
  private mood: Mood = 'smile';
  private moodUntil = -9;
  private flash = 0;
  /** Mood shown between moves. */
  baseMood: Mood = 'smile';
  /** When set, the dancer stays in this pose instead of grooving (results, fail). */
  holdPose: string | null = null;
  /** What the character does between moves: dance on the spot, or keep the fists up. */
  stance: 'groove' | 'guard' = 'groove';
  /** Metres per second at which the ground slides by: she keeps up with it between moves. */
  walking = 0;

  private readonly torso = {} as { loft: Loft };
  private readonly neck = new Loft(4, 12);
  private readonly jacket = {} as { loft: Loft; body: ReturnType<typeof topRings> };
  private readonly belt = new Loft(4, 20);
  private readonly wrists: [Loft, Loft] = [new Loft(3, 10), new Loft(3, 10)];
  private arms: [Cover[], Cover[]] = [[], []];
  private legs: [Cover[], Cover[]] = [[], []];
  private strands: Strand[] = [];
  private readonly head = new THREE.Group();
  /** Follows the chest: hood, prints. */
  private readonly chest = new THREE.Group();
  private readonly hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private readonly handShape: [HandShape, HandShape] = ['open', 'open'];
  private readonly shoes: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private readonly shadows: THREE.Mesh[] = [];
  private readonly parts = new Map<string, Part>();
  private pieces: Part['pieces'] = [];
  /** Turns the whole dancer, in radians: by hand on the style screen, towards enemies in a fight. */
  turn = 0;
  private turned = 0;

  constructor() {
    this.group.rotation.order = 'YXZ';
    this.head.scale.setScalar(HEAD_S);
    for (const hand of this.hands) {
      for (const s of HAND_SHAPES) {
        const holder = new THREE.Group();
        holder.name = s;
        hand.add(holder);
      }
    }
    this.group.add(this.head, this.chest, ...this.hands, ...this.shoes);
    this.add(this.group, this.belt.geo, { color: '#7ff0ff', iridescent: 0.8 });
    const faceMesh = new THREE.Mesh(faceGeometry(), new THREE.MeshBasicMaterial({ map: this.face.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    faceMesh.renderOrder = 3;
    this.head.add(faceMesh);
    this.wear(DEFAULT_STYLE);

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

  // ---------------------------------------------------------------- wardrobe

  /** Adds a mesh with its contour line and its reflection in the floor. */
  private add(parent: THREE.Object3D, geo: THREE.BufferGeometry, o: ToonOptions, ink = true) {
    const mesh = new THREE.Mesh(geo, toon(o));
    mesh.frustumCulled = false;
    parent.add(mesh);
    let line: THREE.Mesh | null = null;
    if (ink) {
      line = new THREE.Mesh(geo, outline);
      line.frustumCulled = false;
      parent.add(line);
    }
    const twin = new THREE.Mesh(geo, toon(o, true));
    twin.frustumCulled = false;
    twin.matrixAutoUpdate = false;
    twin.matrixWorldAutoUpdate = false;
    this.reflection.add(twin);
    this.pairs.add([mesh, twin]);
    this.pieces.push([mesh, line, twin]);
  }

  /** Builds one part of the look, or keeps it if nothing it depends on has changed. */
  private part(name: string, depends: string[], build: () => void) {
    const key = depends.join();
    const old = this.parts.get(name);
    if (old?.key === key) return;
    this.pieces = [];
    build();
    this.parts.set(name, { key, pieces: this.pieces });
    // The new meshes come first, so shared shader programs stay compiled.
    for (const [mesh, line, twin] of old?.pieces ?? []) {
      for (const m of [mesh, line, twin]) m?.removeFromParent();
      for (const pair of this.pairs) if (pair[0] === mesh) this.pairs.delete(pair);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      (twin.material as THREE.Material).dispose();
    }
  }

  /** Dresses the dancer. Only what changed is rebuilt. */
  wear(style: DancerStyle) {
    const g = this.group;
    const skinItem = worn(style, 'skin');
    const skin: ToonOptions = { color: skinItem.color, shade: skinItem.shade, soft: 0.85 };
    const hairColor = worn(style, 'hairColor');
    this.face.setColors(skinItem, worn(style, 'eyes'), hairColor.brow);

    this.part('skin', [style.skin], () => {
      this.add(this.head, skullGeometry(), skin);
      this.add(g, this.neck.geo, skin, false);
      for (const i of [0, 1] as const) {
        this.add(g, this.wrists[i].geo, skin, false);
        for (const holder of this.hands[i].children) this.add(holder, handGeometry(holder.name as HandShape, i ? 1 : -1), skin);
      }
    });

    this.part('torso', [style.skin, style.bottomColor], () => {
      const hips = worn(style, 'bottomColor').main;
      this.torso.loft = new Loft(10, 20, { colors: [hips, hips, hips, hips, UNDER, UNDER, UNDER, UNDER, UNDER, skinItem.color] });
      this.add(g, this.torso.loft.geo, { color: '#fff', ringColors: true });
    });

    this.part('top', [style.top, style.topColor, style.skin], () => {
      const top = worn(style, 'top');
      const c = worn(style, 'topColor');
      const o = fabric(c);
      this.jacket.body = topRings(top.body);
      this.jacket.loft = new Loft(top.body.length, 26, { arc: top.open ? [Math.PI / 2 + top.open, Math.PI * 2.5 - top.open] : undefined, colors: top.body.map((r) => c[r[4]]) });
      this.add(g, this.jacket.loft.geo, { ...o, double: true });
      const { sleeve } = top;
      const n = sleeve ? ringsTo(sleeve.to) : 0;
      this.arms = pair(() => {
        const covers: Cover[] = [];
        if (n < LIMB) covers.push(this.cover(new Loft(LIMB, 14), BARE_ARM_R, LIMB, skin));
        if (sleeve) {
          const cuffAt = n === LIMB ? n - 3 : n - 1;
          const colors = Array.from({ length: n }, (_, i) => c[i >= cuffAt ? sleeve.cuff ?? sleeve.color : sleeve.color]);
          covers.push(this.cover(new Loft(n, 18, { colors }), profile(sleeve.shape), n, { ...o, double: n < LIMB }));
        }
        return covers;
      });
      if (top.detail === 'hood') {
        this.add(this.chest, new THREE.TorusGeometry(0.083, 0.03, 10, 28).scale(1, 0.92, 0.95).rotateX(Math.PI / 2 + 0.42).translate(0, 0.306, -0.022), { ...o, color: c.holo ? o.color : c.main, ringColors: false });
        for (const s of [-1, 1]) this.add(this.chest, capsule(0.0045, 0.075, s * 0.032, 0.18, 0.137, 0, -0.1), { color: c.trim }, false);
      }
      if (top.detail === 'star') this.add(this.chest, starGeometry(0.044).rotateX(-0.03).translate(0, 0.165, 0.1115), { color: c.trim, glow: 0.35 }, false);
    });

    this.part('bottom', [style.bottom, style.bottomColor, style.skin], () => {
      const bottom = worn(style, 'bottom');
      const c = worn(style, 'bottomColor');
      const n = ringsTo(bottom.to);
      this.legs = pair((side) => {
        const covers: Cover[] = [];
        if (n < LIMB) covers.push(this.cover(new Loft(LIMB, 16), BARE_LEG_R, LIMB, skin));
        const stripe = bottom.stripe ? { at: side > 0 ? 0.085 : 0.415, color: c.trim } : undefined;
        covers.push(this.cover(new Loft(n, 24, { colors: [c.main], stripe }), profile(bottom.shape), n, { ...fabric(c), double: true }));
        return covers;
      });
    });

    this.part('shoes', [style.shoes], () => {
      const c = worn(style, 'shoes');
      for (const shoe of this.shoes) {
        const { sole, upper, strap } = shoeGeometries();
        this.add(shoe, sole, { color: c.sole, glow: 0.75 });
        this.add(shoe, upper, { color: c.upper, shade: '#c9b4ff', gloss: 0.3 });
        this.add(shoe, strap, { color: c.strap }, false);
      }
    });

    const cap = style.headwear === 'cap';
    this.part('hair', [style.hair, style.hairColor, String(cap)], () => {
      const hair = worn(style, 'hair');
      const { root, mid, tip } = hairColor;
      const o: ToonOptions = { color: '#fff', shade: '#8f7bff', gloss: 0.32 };
      this.add(this.head, hairGeometry(hair, hairColor, cap), { ...o, ringColors: true, double: true });
      const tie: ToonOptions = { color: '#ff6fc4', glow: 0.5 };
      const [r, m, t] = [root, mid, tip].map((x) => new THREE.Color(x));
      const fade = Array.from({ length: 9 }, (_, i) => (i < 5 ? r.clone().lerp(m, i / 5) : m.clone().lerp(t, (i - 5) / 3)));
      this.strands = ((cap && hair.capTails) || hair.tails || []).map((tail) => {
        const strand = new Strand(9, tail, new Loft(9, 18, { colors: fade }));
        this.add(g, strand.loft.geo, { ...o, ringColors: true });
        this.add(this.head, new THREE.TorusGeometry(0.036, 0.014, 10, 20).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec([0, 0, 1]), vec(tail.dir).normalize())).translate(...tail.at), tie);
        return strand;
      });
      for (const at of (cap && hair.capBuns) || hair.buns || []) {
        const out = vec(at).normalize();
        const facing = new THREE.Quaternion().setFromUnitVectors(vec([0, 0, 1]), out);
        this.add(this.head, bunGeometry(root, mid).applyQuaternion(facing).translate(...at), { ...o, ringColors: true });
        this.add(this.head, new THREE.TorusGeometry(0.04, 0.012, 10, 20).applyQuaternion(facing).translate(...at).translate(out.x * -0.026, out.y * -0.026, out.z * -0.026), tie);
      }
    });

    this.part('headwear', [style.headwear, style.headwearColor], () => {
      if (style.headwear === 'none') return;
      const c = worn(style, 'headwearColor');
      if (cap) {
        this.add(this.head, capGeometry(), { color: c.main, double: true });
        this.add(this.head, brimGeometry(), { color: c.cup });
        this.add(this.head, new THREE.SphereGeometry(0.012, 10, 8).scale(1, 0.6, 1).translate(0, 0.186, -0.04), { color: c.cup }, false);
        this.add(this.head, starGeometry(0.028).rotateX(-0.6).translate(0, 0.137, 0.127), { color: c.glow, glow: 0.6 }, false);
        return;
      }
      this.add(this.head, new THREE.TorusGeometry(0.186, 0.0125, 10, 40, Math.PI).scale(1, 1.03, 1).translate(0, 0, -0.012), { color: c.main, gloss: 0.4 });
      for (const s of [-1, 1]) {
        this.add(this.head, new THREE.CylinderGeometry(0.052, 0.058, 0.042, 24).rotateZ(Math.PI / 2).translate(s * 0.178, -0.005, -0.01), { color: c.cup, gloss: 0.3 });
        this.add(this.head, new THREE.TorusGeometry(0.036, 0.008, 8, 28).rotateY(Math.PI / 2).translate(s * 0.2, -0.005, -0.01), { color: c.glow, glow: 0.95 }, false);
        if (style.headwear !== 'cat-ears') continue;
        this.add(this.head, earGeometry(s), { color: c.main, gloss: 0.3 });
        this.add(this.head, earGeometry(s, 0.66), { color: c.glow, glow: 0.95 }, false);
      }
    });

    this.part('glasses', [style.glasses], () => {
      if (style.glasses === 'none') return;
      const round = style.glasses === 'round';
      const frame: ToonOptions = round ? { color: '#ffd27a', gloss: 0.6 } : { color: '#1b1530', gloss: 0.5 };
      for (const side of [-1, 1]) {
        const { lens, rim, arm } = glassesGeometry(side, round);
        if (!round) this.add(this.head, lens, { color: '#2a2148', gloss: 0.8 }, false);
        this.add(this.head, rim, frame, false);
        this.add(this.head, arm, frame, false);
      }
      this.add(this.head, bridgeGeometry(), frame, false);
    });
  }

  private cover(loft: Loft, radii: number[], rings: number, o: ToonOptions): Cover {
    this.add(this.group, loft.geo, o);
    return { loft, radii, points: pts.slice(0, rings) };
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
    if (move.blow) {
      // A blow has to land the moment the player taps.
      if (!move.loop) this.moveEnd = o.t + Math.min(0.46, Math.max(0.3, o.spb * 0.85));
      this.setPose(move.poses[0], o.t, 0.075, 0.8);
    } else this.setPose(move.poses[0], o.t, perfect ? 0.13 : good ? 0.24 : 0.17, perfect ? 1.9 : good ? 0 : 0.9, good ? 0.8 : 1);
    const beats = (move.beats ?? 1) * o.spb;
    const len = o.seconds ?? Math.min(0.62, Math.max(0.36, beats));
    const flipped = this.flipAngle(o.t);
    this.airRest = this.airY;
    this.landing = move.land ?? null;
    if (move.flip) {
      this.flipFrom = 0;
      this.flipTo = move.flip * Math.PI * 2;
      this.flipDur = len;
      this.flipT = o.t;
    } else if (flipped) {
      // Cut short: whips round the rest of the way.
      this.flipFrom = flipped;
      this.flipTo = Math.abs(flipped) > 2 ? Math.sign(flipped) * Math.PI * 2 : 0;
      this.flipDur = 0.07;
      this.flipT = o.t;
    }
    // Stays in the pose until she is back on the floor.
    if (move.land) this.moveEnd = o.t + len + 0.1;
    if (this.airY > 0) this.airT = -99;
    if (move.jump) { this.airT = o.t; this.airDur = len; this.airH = move.jump * (good ? 0.6 : 0.85 + tier * 0.08); }
    else if (o.accent && tier >= 2 && !move.loop && !move.spin && !move.blow) { this.airT = o.t; this.airDur = 0.34; this.airH = 0.1 + tier * 0.03; }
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

  private flipAngle(t: number) {
    const u = (t - this.flipT) / this.flipDur;
    return u >= 0 && u < 1 ? mix(this.flipFrom, this.flipTo, u) : 0;
  }

  /** Undoes `turn` the short way round. */
  faceFront() {
    this.turn = 0;
    this.turned = Math.atan2(Math.sin(this.turned), Math.cos(this.turned));
  }

  /** Turns towards an angle the short way round (0 = the camera, positive = screen right). */
  faceTo(yaw: number) {
    this.turned = Math.atan2(Math.sin(this.turned), Math.cos(this.turned));
    const off = yaw - this.turned;
    this.turn = this.turned + Math.atan2(Math.sin(off), Math.cos(off));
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
    if (this.stance === 'guard' && this.walking > 0.3) {
      // Steps on the beat, or twice per beat, whichever comes closest to half a metre.
      const rate = Math.min(2, Math.max(1, Math.round((this.walking * this.spb) / 0.5)));
      const step = Math.floor(beat * rate);
      if (step === this.grooveBeat) return;
      this.grooveBeat = step;
      const run = Math.cos(this.turn) < -0.6;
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
    if (h.from === 'sh') out.multiplyScalar(ARM);
    else if (h.from === 'hip') out.applyQuaternion(qh).add(hipC).sub(shoulder);
    else if (h.from === 'head') out.multiplyScalar(HEAD_S).add(head).sub(shoulder);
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
    const arc = air > 0 && air < 1 ? 4 * air * (1 - air) * this.airH : 0;
    const { rail } = this;
    const airY = rail ? rail.y : Math.max(arc, this.airRest * (1 - clamp01((t - this.moveT) / 0.16)));
    this.airY = airY;
    if (this.landing && air >= 0.74) {
      this.setPose(this.landing, t, 0.13, 0.3);
      this.landing = null;
    }
    const spin = clamp01((t - this.spinT) / this.spinDur);
    this.turned += (this.turn - this.turned) * (1 - Math.exp(-dt * (this.stance === 'guard' ? 30 : 14)));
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
    // Somersaults turn around the hips, not the feet.
    const flip = rail ? rail.flip : this.flipAngle(t);
    if (rail) {
      this.rootX = this.place.x = rail.x;
      this.rootZ = this.place.z = rail.z;
      this.turn = this.turned = group.rotation.y = rail.yaw;
    }
    const yaw = group.rotation.y;
    const back = Math.sin(flip) * HIP_Y;
    group.rotation.x = flip;
    group.position.set(this.rootX - back * Math.sin(yaw), airY + (1 - Math.cos(flip)) * HIP_Y, this.rootZ - back * Math.cos(yaw));
    if (rail) {
      group.updateMatrix();
      inv.copy(group.matrix).invert();
    }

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
    const headC = P.head.set(0, 0.155, 0.012).applyQuaternion(qHead).add(neck);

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
      if (rail) {
        this.locate(J.shoulder + i, sh);
        this.locate(J.elbow + i, P.el[i]);
        this.locate(J.wrist + i, P.wr[i]);
        if (this.lead?.limb(J.wrist + i, this.joints, ledTo)) {
          solve(sh, ledTo.applyMatrix4(inv), UPPER, FORE, cur.elbow[i], P.el[i], P.wr[i]);
          this.locate(J.elbow + i, P.el[i]);
          this.locate(J.wrist + i, P.wr[i]);
        }
      }
      this.placeArm(i, side);
    }

    // Legs: knees point the way the feet do.
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const j = P.leg.set(side * 0.082, -0.035, 0).applyQuaternion(qh).add(hip);
      const yaw = cur.foot[i].yaw * DEG;
      solve(j, tmpC.copy(ankles[i]), THIGH, SHIN, tmpD2.set(Math.sin(yaw) * 1.1, 0.25, Math.cos(yaw)), P.knee, P.ankle);
      if (rail) {
        this.locate(J.leg + i, j);
        this.locate(J.knee + i, P.knee);
        this.locate(J.ankle + i, P.ankle);
        if (this.lead?.limb(J.ankle + i, this.joints, ledTo)) {
          solve(j, ledTo.applyMatrix4(inv), THIGH, SHIN, tmpD2.set(Math.sin(yaw) * 1.1, 0.25, Math.cos(yaw)), P.knee, P.ankle);
          this.shoes[i].position.add(tmpC.subVectors(P.ankle, ankles[i]));
          ankles[i].copy(P.ankle);
          this.locate(J.knee + i, P.knee);
          this.locate(J.ankle + i, P.ankle);
        }
        this.locate(J.toe + i, tmpC.set(0, -0.045, 0.13).applyQuaternion(this.shoes[i].quaternion).add(ankles[i]));
      }
      limbPoints(j, P.knee, P.ankle, pts);
      for (const c of this.legs[i]) tube(c.loft, c.points, c.radii, tmpD2.set(1, 0, 0));
    }

    if (rail) {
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
          solve(P.sh[i], ledTo.sub(shift).applyMatrix4(inv), UPPER, FORE, cur.elbow[i], P.el[i], P.wr[i]);
          this.locate(J.elbow + i, P.el[i]);
          this.locate(J.wrist + i, P.wr[i]);
          this.joints[J.elbow + i].add(shift);
          this.joints[J.wrist + i].add(shift);
          this.placeArm(i, i ? 1 : -1);
        }
      }
    }
    this.shapeTorso(hip, qh, qc, pivot, neck, headC);
    this.head.position.copy(headC);
    this.head.quaternion.copy(qHead);
    this.chest.position.copy(pivot);
    this.chest.quaternion.copy(qc);

    // Hands: pick a shape once most of the way into the pose.
    for (const i of [0, 1] as const) {
      const want = x > 0.35 ? (i ? pose.hr : pose.hl).shape : null;
      if (want) this.handShape[i] = want;
      for (const c2 of this.hands[i].children) c2.visible = c2.name === this.handShape[i];
    }

    // Tails of hair in world space, so spins and jumps throw it around.
    group.updateMatrixWorld(true);
    const headW = P.c.copy(headC).applyMatrix4(group.matrixWorld);
    const chestW = this.heart.copy(chestC).applyMatrix4(group.matrixWorld);
    for (const i of [0, 1] as const) {
      this.body[1 + i].copy(P.wr[i]).applyMatrix4(group.matrixWorld);
      this.body[3 + i].copy(ankles[i]).applyMatrix4(group.matrixWorld);
    }
    inv.copy(group.matrixWorld).invert();
    for (const strand of this.strands) {
      const anchor = P.a.set(...strand.tail.at).multiplyScalar(HEAD_S).applyQuaternion(qHead).add(headC).applyMatrix4(group.matrixWorld);
      const dir = P.b.set(...strand.tail.dir).applyQuaternion(qHead).transformDirection(group.matrixWorld);
      strand.step(anchor, dir, dt, [[headW, 0.185], [chestW, 0.19]]);
      strand.pts.forEach((p, i) => tailPts[i].copy(p).applyMatrix4(inv));
      tube(strand.loft, tailPts, strand.radii, tmpD2.set(1, 0, 0));
    }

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
      m.position.set(this.rootX + p2.x * Math.cos(r) + p2.z * Math.sin(r), 0.004 + i * 0.001, this.rootZ + p2.z * Math.cos(r) - p2.x * Math.sin(r) + 0.02);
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

  private locate(joint: number, at: THREE.Vector3) {
    this.joints[joint].copy(at).applyMatrix4(this.group.matrix);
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
    for (const c of this.arms[i]) tube(c.loft, c.points, c.radii, tmpD2.set(0, 0, 1));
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
    const T = this.torso.loft;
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

    const J = this.jacket.loft;
    J.begin();
    axes(qc);
    for (const r of this.jacket.body) J.ring(at(qc, pivot, r.y, r.z), rx, rz, r.rx, r.rz);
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
const ledTo = vec(), lean = new THREE.Vector3();
const tmpD2 = vec(), ringP = vec(), rx = vec(), rz = vec();
const mat = new THREE.Matrix4(), inv = new THREE.Matrix4();
