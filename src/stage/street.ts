// The street she fights her way down: an endless loop of wet asphalt, shop fronts, lamps and signs.
// Nothing here moves by itself. The camera stays with her, so the street slides by underneath, and
// `travel` says how far. Everything painted on it is worked out from the distance along the road.

import * as THREE from 'three';
import { glow } from './shaders.ts';

/** Metres from the middle of the road to the kerb and to the shop fronts. */
const KERB = 1.72;
const FRONT = 2.12;
/** Length of one shop, and metres between two lamps. */
const SHOP = 3.4;
const LAMP = 6.8;
/** Half the width of a street that crosses this one. */
const SIDE = 2.3;
/** The stretch of road in view: from behind the camera's feet to the top of the screen. */
const NEAR = 5;
const LENGTH = 34;

const COMMON = /* glsl */ `
  uniform float uTravel;
  uniform vec2 uCross;
  uniform sampler2D uNoise;
  /** Smooth random spots, about one per unit. */
  float noise(vec2 p) {
    vec2 i = floor(p - 0.5), f = fract(p - 0.5);
    return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0).r;
  }
  /** Colour comes alive towards the top of the screen, far from the targets. */
  float far() { return smoothstep(-2.2, -6.5, vW.z); }
  /** 1 where another street crosses. */
  float crossing(float z) {
    float d = min(abs(z - uCross.x), abs(z - uCross.y));
    return smoothstep(${(SIDE + 0.1).toFixed(2)}, ${(SIDE - 0.1).toFixed(2)}, d);
  }
  /** The colour a shop throws on the street. Some are closed. */
  vec3 shop(float side, float n) {
    float r = hash(vec2(n, side * 7.0));
    vec3 c = r < 0.4 ? uA : r < 0.8 ? uB : uLight;
    return neon(c, r) * (hash(vec2(n + 3.0, side)) < 0.22 ? 0.12 : 1.0);
  }
`;

const ROAD = /* glsl */ `
  ${COMMON}
  void main() {
    float z = vW.z - uTravel;
    float x = vW.x;
    float ax = abs(x);
    float side = sign(x);
    float open = crossing(z);
    float walk = smoothstep(${(KERB - 0.02).toFixed(2)}, ${(KERB + 0.02).toFixed(2)}, ax) * (1.0 - open);
    float grain = noise(vec2(x, z) * 2.1) * 0.6 + noise(vec2(x, z) * 13.0) * 0.4;
    vec3 col = (uBg * 0.42 + vec3(0.012, 0.012, 0.026)) * (0.6 + 0.6 * grain);

    // Paint: edge lines, a broken line in the middle, zebra crossings and stop lines.
    float edge = smoothstep(0.035, 0.02, abs(ax - 1.52));
    float dash = smoothstep(0.045, 0.03, ax) * step(fract(z / 2.6), 0.46);
    float c = min(abs(z - uCross.x), abs(z - uCross.y));
    float zebra = step(abs(c - 1.55), 0.42) * step(fract(x / 0.52 + 0.25), 0.52) * step(ax, 1.58);
    float stopLine = step(abs(c - 2.3), 0.07) * step(ax, 1.58);
    float paint = max(max(edge, dash) * (1.0 - step(c, 2.5)), max(zebra, stopLine));
    float worn = 0.45 + 0.55 * smoothstep(0.2, 0.6, noise(vec2(x, z) * 9.0 + 40.0));
    col += (uLight * 0.1 + 0.06) * paint * worn * (1.0 - walk);

    // Manholes and patched asphalt.
    float cell = floor(z / 4.3);
    vec2 hole = vec2((hash(vec2(cell, 5.0)) - 0.5) * 2.2, (cell + 0.3 + 0.4 * hash(vec2(cell, 9.0))) * 4.3);
    float d = length(vec2(x, z) - hole);
    col *= 1.0 - 0.5 * smoothstep(0.27, 0.25, d) + 0.75 * smoothstep(0.03, 0.0, abs(d - 0.25));
    vec2 patchAt = abs(vec2(x - hole.x * -0.8, z - hole.y - 2.0)) - vec2(0.45, 0.62);
    col *= 1.0 - 0.28 * step(max(patchAt.x, patchAt.y), 0.0);

    // Pavement: slabs, and a kerb that catches the light.
    vec2 slab = abs(fract(vec2(ax / 0.42, z / 0.62)) - 0.5);
    vec3 pave = (uBg * 0.5 + vec3(0.03, 0.03, 0.05)) * (0.8 + 0.3 * hash(floor(vec2(ax / 0.42, z / 0.62)) + side)) * (1.0 - 0.5 * smoothstep(0.46, 0.5, max(slab.x, slab.y)));
    col = mix(col, pave, walk);
    col += uLight * 0.16 * smoothstep(0.035, 0.0, abs(ax - ${KERB.toFixed(2)})) * (1.0 - open);

    // Wet: the shops shine back in long smears, more so in puddles.
    float puddle = smoothstep(0.42, 0.72, noise(vec2(x * 1.3, z * 0.6) + 11.0) * 0.7 + noise(vec2(x, z) * 3.1) * 0.3);
    float n = floor(z / ${SHOP.toFixed(1)});
    float in1 = abs(fract(z / ${SHOP.toFixed(1)}) - 0.5) * 2.0;
    float soft = smoothstep(1.0, 0.15, in1 + 0.5 * (noise(vec2(x * 7.0, z * 0.5) + 23.0) - 0.5));
    float smear = 0.25 + 0.75 * noise(vec2(x * 11.0, z * 0.7)) * noise(vec2(x * 4.0 + 9.0, z * 0.4)) * 2.0;
    float away = smoothstep(${(SIDE - 0.1).toFixed(2)}, ${(SIDE + 1.3).toFixed(2)}, c);
    float pulse = mix(1.0 - 0.35 * fract(uBeat), 0.8, uCalm);
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? -1.0 : 1.0;
      float reach = clamp(1.0 - (${FRONT.toFixed(2)} - x * s) / 2.7, 0.0, 1.0);
      col += shop(s, n) * soft * reach * reach * smear * (0.14 + 0.24 * puddle + 0.1 * walk) * pulse * (0.7 + 0.6 * uEnergy) * away * (1.0 + 1.3 * far());
    }

    // Pools of light under the lamps, left and right in turn.
    float k = floor(z / ${LAMP.toFixed(1)} + 0.5);
    vec2 lamp = vec2(mod(k, 2.0) < 0.5 ? -1.25 : 1.25, k * ${LAMP.toFixed(1)});
    vec2 off = vec2(x, z) - lamp;
    float pool = exp(-dot(off, off) * 0.62);
    col += (uLight * 0.2 + 0.03) * pool * (0.55 + 0.45 * grain) * (1.0 + 0.6 * puddle);

    // Fades into the night far ahead.
    col = mix(col, uBg * 0.3, smoothstep(-9.0, -19.0, vW.z) * 0.6);
    float a = 0.84 - 0.14 * puddle * (1.0 - walk) + 0.16 * walk;
    gl_FragColor = vec4(quiet(col, 0.9 + 0.3 * far(), 0.5 + 0.5 * far()), mix(a, 1.0, smoothstep(1.8, 2.05, ax)));
  }`;

const FACADE = /* glsl */ `
  ${COMMON}
  float box(vec2 p, vec2 lo, vec2 hi) {
    vec2 s = smoothstep(lo - 0.012, lo + 0.012, p) * smoothstep(hi + 0.012, hi - 0.012, p);
    return s.x * s.y;
  }
  void main() {
    float z = vW.z - uTravel;
    if (crossing(z) > 0.5) discard;
    float side = sign(vW.x);
    float n = floor(z / ${SHOP.toFixed(1)});
    vec2 p = vec2(fract(z / ${SHOP.toFixed(1)}) * ${SHOP.toFixed(1)}, vW.y);
    float r = hash(vec2(n, side * 3.0 + 1.0));
    vec3 tint = shop(side, n);
    float isOpen = step(0.3, max(tint.r, max(tint.g, tint.b)));
    // Bricks, a shop window with goods in it, a door, and a sign over both.
    vec2 brick = vec2(z / 0.3 + 0.5 * mod(floor(vW.y / 0.12), 2.0), vW.y / 0.12);
    vec3 col = (uBg * 0.36 + vec3(0.02, 0.016, 0.03)) * (0.75 + 0.35 * hash(floor(brick)));
    float glass = box(p, vec2(0.25, 0.42), vec2(2.1, 1.62));
    float goods = step(0.42, hash(vec2(floor(p.x / 0.23), n))) * step(p.y, 0.55 + 0.7 * hash(vec2(floor(p.x / 0.23), n + 4.0)));
    float bars = smoothstep(0.03, 0.015, abs(p.x - 1.17));
    vec3 inside = mix(uLight, tint, 0.55) * (0.62 + 0.4 * smoothstep(0.4, 1.6, p.y)) * (1.0 - 0.7 * goods) * (1.0 - bars);
    float shutter = 0.5 + 0.5 * step(0.35, fract(p.y / 0.09));
    col = mix(col, mix(uBg * 0.5 * shutter, inside, isOpen), glass);
    float door = box(p, vec2(2.35, 0.0), vec2(3.05, 1.72));
    col = mix(col, mix(uBg * 0.22, tint * 0.3, isOpen * smoothstep(0.5, 1.7, p.y)), door);
    float board = box(p, vec2(0.2, 1.78), vec2(3.1, 2.24));
    float letters = step(0.36, hash(floor(vec2(p.x / 0.11, p.y / 0.11)) + n * 3.1)) * box(p, vec2(0.36, 1.88), vec2(2.94, 2.14)) * step(0.14, fract(p.x / 0.33));
    float flick = mix(step(0.08, hash(vec2(floor(uTime * 9.0), n))) * 0.3 + 0.7, 1.0, max(uCalm, step(0.2, r)));
    col = mix(col, uBg * 0.18, board);
    col += tint * letters * (0.75 + 0.35 * uEnergy) * flick;
    // Flats above, some with the light on.
    vec2 w = vec2(fract(z / 1.13), fract((vW.y - 2.5) / 1.3));
    float win = step(2.5, vW.y) * box(w, vec2(0.24, 0.22), vec2(0.76, 0.8));
    float lit = step(0.62, hash(vec2(floor(z / 1.13), floor((vW.y - 2.5) / 1.3) + side)));
    col = mix(col, mix(uBg * 0.2, mix(uLight, vec3(1.0, 0.75, 0.45), 0.5) * 0.4, lit), win);
    col *= 1.0 - 0.6 * smoothstep(0.12, 0.0, p.y);
    col = mix(col, uBg * 0.3, smoothstep(-11.0, -22.0, vW.z) * 0.6);
    gl_FragColor = vec4(quiet(col, 1.0, 1.0), 1.0);
  }`;

/** Upright neon signs that stick out over the pavement. */
const SIGN = /* glsl */ `
  ${COMMON}

  void main() {
    vec3 tint = neon(hash(vec2(vId, 2.0)) < 0.5 ? uA : uB, hash(vec2(vId, 8.0)));
    vec2 p = vUv * vec2(0.42, 1.5);
    vec2 e = min(p, vec2(0.42, 1.5) - p);
    float frame = smoothstep(0.022, 0.008, abs(min(e.x, e.y) - 0.035));
    vec2 q = (p - vec2(0.09, 0.12)) / vec2(0.06, 0.06);
    float row = floor(q.y / 5.0);
    float glyph = step(0.42, hash(floor(q) + vId * 1.7)) * step(0.0, q.x) * step(q.x, 4.0) * step(mod(q.y, 5.0), 4.0) * step(0.0, q.y) * step(row, 3.5);
    float on = mix(0.72 + 0.28 * step(fract(uBeat * 0.5 + vId * 0.5), 0.5), 0.9, uCalm);
    vec3 col = uBg * 0.16 + tint * (frame * 0.9 + glyph) * on * (0.8 + 0.4 * uEnergy);
    gl_FragColor = vec4(quiet(col, 1.0, 1.0), 1.0);
  }`;

const HALO = /* glsl */ `
  void main() {
    float d = length(vUv * 2.0 - 1.0);
    vec3 c = mix(uLight, vec3(1.0, 0.92, 0.8), 0.5);
    gl_FragColor = vec4(quiet(c * (smoothstep(0.2, 0.0, d) + pow(max(0.0, 1.0 - d), 3.0) * 0.5), 0.6, 0.8), 1.0);
  }`;

/** Reading random numbers from a picture is much cheaper than working them out for every pixel. */
function noiseTexture() {
  const data = new Uint8Array(64 * 64);
  let seed = 7;
  for (let i = 0; i < data.length; i++) data[i] = (seed = (seed * 16807) % 2147483647) % 256;
  const t = new THREE.DataTexture(data, 64, 64, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Street {
  readonly group = new THREE.Group();
  private readonly u = { uTravel: { value: 0 }, uCross: { value: new THREE.Vector2(1e4, 1e4) }, uNoise: { value: noiseTexture() } };
  private readonly posts: THREE.InstancedMesh;
  private readonly halos: THREE.InstancedMesh;
  private readonly signs: THREE.InstancedMesh;
  private readonly signId: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  /** Metres along the road where other streets cross. */
  crossings: readonly number[] = [];

  constructor() {
    const middle = NEAR - LENGTH / 2;
    const add = <T extends THREE.Object3D>(o: T, order = 0) => {
      o.renderOrder = order;
      o.frustumCulled = false;
      this.group.add(o);
      return o;
    };
    const road = add(new THREE.Mesh(new THREE.PlaneGeometry(16, LENGTH).rotateX(-Math.PI / 2), glow(ROAD, { transparent: true, uniforms: this.u })), 1);
    road.position.z = middle;
    for (const s of [-1, 1]) {
      const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(LENGTH, 7), glow(FACADE, { uniforms: this.u })));
      wall.rotation.y = (-s * Math.PI) / 2;
      wall.position.set(s * FRONT, 3.5, middle);
    }
    const lamps = Math.ceil(LENGTH / LAMP) + 1;
    const pole = new THREE.CylinderGeometry(0.03, 0.045, 3.3, 8).translate(0, 1.65, 0);
    this.posts = add(new THREE.InstancedMesh(pole, new THREE.MeshBasicMaterial({ color: '#0a0918' }), lamps));
    this.halos = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.1), glow(HALO, { additive: true, uniforms: this.u }), lamps), 5);
    const signs = Math.ceil(LENGTH / SHOP) * 2;
    const plate = new THREE.PlaneGeometry(0.42, 1.5);
    this.signId = new THREE.InstancedBufferAttribute(new Float32Array(signs), 1);
    plate.setAttribute('aId', this.signId);
    this.signs = add(new THREE.InstancedMesh(plate, glow(SIGN, { uniforms: this.u }), signs));
    this.update(0);
  }

  /** How far down the street the camera is, in metres. */
  update(travel: number) {
    this.u.uTravel.value = travel;
    const near = this.crossings.filter((c) => travel - c < NEAR + SIDE && c - travel < LENGTH);
    this.u.uCross.value.set(-(near[0] ?? 1e4), -(near[1] ?? near[0] ?? 1e4));
    const open = (z: number) => near.some((c) => Math.abs(z + c) < SIDE + 0.4);
    const { m } = this;
    const last = Math.floor((NEAR - travel) / LAMP);
    for (let i = 0; i < this.posts.count; i++) {
      const k = last - i;
      const z = k * LAMP;
      const s = mod(k, 2) < 0.5 ? -1 : 1;
      const size = open(z) ? 0 : 1;
      this.posts.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (KERB + 0.1), 0, z + travel));
      this.halos.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (KERB + 0.02), 3.3, z + travel + 0.05));
    }
    const first = Math.floor((NEAR - travel) / SHOP);
    for (let i = 0; i < this.signs.count; i++) {
      const s = i % 2 ? 1 : -1;
      const n = first - (i >> 1);
      const z = (n + 0.93) * SHOP;
      const size = open(z) || mod(n * 7 + s, 3) === 0 ? 0 : 1;
      this.signs.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (FRONT - 0.23), 2.15, z + travel));
      this.signId.setX(i, mod(n * 2 + (s > 0 ? 1 : 0), 97));
    }
    this.posts.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = this.signs.instanceMatrix.needsUpdate = this.signId.needsUpdate = true;
  }
}

