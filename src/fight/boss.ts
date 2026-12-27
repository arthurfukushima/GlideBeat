// Draws the boss: a giant made of the same shadow as the enemies of the street, with horns, a torn coat
// and cracks that glow brighter the worse he is hurt.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BONES, J, JOINTS, type Lead, solve } from '../dancer/dancer.ts';
import { look } from '../dancer/materials.ts';
import { HIM } from './contact.ts';
import type { Actor } from './duel.ts';
import { figure } from './figure.ts';
import { bar, Batch, type Lit, material, TINTS, uHurt } from './shadows.ts';

const S = HIM.size;
/** Tumbles happen around the belly, not the feet. */
export const BELLY = 0.95 * S;
const v = () => new THREE.Vector3();
const list = () => Array.from({ length: JOINTS }, v);
const UP = new THREE.Vector3(0, 1, 0);

/** A horn: a curved cone. */
function horn(side: number) {
  const curve = new THREE.CatmullRomCurve3([[0.07, 0.07, 0.02], [0.17, 0.13, 0.0], [0.22, 0.24, 0.02], [0.19, 0.36, 0.07]].map(([x, y, z]) => new THREE.Vector3(side * x, y, z)));
  const rings = 9;
  const geo = new THREE.TubeGeometry(curve, rings, 1, 8, false);
  const p = geo.attributes.position;
  const c = v(), q = v();
  for (let i = 0; i <= rings; i++) {
    curve.getPointAt(i / rings, c);
    for (let k = 0; k <= 8; k++) {
      const n = i * 9 + k;
      q.fromBufferAttribute(p, n).sub(c).multiplyScalar(0.045 * (1 - (i / rings) ** 1.6) + 0.002).add(c);
      p.setXYZ(n, q.x, q.y, q.z);
    }
  }
  return geo;
}

function headGeometry() {
  const parts: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(0.128, 24, 16).scale(0.94, 1.08, 1.0).translate(0, 0.005, 0),
    // A heavy jaw.
    new THREE.SphereGeometry(0.09, 18, 12).scale(0.98, 0.7, 0.95).translate(0, -0.075, 0.045),
    horn(-1), horn(1),
  ];
  // A ragged collar of spikes down the back of the neck.
  for (const [x, y, z, rx, rz, len] of [[0, 0.06, -0.08, -1.3, 0, 0.17], [-0.06, 0.0, -0.09, -1.7, 0.35, 0.16], [0.06, 0.0, -0.09, -1.7, -0.35, 0.16]]) {
    parts.push(new THREE.ConeGeometry(0.05, len, 8).translate(0, len / 2, 0).rotateX(rx).rotateZ(rz).translate(x, y, z));
  }
  return mergeGeometries(parts.map((g) => {
    const q = g.toNonIndexed();
    q.deleteAttribute('uv');
    return q;
  }));
}

function eyesGeometry() {
  const eye = (s: number) => new THREE.SphereGeometry(0.034, 12, 8).scale(1.3, 0.4, 0.45).rotateZ(s * 0.5).translate(s * 0.052, 0.012, 0.118);
  return mergeGeometries([eye(-1), eye(1)]);
}

const STRIPS = 9;
const ROWS = 6;
/** Seconds of free fall in one step of the cloth. */
const TICK = 1 / 120;

/** The torn tails of his coat: hanging points joined into strips that come apart further down. */
class Coat {
  readonly mesh: THREE.Mesh;
  readonly twin: THREE.Mesh;
  private readonly now: THREE.Vector3[][];
  private readonly old: THREE.Vector3[][];
  private readonly at: THREE.BufferAttribute;
  private fresh = true;
  private left = 0;
  /** No floor to drag over. */
  air = false;
  constructor() {
    this.now = Array.from({ length: STRIPS + 1 }, () => Array.from({ length: ROWS }, v));
    this.old = this.now.map((s) => s.map(v));
    const count = STRIPS * ROWS * 2;
    const geo = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.at);
    // Across a strip from -1 to 1, and down it from 0 to 1.
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let s = 0; s < STRIPS; s++) {
      for (let r = 0; r < ROWS; r++) {
        const n = (s * ROWS + r) * 2;
        uv.set([-1, r / (ROWS - 1), 1, r / (ROWS - 1)], n * 2);
        if (r) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uKey: look.uKey, uTint: { value: TINTS[1] }, uGlow: { value: 0 }, uSolid: { value: 1 } },
      vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 uKey, uTint; uniform float uGlow, uSolid;
        varying vec3 vP; varying vec2 vU;
        void main() {
          if (fract(sin(dot(floor(vP.xy * 40.0), vec2(12.9, 78.2))) * 43758.5) > uSolid) discard;
          vec3 N = normalize(cross(dFdx(vP), dFdy(vP)));
          float d = abs(dot(N, normalize(vec3(-0.35, 0.6, 0.75))));
          vec3 col = mix(vec3(0.004, 0.002, 0.014), vec3(0.026, 0.014, 0.06) * uKey, smoothstep(0.3, 0.75, d));
          // The torn edges catch his glow.
          float hem = max(smoothstep(0.72, 1.0, abs(vU.x)) * smoothstep(0.1, 0.6, vU.y), smoothstep(0.93, 1.0, vU.y));
          col += uTint * hem * (0.22 + 0.5 * uGlow);
          if (vP.y < 0.0) { float f = smoothstep(-0.95, 0.0, vP.y); col *= f * f * 0.85; }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.twin = new THREE.Mesh(geo, mat);
    this.twin.matrixAutoUpdate = false;
    this.twin.matrix.makeScale(1, -1, 1);
    for (const m of [this.mesh, this.twin]) m.frustumCulled = false;
  }

  /** The scene moved under him, or he was put somewhere else. */
  shift(by: THREE.Vector3) {
    for (const set of [this.now, this.old]) for (const s of set) for (const p of s) p.add(by);
  }
  /** Air that rushes past pulls at the cloth: metres of this frame. */
  blow(by: number) {
    for (const s of this.old) for (let r = 1; r < ROWS; r++) s[r].y -= by * (r / ROWS);
  }

  reset() {
    this.fresh = true;
  }

  update(j: readonly THREE.Vector3[], dt: number, glow: number, solid: number) {
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uGlow.value = glow;
    u.uSolid.value = solid;
    // Hangs from the hips: open at the front, long at the back.
    Y.subVectors(j[J.waist], j[J.hip]).normalize();
    X.subVectors(j[J.leg + 1], j[J.leg]).addScaledVector(Y, -X.dot(Y)).normalize();
    Z.crossVectors(X, Y);
    P.lerpVectors(j[J.hip], j[J.waist], 0.55);
    const { now, old } = this;
    this.left = Math.min(this.left + Math.min(dt, 0.05), 0.05);
    const steps = this.fresh ? 60 : Math.floor(this.left / TICK);
    if (!this.fresh) this.left -= steps * TICK;
    now.forEach((strand, s) => {
      // From his left hip round the back to his right hip.
      const a = -0.5 + (s / STRIPS) * (Math.PI + 1);
      const long = 0.105 + 0.035 * Math.sin((s / STRIPS) * Math.PI) + 0.014 * Math.sin(s * 5.1);
      D.set(0, 0, 0).addScaledVector(X, -Math.cos(a) * 1.12).addScaledVector(Z, -Math.sin(a) * 0.95);
      strand[0].copy(P).addScaledVector(D, 0.2 * S);
      if (this.fresh) for (let r = 0; r < ROWS; r++) old[s][r].copy(strand[r].copy(strand[0]).addScaledVector(D, 0.03 * r).addScaledVector(UP, -long * S * r));
      for (let k = 0; k < steps; k++) {
        for (let r = 1; r < ROWS; r++) {
          const p = strand[r], q = old[s][r];
          Q.subVectors(p, q).multiplyScalar(0.968);
          q.copy(p);
          p.add(Q);
          p.y -= 14 * TICK * TICK;
        }
        // The first piece stands out from the hips a little.
        strand[1].lerp(Q.copy(strand[0]).addScaledVector(D, 0.05 * S).addScaledVector(UP, -long * S), 0.06);
        for (let r = 1; r < ROWS; r++) {
          Q.subVectors(strand[r], strand[r - 1]);
          strand[r].copy(strand[r - 1]).add(Q.setLength(long * S));
          this.keepOut(strand[r], j);
          if (strand[r].y < 0.02 && !this.air) strand[r].y = 0.02;
        }
      }
    });
    this.fresh = false;
    let n = 0;
    for (let s = 0; s < STRIPS; s++) {
      for (let r = 0; r < ROWS; r++) {
        // Whole at the hips, torn into tails below, each ending in a point.
        const u = r / (ROWS - 1);
        const gap = u < 0.3 ? -0.02 : 0.03 + 0.42 * Math.max(0, (u - 0.45) / 0.55) ** 1.5;
        this.at.setXYZ(n++, ...Q.lerpVectors(now[s][r], now[s + 1][r], gap).toArray());
        this.at.setXYZ(n++, ...Q.lerpVectors(now[s][r], now[s + 1][r], 1 - gap).toArray());
      }
    }
    this.at.needsUpdate = true;
  }

  /** Cloth lies on his legs, not in them. */
  private keepOut(p: THREE.Vector3, j: readonly THREE.Vector3[]) {
    for (const i of [0, 1]) {
      for (const [a, b, r] of [[J.leg + i, J.knee + i, 0.115 * S], [J.knee + i, J.ankle + i, 0.09 * S]] as const) {
        L.subVectors(j[b], j[a]);
        const u = Math.min(1, Math.max(0, Q.subVectors(p, j[a]).dot(L) / L.lengthSq()));
        Q.copy(j[a]).addScaledVector(L, u);
        L.subVectors(p, Q);
        const d = L.length();
        if (d < r) p.copy(Q).addScaledVector(L, r / (d || 1e-4));
      }
    }
  }
}

const X = v(), Y = v(), Z = v(), P = v(), Q = v(), D = v(), L = v(), hint = v();
const part = new THREE.Matrix4();

export class Giant {
  readonly group = new THREE.Group();
  /** Every joint in the scene. */
  readonly joints = list();
  lead: Lead | null = null;
  private readonly limbs: Batch;
  private readonly torso: Batch;
  private readonly balls: Batch;
  private readonly head: Batch;
  private readonly eyes: Batch;
  private readonly batches: Batch[];
  private readonly coat = new Coat();
  private readonly shadow: THREE.Mesh;
  /** The pose as it is now and as it was when it last changed, standing at the origin and life size. */
  private readonly now = list();
  private readonly from = list();
  private acts = -1;
  private readonly lit: Lit = { solid: 1, flash: 0, heat: 0, tint: 1 };

  constructor() {
    const dark = material('CRACKS');
    this.limbs = new Batch(bar([[-0.07, 0], [-0.05, 0.62], [0.03, 0.96], [0.25, 1.1], [0.6, 0.92], [0.96, 0.76], [1.04, 0.45], [1.06, 0]], 14), dark, 8, 1);
    this.torso = new Batch(bar([[-0.3, 0], [-0.27, 0.62], [-0.12, 0.84], [0.06, 0.74], [0.2, 0.74], [0.5, 1.02], [0.76, 1.2], [0.92, 1.0], [1, 0.5], [1.12, 0.36], [1.16, 0]], 24), dark, 1, 1);
    this.balls = new Batch(new THREE.SphereGeometry(1, 16, 12), dark, 6, 1);
    this.head = new Batch(headGeometry(), dark, 1, 1);
    this.eyes = new Batch(eyesGeometry(), material('GLOW'), 1, 1);
    this.batches = [this.limbs, this.torso, this.balls, this.head, this.eyes];
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTint: { value: TINTS[1] }, uGlow: { value: 0 }, uA: { value: 1 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform vec3 uTint; uniform float uGlow, uA; void main(){ float d = length(u); float s = smoothstep(0.66, 0.1, d); gl_FragColor = vec4(mix(uTint * (0.08 + 0.3 * uGlow), vec3(0.01, 0.0, 0.05), s), uA * max(0.74 * s, 0.4 * smoothstep(1.0, 0.45, d))); }',
    }));
    this.shadow.renderOrder = 2;
    this.shadow.frustumCulled = false;
    this.group.add(this.shadow, this.coat.mesh, this.coat.twin, ...this.batches.map((b) => b.mesh));
    this.group.visible = false;
  }

  /** Before a new battle: nothing of the last one may show. */
  reset() {
    this.acts = -1;
    this.coat.reset();
  }

  /** The scene moved under him by this much, and the air by `wind` metres upwards. */
  shift(by: THREE.Vector3, wind = 0) {
    this.coat.shift(by);
    if (wind) this.coat.blow(-wind);
  }

  /** Off the ground there is neither a shadow nor a reflection. */
  set air(on: boolean) {
    for (const b of this.batches) b.mirrored = !on;
    this.coat.twin.visible = this.shadow.visible = !on;
    this.coat.air = on;
  }

  /** Puts the body where the fight wants it. `now` is the clock of the fight. */
  update(a: Actor, x: number, y: number, z: number, now: number, dt: number) {
    const goal = figure(a.pose);
    if (this.acts < 0) this.now.forEach((p, i) => p.copy(goal[i]));
    if (a.acts !== this.acts) {
      this.acts = a.acts;
      this.now.forEach((p, i) => this.from[i].copy(p));
    }
    const u = a.swing ?? Math.min(1, Math.max(0, (now - a.start) / a.blend));
    this.blend(goal, a.swing === null ? 1 - (1 - u) ** 3 : u, u);

    // Into the scene, larger than life.
    const { joints } = this;
    const c = Math.cos(a.tilt), s = Math.sin(a.tilt);
    this.now.forEach((p, i) => {
      const q = joints[i].copy(p).multiplyScalar(S);
      if (a.tilt) {
        const y = q.y - BELLY;
        q.y = BELLY + y * c + q.z * s;
        q.z = q.z * c - y * s;
      }
      q.applyAxisAngle(UP, a.yaw);
      q.x += x;
      q.y += y;
      q.z += z;
    });
    if (this.lead) this.follow(this.lead, a.yaw);

    this.lit.solid = a.solid;
    this.lit.flash = Math.min(1, a.flash);
    this.lit.heat = a.heat;
    this.coat.update(joints, dt, Math.max(a.heat, a.flash), a.solid);
    this.draw(x, z, a);
  }

  /** Joints blend in straight lines, so the limbs are solved again to keep their length. */
  private blend(goal: readonly THREE.Vector3[], e: number, u: number) {
    const { now, from } = this;
    now.forEach((p, i) => p.lerpVectors(from[i], goal[i], e));
    if (e >= 1) return;
    for (const i of [0, 1]) {
      // Fists swing round the front of the body rather than through it.
      const wrist = now[J.wrist + i];
      wrist.z += Math.sin(Math.PI * u) * from[J.wrist + i].distanceTo(goal[J.wrist + i]) * 0.22;
      bend(now, J.shoulder + i, J.elbow + i, J.wrist + i, 1);
      bend(now, J.leg + i, J.knee + i, J.ankle + i, 1);
    }
  }

  private follow(lead: Lead, yaw: number) {
    const { joints } = this;
    for (const i of [0, 1]) {
      if (lead.limb(J.wrist + i, joints, Q)) {
        joints[J.wrist + i].copy(Q);
        bend(joints, J.shoulder + i, J.elbow + i, J.wrist + i, S);
      }
      if (lead.limb(J.ankle + i, joints, Q)) {
        const toe = joints[J.toe + i].sub(joints[J.ankle + i]);
        joints[J.ankle + i].copy(Q);
        bend(joints, J.leg + i, J.knee + i, J.ankle + i, S);
        toe.add(joints[J.ankle + i]);
      }
    }
    if (lead.body(joints, Q)) for (const p of joints) p.add(Q);
    void yaw;
  }

  private draw(x: number, z: number, a: Actor) {
    const { joints: j, lit } = this;
    uHurt.value = a.hurt;
    for (const b of this.batches) b.begin();
    for (const i of [0, 1]) {
      this.limb(j[J.shoulder + i], j[J.elbow + i], 0.078);
      this.limb(j[J.elbow + i], j[J.wrist + i], 0.064);
      this.limb(j[J.leg + i], j[J.knee + i], 0.108);
      this.limb(j[J.knee + i], j[J.ankle + i], 0.08);
      this.axes();
      P.copy(j[J.shoulder + i]);
      this.put(this.balls, 0.115, 0.1, 0.11);
      P.subVectors(j[J.wrist + i], j[J.elbow + i]).setLength(0.05 * S).add(j[J.wrist + i]);
      this.put(this.balls, 0.066, 0.066, 0.066);
      const ankle = j[J.ankle + i], toe = j[J.toe + i];
      Z.subVectors(toe, ankle).normalize();
      X.crossVectors(UP, Z);
      if (X.lengthSq() < 1e-4) X.set(1, 0, 0);
      X.normalize();
      Y.crossVectors(Z, X);
      P.lerpVectors(ankle, toe, 0.42);
      this.put(this.balls, 0.068, 0.056, 0.14);
    }
    // Torso: very wide across the shoulders.
    Y.subVectors(j[J.neck], j[J.hip]);
    const len = Y.length();
    Y.divideScalar(len);
    X.subVectors(j[J.shoulder + 1], j[J.shoulder]);
    X.addScaledVector(Y, -X.dot(Y)).normalize();
    Z.crossVectors(X, Y);
    P.copy(j[J.hip]);
    this.put(this.torso, 0.186, len / S, 0.132);
    // Head.
    Z.subVectors(j[J.face], j[J.head]).normalize();
    Y.subVectors(j[J.crown], j[J.head]).normalize();
    X.crossVectors(Y, Z).normalize();
    Y.crossVectors(Z, X);
    P.copy(j[J.head]);
    this.put(this.head, 1, 1, 1);
    this.put(this.eyes, 1, 1, 1);
    for (const b of this.batches) b.end();

    const size = 1.5 * (1 - 0.5 * Math.min(1, Math.max(0, a.y)));
    this.shadow.position.set((j[J.hip].x + x) / 2, 0.006, (j[J.hip].z + z) / 2);
    this.shadow.scale.set(size * (1 + 0.4 * Math.abs(Math.sin(a.tilt))), 1, size * 0.72);
    const { uniforms } = this.shadow.material as THREE.ShaderMaterial;
    uniforms.uGlow.value = lit.heat;
    uniforms.uA.value = a.solid;
  }

  private axes() {
    X.set(1, 0, 0);
    Y.set(0, 1, 0);
    Z.set(0, 0, 1);
  }

  /** Places a part at P with axes X, Y and Z. */
  private put(b: Batch, sx: number, sy: number, sz: number) {
    part.makeBasis(X, Y, Z).scale(hint.set(sx * S, sy * S, sz * S)).setPosition(P);
    b.add(part, this.lit);
  }

  private limb(a: THREE.Vector3, b: THREE.Vector3, r: number) {
    Y.subVectors(b, a);
    const len = Y.length() || 1e-3;
    Y.divideScalar(len);
    X.set(1, 0, 0).addScaledVector(Y, -Y.x);
    if (X.lengthSq() < 0.05) X.set(0, 0, 1).addScaledVector(Y, -Y.z);
    X.normalize();
    Z.crossVectors(X, Y);
    P.copy(a);
    this.put(this.limbs, r, len / S, r);
  }
}

const pole = v(), root = v(), goalAt = v();
/** Puts a middle joint back where the bones allow it, on the side it is on. */
function bend(j: THREE.Vector3[], a: number, m: number, b: number, size: number) {
  const arm = a < J.leg;
  root.copy(j[a]);
  goalAt.copy(j[b]);
  pole.lerpVectors(root, goalAt, 0.5).sub(j[m]).negate();
  solve(root, goalAt, (arm ? BONES.upper : BONES.thigh) * size, (arm ? BONES.fore : BONES.shin) * size, pole, j[m], j[b]);
}
