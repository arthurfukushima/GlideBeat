// The street she fights her way down: an endless loop of wet asphalt, shop fronts, lamps and signs, with
// the city behind it. Nothing here moves by itself. The camera stays with her, so the street slides by,
// and `update` says how far. Everything painted on it is worked out from the distance along the road.

import * as THREE from 'three';
import { BACK, FOV, HIGH, PITCH, ROOMY } from '../fight/shoulder.ts';
import { glow } from './shaders.ts';

/** Metres from the middle of the road to the kerb and to the shop fronts, and how tall the houses are. */
const KERB = 1.72;
const FRONT = 2.12;
const TALL = 17;
/** Length of one shop, and metres between two lamps. */
const SHOP = 3.4;
const LAMP = 6.8;
/** Half the width of a street that crosses this one. */
const SIDE = 2.3;
/** The stretch of road in view: from behind the camera to where it is lost in the haze. */
const LENGTH = 92;
/** Metres of road behind the middle of the scene: as far as the camera ever is, and a bit. */
const BEHIND = { play: 4, boss: 24 };
/** How much bigger than built the street is. */
const SIZE = { play: ROOMY, boss: 1.35 };
/** How tall the houses are, as a share of the ones around a boss battle: lower ones leave more of the sky. */
const HOUSES = { play: 0.55, boss: 1 };

const f = (x: number) => x.toFixed(4);

const COMMON = /* glsl */ `
  /** Where a pixel is, in metres of the street as built: it is bigger in the game, and a boss battle can be high above it. */
  uniform float uSize, uDown, uTall;
  #define at ((vW + vec3(0.0, uDown, 0.0)) / uSize)
  uniform float uTravel, uAside;
  /** The camera: height, distance, sine and cosine of the way it looks down. Then its lens, and where the targets begin. */
  uniform vec4 uEye;
  uniform vec2 uLens;
  uniform vec2 uCross;
  uniform sampler2D uNoise;
  /** Smooth random spots, about one per unit. */
  float noise(vec2 p) {
    vec2 i = floor(p - 0.5), f = fract(p - 0.5);
    return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0).r;
  }
  /** Step without jagged edges, however far away. */
  float edge(float a, float v) { float w = fwidth(v) * 0.7 + 0.0005; return smoothstep(a - w, a + w, v); }
  /** Colour comes alive above the highest target. Below that line the targets have it to themselves. */
  float far() {
    float dy = at.y - uEye.x, dz = at.z - uEye.y;
    float up = (dy * uEye.w - dz * uEye.z) / max(0.1, -dy * uEye.z - dz * uEye.w);
    return smoothstep(uLens.y, uLens.y - 0.08, 0.5 - up / uLens.x);
  }
  /** 1 where another street crosses. */
  float crossing(float z) {
    float d = min(abs(z - uCross.x), abs(z - uCross.y));
    return smoothstep(${f(SIDE + 0.05)}, ${f(SIDE - 0.05)}, d);
  }
  /** The colour a shop throws on the street. Some are closed. */
  vec3 shop(float side, float n) {
    float r = hash(vec2(n, side * 7.0));
    vec3 c = r < 0.4 ? uA : r < 0.8 ? uB : uLight;
    return neon(c, r) * (hash(vec2(n + 3.0, side)) < 0.22 ? 0.12 : 1.0);
  }
  /** Metres from the camera, down the street or in any direction. */
  uniform float uRound;
  float away() { return uRound > 0.5 ? distance(cameraPosition, vW) / uSize : uEye.y - at.z; }
  /** Night air, lit by the city. */
  vec3 haze(vec3 c, float reach) {
    float d = away();
    vec3 air = uBg * 0.75 + mix(uA, uB, 0.5 + 0.5 * sin(at.x * 0.2)) * 0.05 + uLight * 0.07;
    return mix(c, air, (1.0 - exp(-max(0.0, d - 9.0) / reach)) * 0.92);
  }
  float box(vec2 p, vec2 lo, vec2 hi) {
    vec2 s = smoothstep(lo - 0.012, lo + 0.012, p) * smoothstep(hi + 0.012, hi - 0.012, p);
    return s.x * s.y;
  }
  /** Rows of flats: x is whether a window is lit, y its outline. */
  vec2 flats(vec2 p, float side) {
    vec2 w = vec2(fract(p.x / 1.13), fract((p.y - 2.5) / 1.3));
    float win = step(2.5, p.y) * box(w, vec2(0.24, 0.22), vec2(0.76, 0.8));
    return vec2(step(0.6, hash(vec2(floor(p.x / 1.13), floor((p.y - 2.5) / 1.3) + side * 3.0))), win);
  }
`;

const ROAD = /* glsl */ `
  ${COMMON}
  void main() {
    float z = at.z - uTravel;
    float x = at.x - uAside;
    float ax = abs(x);
    float side = sign(x);
    float d = away();
    float close = smoothstep(26.0, 8.0, d);
    float open = crossing(z);
    float walk = edge(${f(KERB)}, ax) * (1.0 - open);
    float grain = mix(0.5, noise(vec2(x, z) * 2.1) * 0.6 + noise(vec2(x, z) * 13.0) * 0.4, close);
    vec3 col = (uBg * 0.42 + vec3(0.012, 0.012, 0.026)) * (0.6 + 0.6 * grain);

    // Paint: edge lines, a broken line in the middle, zebra crossings and stop lines.
    float line = 1.0 - edge(0.028, abs(ax - 1.52));
    float dash = (1.0 - edge(0.04, ax)) * edge(0.27, abs(fract(z / 2.6) - 0.5));
    float c = min(abs(z - uCross.x), abs(z - uCross.y));
    float road = 1.0 - edge(1.58, ax);
    float zebra = (1.0 - edge(0.42, abs(c - 1.55))) * edge(0.24, abs(fract(x / 0.52 + 0.25) - 0.5)) * road;
    float stopLine = (1.0 - edge(0.07, abs(c - 2.3))) * road;
    float paint = max(max(line, dash) * edge(2.5, c), max(zebra, stopLine));
    float worn = mix(0.8, 0.45 + 0.55 * smoothstep(0.2, 0.6, noise(vec2(x, z) * 9.0 + 40.0)), close);
    col += (uLight * 0.1 + 0.06) * paint * worn * (1.0 - walk);

    // Manholes and patched asphalt.
    float cell = floor(z / 4.3);
    vec2 hole = vec2((hash(vec2(cell, 5.0)) - 0.5) * 2.2, (cell + 0.3 + 0.4 * hash(vec2(cell, 9.0))) * 4.3);
    float r = length(vec2(x, z) - hole);
    col *= 1.0 - 0.45 * (1.0 - edge(0.26, r)) + 0.5 * close * (1.0 - edge(0.02, abs(r - 0.25)));
    vec2 patchAt = abs(vec2(x - hole.x * -0.8, z - hole.y - 2.0)) - vec2(0.45, 0.62);
    col *= 1.0 - 0.28 * (1.0 - edge(0.0, max(patchAt.x, patchAt.y)));

    // Pavement: slabs, and a kerb that catches the light.
    vec2 slab = abs(fract(vec2(ax / 0.42, z / 0.62)) - 0.5);
    vec3 pave = (uBg * 0.5 + vec3(0.03, 0.03, 0.05)) * (0.8 + 0.3 * close * (hash(floor(vec2(ax / 0.42, z / 0.62)) + side) - 0.5)) * (1.0 - 0.5 * close * smoothstep(0.46, 0.5, max(slab.x, slab.y)));
    col = mix(col, pave, walk);
    col += uLight * 0.16 * (1.0 - edge(0.03, abs(ax - ${f(KERB)}))) * (1.0 - open);

    // Wet: the shop fronts shine back where a glance off the road would meet them, broken up by the asphalt.
    float puddle = smoothstep(0.42, 0.72, noise(vec2(x * 1.3, z * 0.6) + 11.0) * 0.7 + noise(vec2(x, z) * 3.1) * 0.3);
    vec3 ray = normalize(vW - cameraPosition);
    float on = sign(ray.x);
    float reach = (${f(FRONT)} - x * on) / max(abs(ray.x), 0.001);
    float rough = (noise(vec2(x * 9.0, z * 1.1)) - 0.5) * mix(1.0, 0.35, puddle);
    float hitZ = z + ray.z * reach + rough * 1.6;
    float hitY = -ray.y * reach * (1.0 + rough * 0.7);
    float in1 = fract(hitZ / ${f(SHOP)});
    float front = smoothstep(2.7, 2.1, hitY) * (0.3 + 0.7 * smoothstep(1.3, 1.9, hitY)) * smoothstep(0.0, 0.22, in1) * smoothstep(1.0, 0.78, in1) * (1.0 - crossing(hitZ));
    float glance = pow(1.0 - max(0.0, -ray.y), 4.0);
    float pulse = mix(1.0 - 0.3 * fract(uBeat), 0.85, uCalm);
    col += shop(on, floor(hitZ / ${f(SHOP)})) * front * glance * (0.3 + 0.7 * puddle) * (1.0 - 0.6 * walk) * pulse * (0.5 + 0.5 * uEnergy) * mix(0.3, 1.1, far());

    // Pools of light under the lamps, left and right in turn.
    float k = floor(z / ${f(LAMP)} + 0.5);
    vec2 lamp = vec2(mod(k, 2.0) < 0.5 ? -1.25 : 1.25, k * ${f(LAMP)});
    vec2 off = vec2(x, z) - lamp;
    col += (uLight * 0.2 + 0.03) * exp(-dot(off, off) * 0.62) * (0.55 + 0.45 * grain) * (1.0 + 0.6 * puddle);

    col = haze(col, 26.0);
    // Fighters shine through where it is wet.
    float a = 0.9 - 0.14 * puddle * (1.0 - walk) + 0.1 * walk;
    gl_FragColor = vec4(quiet(col, 0.9 + 0.3 * far(), 0.45 + 0.55 * far()), mix(a, 1.0, max(smoothstep(1.8, 2.05, ax), smoothstep(12.0, 20.0, d))));
  }`;

const FACADE = /* glsl */ `
  ${COMMON}
  void main() {
    float z = at.z - uTravel;
    if (crossing(z) > 0.5) discard;
    float side = sign(at.x - uAside);
    float n = floor(z / ${f(SHOP)});
    vec2 p = vec2(fract(z / ${f(SHOP)}) * ${f(SHOP)}, at.y);
    float r = hash(vec2(n, side * 3.0 + 1.0));
    vec3 tint = shop(side, n);
    float isOpen = step(0.3, max(tint.r, max(tint.g, tint.b)));
    // Houses of two shops each, in different heights.
    float top = (7.0 + 9.0 * hash(vec2(floor(n / 2.0), side + 5.0))) * uTall;
    if (at.y > top) discard;
    // Bricks, a shop window with goods in it, a door, and a sign over both.
    vec2 brick = vec2(z / 0.3 + 0.5 * mod(floor(at.y / 0.12), 2.0), at.y / 0.12);
    vec3 col = (uBg * 0.36 + vec3(0.02, 0.016, 0.03)) * (0.75 + 0.35 * hash(floor(brick))) * (0.8 + 0.4 * hash(vec2(floor(n / 2.0), side)));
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
    // Flats above, some with the light on, and neon tubes along some of the roofs and corners.
    vec2 w = flats(vec2(z, at.y), side);
    col = mix(col, mix(uBg * 0.2, mix(uLight, vec3(1.0, 0.75, 0.45), 0.5) * 0.42, w.x), w.y);
    float edgeAt = fract(z / ${f(2 * SHOP)}) * ${f(2 * SHOP)};
    float tube = step(0.5, hash(vec2(floor(n / 2.0), side + 9.0))) * max(1.0 - edge(0.05, abs(at.y - top + 0.25)), (1.0 - edge(0.05, abs(edgeAt - 0.2))) * step(2.6, at.y));
    col += neon(r < 0.5 ? uB : uA, r) * tube * (0.7 + 0.5 * uBands.x) * (0.8 + 0.2 * uEnergy);
    // Light of the shop on the wall above it.
    col += tint * isOpen * 0.1 * exp(-max(0.0, at.y - 2.2) * 1.1) * step(2.24, at.y);
    col *= 1.0 - 0.6 * smoothstep(0.12, 0.0, p.y);
    col = haze(col, 34.0);
    gl_FragColor = vec4(quiet(col, 0.4 + 0.6 * far(), 0.3 + 0.7 * far()), 1.0);
  }`;

/** The side of a corner house, seen across a street that joins this one. */
const CORNER = /* glsl */ `
  ${COMMON}
  void main() {
    float x = abs(at.x - uAside) - ${f(FRONT)};
    float side = sign(at.x - uAside);
    vec2 w = flats(vec2(x + vId * 7.0, at.y), side + 2.0);
    vec3 col = (uBg * 0.3 + vec3(0.016, 0.012, 0.024)) * (0.8 + 0.3 * hash(floor(vec2(x / 0.3, at.y / 0.12))));
    col = mix(col, mix(uBg * 0.2, mix(uLight, vec3(1.0, 0.75, 0.45), 0.5) * 0.36, w.x), w.y);
    // A big poster in the colours of the new part of the song.
    float poster = box(vec2(x, at.y), vec2(0.35, 2.7), vec2(2.4, 5.4));
    vec2 q = vec2(x - 1.37, at.y - 4.05);
    float art = smoothstep(0.02, -0.02, abs(length(q) - 0.62) - 0.12) + smoothstep(0.02, -0.02, abs(q.y + q.x * 0.6) - 0.07);
    col = mix(col, uBg * 0.25 + neon(side > 0.0 ? uA : uB, 0.3) * (0.12 + 0.85 * min(1.0, art)), poster);
    gl_FragColor = vec4(quiet(haze(col, 34.0), 0.4 + 0.6 * far(), 0.3 + 0.7 * far()), 1.0);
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
    // Dimmer when it comes by close to the camera, behind the score.
    float near = smoothstep(17.0, 8.5, away()) * (1.0 - uRound);
    gl_FragColor = vec4(quiet(haze(col, 40.0), (0.5 + 0.5 * far()) * (1.0 - 0.72 * near), 1.0 - 0.45 * near), 1.0);
  }`;

const HALO = /* glsl */ `
  void main() {
    float d = length(vUv * 2.0 - 1.0);
    vec3 c = mix(uLight, vec3(1.0, 0.92, 0.8), 0.5);
    gl_FragColor = vec4(quiet(c * (smoothstep(0.2, 0.0, d) + pow(max(0.0, 1.0 - d), 3.0) * 0.5), 0.6, 0.8), 1.0);
  }`;

/** The end of the street: towers in the haze whose windows move with the music, and a big moon. */
const SKY = /* glsl */ `
  ${COMMON}
  void main() {
    float y = at.y;
    float glowAt = exp(-max(0.0, y) / 13.0);
    float solid = 0.0;
    vec3 col = uBg * 0.3 + (uBg * 0.6 + mix(uA, uB, 0.5 + 0.5 * sin(at.x * 0.09)) * (0.1 + 0.12 * uEnergy) + uLight * 0.08) * glowAt;
    col += step(0.9965, hash(floor(at.xy * 2.2))) * smoothstep(14.0, 40.0, y) * 0.4;
    float moon = length(vec2(at.x - 1.6, y - 20.5));
    col = mix(col, mix(uLight, vec3(1.0), 0.35) * (0.5 + 0.2 * noise(at.xy * 0.9)), 1.0 - edge(3.3, moon));
    col += uLight * 0.16 * exp(-max(0.0, moon - 3.3) / 3.0);
    for (int i = 0; i < 2; i++) {
      float s = float(i);
      float wide = 3.4 - s * 0.9;
      float n = floor(at.x / wide + s * 0.37);
      float band = mix(uBands.x, uBands.z, hash(vec2(n, s)));
      float top = 7.0 + 15.0 * hash(vec2(n, 3.0 + s)) * (1.0 - 0.35 * s);
      float body = 1.0 - edge(top, y);
      vec2 cell = vec2(fract(at.x / wide + s * 0.37) * 6.0, y / 0.9);
      float win = box(fract(cell), vec2(0.22, 0.25), vec2(0.78, 0.7)) * step(0.55, hash(floor(cell) + n * 7.0 + s));
      vec3 wall = uBg * (0.5 - 0.2 * s);
      vec3 lit = neon(hash(vec2(n, 6.0)) < 0.5 ? uA : uB, hash(vec2(n, 2.0))) * (0.18 + 0.5 * step(y, top * (0.25 + 0.75 * band)));
      col = mix(col, wall + lit * win, body);
      solid = max(solid, body);
    }
    // A boss battle has a sky of its own behind the towers.
    if (uRound > 0.5 && solid < 0.5) discard;
    gl_FragColor = vec4(quiet(col, 0.85, 0.9), 1.0);
  }`;

/** Reading random numbers from a picture is much cheaper than working them out for every pixel. */
export function noiseTexture() {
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
  private readonly u = {
    uTravel: { value: 0 }, uAside: { value: 0 }, uEye: { value: new THREE.Vector4() }, uLens: { value: new THREE.Vector2() },
    uCross: { value: new THREE.Vector2(1e4, 1e4) }, uNoise: { value: noiseTexture() }, uSize: { value: 1 }, uDown: { value: 0 }, uTall: { value: 1 }, uRound: { value: 0 },
  };
  private readonly posts: THREE.InstancedMesh;
  private readonly halos: THREE.InstancedMesh;
  private readonly signs: THREE.InstancedMesh;
  private readonly signId: THREE.InstancedBufferAttribute;
  private readonly corners: THREE.InstancedMesh;
  private readonly sky: THREE.Mesh;
  private readonly long: THREE.Mesh[] = [];
  private near = BEHIND.play;
  private readonly m = new THREE.Matrix4();
  /** Metres along the road where other streets cross. */
  crossings: readonly number[] = [];
  /** The way to the camera from above, for a camera that goes round the fight: nothing may stand in between. */
  clear: { x: number; z: number } | null = null;

  constructor() {
    const add = <T extends THREE.Object3D>(o: T, order = 0) => {
      o.renderOrder = order;
      o.frustumCulled = false;
      this.group.add(o);
      return o;
    };
    this.sky = add(new THREE.Mesh(new THREE.PlaneGeometry(130, 70), glow(SKY, { uniforms: this.u })));
    this.sky.position.y = 24;
    const road = add(new THREE.Mesh(new THREE.PlaneGeometry(16, LENGTH).rotateX(-Math.PI / 2), glow(ROAD, { transparent: true, uniforms: this.u })), 1);
    this.long.push(road);
    for (const s of [-1, 1]) {
      const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(LENGTH, TALL), glow(FACADE, { uniforms: this.u })));
      wall.rotation.y = (-s * Math.PI) / 2;
      wall.position.set(s * FRONT, TALL / 2, 0);
      this.long.push(wall);
    }
    const side = new THREE.PlaneGeometry(9, 11).translate(0, 5.5, 0);
    side.setAttribute('aId', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3]), 1));
    this.corners = add(new THREE.InstancedMesh(side, glow(CORNER, { uniforms: this.u }), 4));
    const lamps = Math.ceil(LENGTH / LAMP) + 1;
    const pole = new THREE.CylinderGeometry(0.03, 0.045, 3.3, 8).translate(0, 1.65, 0);
    this.posts = add(new THREE.InstancedMesh(pole, new THREE.MeshBasicMaterial({ color: '#0a0918' }), lamps));
    this.halos = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.1), glow(HALO, { additive: true, uniforms: this.u }), lamps), 5);
    const signs = Math.ceil(LENGTH / SHOP) * 2;
    const plate = new THREE.PlaneGeometry(0.42, 1.5);
    this.signId = new THREE.InstancedBufferAttribute(new Float32Array(signs), 1);
    plate.setAttribute('aId', this.signId);
    this.signs = add(new THREE.InstancedMesh(plate, glow(SIGN, { uniforms: this.u }), signs));
    this.suit('play');
    this.look(HIGH, BACK, PITCH, FOV, 0.45);
    this.update(0, 0);
  }

  /** Lays the road out for the camera of a mode. */
  suit(mode: keyof typeof BEHIND) {
    this.near = BEHIND[mode];
    this.u.uSize.value = SIZE[mode];
    this.u.uTall.value = HOUSES[mode];
    this.u.uRound.value = mode === 'boss' ? 1 : 0;
    this.group.scale.setScalar(SIZE[mode]);
    this.clear = null;
    this.sky.position.z = this.near - LENGTH;
    for (const o of this.long) o.position.z = this.near - LENGTH / 2;
  }

  /** Tells the paint where the camera is, and how far down the screen (0 to 1) the colour has to end. Comes after `suit`. */
  look(high: number, back: number, pitch: number, fov: number, line: number) {
    const size = this.u.uSize.value;
    this.u.uEye.value.set(high / size, back / size, Math.sin(pitch), Math.cos(pitch));
    this.u.uLens.value.set(2 * Math.tan((fov * Math.PI) / 360), line);
  }

  /** Size of something at this place: 0 if it is closer to the camera than the fight. */
  private free(x: number, z: number) {
    const { clear } = this;
    return clear ? Math.min(1, Math.max(0, -0.5 - (x * clear.x + z * clear.z))) : 1;
  }

  /** How far down the street the camera is, in metres, and how far the street has moved to the right of it and down. */
  update(travel: number, aside: number, down = 0) {
    const size = this.u.uSize.value;
    this.u.uDown.value = down;
    this.group.position.set(aside, -down, 0);
    travel /= size;
    aside /= size;
    this.u.uTravel.value = travel;
    this.u.uAside.value = aside;
    this.sky.position.x = -aside * 0.9;
    const near = this.crossings.map((c) => c / size).filter((c) => travel - c < this.near + SIDE && c - travel < LENGTH);
    this.u.uCross.value.set(-(near[0] ?? 1e4), -(near[1] ?? near[0] ?? 1e4));
    const open = (z: number) => near.some((c) => Math.abs(z + c) < SIDE + 0.4);
    const { m } = this;
    for (let i = 0; i < 4; i++) {
      const c = near[i >> 1];
      const s = i % 2 ? 1 : -1;
      this.corners.setMatrixAt(i, c === undefined ? m.makeScale(0, 0, 0) : m.makeTranslation(s * (FRONT + 4.5), 0, travel - c - SIDE));
    }
    const last = Math.floor((this.near - travel) / LAMP);
    for (let i = 0; i < this.posts.count; i++) {
      const k = last - i;
      const z = k * LAMP;
      const s = mod(k, 2) < 0.5 ? -1 : 1;
      const size = open(z) ? 0 : this.free(s * KERB + aside, z + travel);
      this.posts.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (KERB + 0.1), 0, z + travel));
      this.halos.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (KERB + 0.02), 3.3, z + travel + 0.05));
    }
    const first = Math.floor((this.near - travel) / SHOP);
    for (let i = 0; i < this.signs.count; i++) {
      const s = i % 2 ? 1 : -1;
      const n = first - (i >> 1);
      const z = (n + 0.93) * SHOP;
      const size = open(z) || mod(n * 7 + s, 3) === 0 ? 0 : (1 + 0.35 * mod(n * 5 + s, 3)) * this.free(s * FRONT + aside, z + travel);
      // Never lower than the horizon, where the targets begin.
      this.signs.setMatrixAt(i, m.makeScale(size, size, size).setPosition(s * (FRONT - 0.23 * size), 2.6 + 0.9 * mod(n * 3 + s, 4) + 0.4 * size, z + travel));
      this.signId.setX(i, mod(n * 2 + (s > 0 ? 1 : 0), 97));
    }
    for (const o of [this.posts, this.halos, this.signs, this.corners]) o.instanceMatrix.needsUpdate = true;
    this.signId.needsUpdate = true;
  }
}
