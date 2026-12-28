// Draws the enemies: dark jointed bodies with a glowing edge. All of them share a handful of simple
// parts that are drawn in batches, so a full stage costs about as much as one more character.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { look } from '../dancer/materials.ts';
import { BODIES, type Foe, FOE_POSES } from './brawl.ts';
import { figure, J, JOINTS } from './figure.ts';

export const TINTS = ['#4fe6ff', '#ff5fc4', '#ffc44d'].map((c) => new THREE.Color(c));

const VERT = /* glsl */ `
  attribute vec3 fx;
  varying vec3 vN, vP, vO, vTint, vFx;
  void main() {
    mat3 m = mat3(instanceMatrix);
    vec3 s2 = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
    vec4 w = instanceMatrix * vec4(position, 1.0);
    vP = w.xyz;
    vO = position * sqrt(s2) + instanceMatrix[3].y * 0.2;
    vN = normalize(m * (normal / s2));
    vTint = instanceColor;
    vFx = fx;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uKey;
  uniform float uHurt;
  varying vec3 vN, vP, vO, vTint, vFx;
  void main() {
    // Enemies form out of, and fall apart into, scraps of shadow.
    float n = 0.5 + 0.5 * sin(vO.x * 61.0 + sin(vO.y * 47.0) * 2.0) * sin(vO.z * 53.0 + vO.y * 39.0);
    if (n * 0.98 + 0.01 > vFx.x) discard;
    #ifdef GLOW
      vec3 col = mix(vTint, vec3(1.0), 0.45) * 1.5;
    #else
      vec3 N = normalize(vN);
      vec3 V = normalize(cameraPosition - vP);
      vec3 L = normalize(vec3(-0.35, 0.75, 0.75));
      float d = dot(N, L);
      float nv = clamp(dot(N, V), 0.0, 1.0);
      vec3 col = mix(vec3(0.004, 0.002, 0.014), vec3(0.02, 0.012, 0.055) * uKey, smoothstep(-0.02, 0.08, d) * 0.6 + smoothstep(0.5, 0.58, d) * 0.4);
      col += vTint * (smoothstep(0.34, 0.8, 1.0 - nv) + 0.045) * mix(0.3, 1.15, vFx.z);
      // The closer to the camera, the dimmer the flash of a blow: up there it covers a lot of the screen.
      col = mix(col, mix(vTint, vec3(1.0), 0.25), vFx.y * vFx.y * mix(0.3, 0.75, smoothstep(2.4, 6.0, distance(cameraPosition, vP))));
      col += vTint * 0.45 * step(vFx.x, 0.99) * smoothstep(0.16, 0.0, vFx.x - n);
      #ifdef CRACKS
        // Every blow opens him up a little further: thin bright lines that spread from a few places.
        float web = abs(sin(vO.x * 13.0 + 2.1 * sin(vO.y * 9.0 + 1.0)) + sin(vO.y * 15.0 + 1.9 * sin(vO.z * 11.0 + vO.x * 5.0)));
        float spread = 0.5 + 0.25 * sin(vO.x * 7.0 + 0.6) * sin(vO.y * 5.0 + 1.3) + 0.25 * sin(vO.z * 6.0 + vO.y * 8.0);
        float open = smoothstep(0.0, 0.25, uHurt * 1.25 - spread);
        col += vec3(1.0, 0.62, 0.26) * open * (smoothstep(0.05 + 0.13 * uHurt, 0.0, web) * 1.5 + smoothstep(0.75, 0.0, web) * 0.14);
      #endif
    #endif
    // Below the floor it is a reflection.
    if (vP.y < 0.0) {
      float fade = smoothstep(-0.95, 0.0, vP.y);
      col *= fade * fade * 0.85;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

/** How badly the boss is hurt, from 0 to 1. */
export const uHurt = { value: 0 };
export const material = (kind?: 'GLOW' | 'CRACKS') => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: FRAG, defines: kind ? { [kind]: '' } : {}, uniforms: { uKey: look.uKey, uHurt },
  // Reflections are turned inside out, so both sides have to be drawn.
  side: THREE.DoubleSide,
});

/** What a body part needs to know about whoever it belongs to. */
export type Lit = Pick<Foe, 'solid' | 'flash' | 'heat' | 'tint'>;

/** One kind of body part, drawn for every enemy at once. */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private readonly fx: THREE.InstancedBufferAttribute;
  private n = 0;
  /** There is a wet floor below to shine back. */
  mirrored = true;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, perBody: number, bodies = BODIES) {
    // Twice: once for the body and once for its reflection.
    const max = perBody * bodies * 2;
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('fx', this.fx);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, TINTS[0]);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  begin() {
    this.n = 0;
  }
  add(m: THREE.Matrix4, f: Lit) {
    for (const mirrored of this.mirrored ? [false, true] : [false]) {
      this.mesh.setMatrixAt(this.n, mirrored ? flat.multiplyMatrices(MIRROR, m) : m);
      this.mesh.setColorAt(this.n, TINTS[f.tint]);
      this.fx.setXYZ(this.n, f.solid, Math.min(1, f.flash), f.heat);
      this.n++;
    }
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.fx.needsUpdate = true;
  }
}

/** A round bar from y = 0 to 1, given as [height, radius] pairs. */
export const bar = (list: [number, number][], segs = 12) => new THREE.LatheGeometry(list.map(([y, r]) => new THREE.Vector2(r, y)), segs);

function headGeometry() {
  // A hooded head with swept-back spikes, so it never looks like the player from behind.
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.128, 20, 14).scale(0.96, 1.12, 1.02).translate(0, 0.005, 0)];
  for (const [x, y, z, rx, rz, len] of [[0, 0.1, -0.03, -0.9, 0, 0.2], [-0.07, 0.08, -0.04, -1.1, 0.5, 0.17], [0.07, 0.08, -0.04, -1.1, -0.5, 0.17], [-0.05, 0.01, -0.09, -1.75, 0.3, 0.17], [0.05, 0.01, -0.09, -1.75, -0.3, 0.17], [0, 0.11, 0.05, -0.5, 0, 0.12]]) {
    parts.push(new THREE.ConeGeometry(0.055, len, 8).translate(0, len / 2, 0).rotateX(rx).rotateZ(rz).translate(x, y, z));
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

function eyesGeometry() {
  const eye = (s: number) => new THREE.SphereGeometry(0.03, 10, 6).scale(1.15, 0.42, 0.4).rotateZ(s * 0.42).translate(s * 0.05, 0.005, 0.124);
  return mergeGeometries([eye(-1), eye(1)]);
}

/** The body of one enemy, blending from pose to pose. */
class Rig {
  readonly now = Array.from({ length: JOINTS }, () => new THREE.Vector3());
  private readonly from = Array.from({ length: JOINTS }, () => new THREE.Vector3());
  private foe: Foe | null = null;
  private poses = -1;
  private k = 1;
  update(f: Foe, dt: number) {
    if (f !== this.foe) {
      figure(f.pose).forEach((p, i) => this.now[i].copy(p));
      this.foe = f;
      this.poses = f.poses;
      this.k = 1;
    } else if (f.poses !== this.poses) {
      this.now.forEach((p, i) => this.from[i].copy(p));
      this.poses = f.poses;
      this.k = 0;
    }
    if (this.k >= 1) return;
    this.k = Math.min(1, this.k + dt / f.blend);
    const e = 1 - (1 - this.k) ** 3;
    figure(f.pose).forEach((p, i) => this.now[i].lerpVectors(this.from[i], p, e));
  }
}

const glowOf = new THREE.Color();
const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);
const flat = new THREE.Matrix4(), root = new THREE.Matrix4(), part = new THREE.Matrix4(), spin = new THREE.Matrix4();
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), hint = new THREE.Vector3();
/** Tumbles happen around the belly, not the feet. */
const BELLY = 0.95;

export class Shadows {
  readonly group = new THREE.Group();
  private readonly limbs: Batch;
  private readonly torsos: Batch;
  private readonly balls: Batch;
  private readonly heads: Batch;
  private readonly eyes: Batch;
  private readonly batches: Batch[];
  private readonly blobs: THREE.InstancedMesh;
  private readonly rigs = Array.from({ length: BODIES }, () => new Rig());

  constructor() {
    const dark = material();
    this.limbs = new Batch(bar([[-0.07, 0], [-0.05, 0.62], [0.03, 0.96], [0.25, 1.06], [0.6, 0.9], [0.96, 0.72], [1.04, 0.45], [1.06, 0]]), dark, 8);
    this.torsos = new Batch(bar([[-0.3, 0], [-0.27, 0.6], [-0.12, 0.84], [0.06, 0.72], [0.2, 0.7], [0.5, 0.9], [0.78, 1.04], [0.92, 0.86], [1, 0.4], [1.12, 0.32], [1.16, 0]], 18), dark, 1);
    this.balls = new Batch(new THREE.SphereGeometry(1, 12, 9), dark, 6);
    this.heads = new Batch(headGeometry(), dark, 1);
    this.eyes = new Batch(eyesGeometry(), material('GLOW'), 1);
    this.batches = [this.limbs, this.torsos, this.balls, this.heads, this.eyes];
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 u; varying vec3 c; void main(){ u = uv * 2.0 - 1.0; c = instanceColor; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      // A dark middle under the feet, and a glow around it that shows the floor it stands on.
      fragmentShader: 'varying vec2 u; varying vec3 c; void main(){ float d = length(u); float s = smoothstep(0.62, 0.1, d); gl_FragColor = vec4(mix(c * 0.8, vec3(0.01, 0.0, 0.05), s), max(0.7 * s, 0.42 * smoothstep(1.0, 0.45, d))); }',
    }), BODIES);
    this.blobs.setColorAt(0, TINTS[0]);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 2;
    this.blobs.count = 0;
    this.group.add(this.blobs, ...this.batches.map((b) => b.mesh));
  }

  /** Enemies to draw behind the loading screen, so the first real one doesn't cost a slow frame. */
  static sample(): Foe[] {
    // Working out a pose takes a moment too.
    for (const pose of FOE_POSES) for (const side of ['', 'R']) figure(pose + side);
    return ['guard', 'runA', 'runAR', 'windup', 'windupR', 'cross', 'crossR', 'hurt', 'hurtR', 'flung', 'powerFists'].map((pose, i) => ({
      note: null!, state: 'watching', x: (i - 5) * 0.2, y: 0, z: 0, yaw: 0, tilt: 0, size: 1, tint: 0, pose, blend: 0.1, poses: 0,
      solid: 1, flash: 0, heat: 0, age: 0, vx: 0, vy: 0, vz: 0, spin: 0, roll: 0, rolling: 0, whirl: 0, impact: null, dash: null, due: 0, entrance: 'run',
    }));
  }

  draw(foes: readonly (Foe | null)[], dt: number) {
    for (const b of this.batches) b.begin();
    let blobs = 0;
    foes.forEach((f, i) => {
      if (!f || f.solid <= 0) return;
      const rig = this.rigs[i];
      rig.update(f, dt);
      this.body(f, rig.now);
      const s = f.size * f.solid * (1 - 0.6 * Math.min(1, f.y));
      this.blobs.setColorAt(blobs, glowOf.copy(TINTS[f.tint]).multiplyScalar(0.12 + 0.5 * f.heat));
      this.blobs.setMatrixAt(blobs++, part.makeScale(1.1 * s, 1, 0.85 * s).setPosition(f.x, 0.006, f.z));
    });
    for (const b of this.batches) b.end();
    this.blobs.count = blobs;
    this.blobs.instanceMatrix.needsUpdate = true;
    this.blobs.instanceColor!.needsUpdate = true;
  }

  private body(f: Foe, j: THREE.Vector3[]) {
    root.makeRotationY(f.yaw).scale(P.setScalar(f.size)).setPosition(f.x, f.y, f.z);
    if (f.tilt || f.roll) root.multiply(part.makeTranslation(0, BELLY, 0)).multiply(spin.makeRotationX(-f.tilt)).multiply(spin.makeRotationZ(f.roll)).multiply(part.makeTranslation(0, -BELLY, 0));

    for (const i of [0, 1]) {
      this.limb(f, j[J.shoulder + i], j[J.elbow + i], 0.054);
      this.limb(f, j[J.elbow + i], j[J.wrist + i], 0.044);
      this.limb(f, j[J.leg + i], j[J.knee + i], 0.082);
      this.limb(f, j[J.knee + i], j[J.ankle + i], 0.06);
      this.ball(f, j[J.shoulder + i], 0.066, 0.066, 0.066);
      // Fist, pushed a little past the wrist.
      P.subVectors(j[J.wrist + i], j[J.elbow + i]).setLength(0.035).add(j[J.wrist + i]);
      this.ball(f, P, 0.05, 0.05, 0.05);
      // Foot, from heel to toe.
      const ankle = j[J.ankle + i], toe = j[J.toe + i];
      Z.subVectors(toe, ankle).normalize();
      X.crossVectors(hint.set(0, 1, 0), Z);
      if (X.lengthSq() < 1e-4) X.set(1, 0, 0);
      X.normalize();
      Y.crossVectors(Z, X);
      P.lerpVectors(ankle, toe, 0.42);
      this.put(this.balls, f, 0.052, 0.045, 0.125);
    }

    // Torso: wide across the shoulders, flat front to back.
    Y.subVectors(j[J.neck], j[J.hip]);
    const len = Y.length();
    Y.divideScalar(len);
    X.subVectors(j[J.shoulder + 1], j[J.shoulder]).addScaledVector(Y, -X.dot(Y)).normalize();
    Z.crossVectors(X, Y);
    P.copy(j[J.hip]);
    this.put(this.torsos, f, 0.158, len, 0.112);

    // Head.
    Z.subVectors(j[J.face], j[J.head]).normalize();
    Y.subVectors(j[J.crown], j[J.head]).normalize();
    X.crossVectors(Y, Z).normalize();
    Y.crossVectors(Z, X);
    P.copy(j[J.head]);
    this.put(this.heads, f, 1, 1, 1);
    this.put(this.eyes, f, 1, 1, 1);
  }

  /** Places a part at P with axes X, Y and Z. */
  private put(b: Batch, f: Foe, sx: number, sy: number, sz: number) {
    part.makeBasis(X, Y, Z).scale(hint.set(sx, sy, sz)).setPosition(P);
    b.add(part.premultiply(root), f);
  }

  private limb(f: Foe, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    Y.subVectors(b, a);
    const len = Y.length() || 1e-3;
    Y.divideScalar(len);
    X.set(1, 0, 0).addScaledVector(Y, -Y.x);
    if (X.lengthSq() < 0.05) X.set(0, 0, 1).addScaledVector(Y, -Y.z);
    X.normalize();
    Z.crossVectors(X, Y);
    P.copy(a);
    this.put(this.limbs, f, r, len, r);
  }

  private ball(f: Foe, at: THREE.Vector3, sx: number, sy: number, sz: number) {
    X.set(1, 0, 0);
    Y.set(0, 1, 0);
    Z.set(0, 0, 1);
    P.copy(at);
    this.put(this.balls, f, sx, sy, sz);
  }
}
