// Everything in a boss battle that is made of light, smoke or shadow: rings, shields, flames, beams, cracks.
// All of it is flat pictures worked out in one shader and drawn in a single batch, so a sky full of spells
// costs one draw call.

import * as THREE from 'three';
import type { Moved } from './particles.ts';

/** What a picture shows. The order is that of the shader below. */
const KINDS = [
  'flare', 'star', 'ring', 'rune', 'shield', 'blade', 'puff', 'ball', 'void', 'cracks', 'rays', 'zap', 'streak', 'flame', 'feather', 'membrane', 'ghost', 'beam', 'pillar', 'rock', 'wave', 'glyph',
] as const;
export type Kind = (typeof KINDS)[number];
const ID = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<Kind, number>;

/** Pictures at once. The ones that last are drawn first, those of a single frame after them. */
const MAX = 420;
const LASTING = 200;

type V = THREE.Vector3;
export interface Look {
  color: THREE.Color;
  /** 0 to 1 and above: how bright, or how dense for smoke. */
  power?: number;
  /** Radians. For pictures that face the camera. */
  turn?: number;
  /** Metres that it is moved towards the camera, so that it isn't cut by a body. Negative puts it behind. */
  front?: number;
  /** Tells copies apart. */
  seed?: number;
  /** 0 to 1. For pictures that last, that is their age. */
  age?: number;
}
export interface Lasting extends Look {
  seconds: number;
  /** Metres across when it starts and when it ends. */
  from: number;
  to: number;
  /** Metres per second, and how fast that wears off. */
  speed?: V;
  drag?: number;
  fall?: number;
  spin?: number;
  /** Height as a share of the width. */
  tall?: number;
  /** Lies in the plane across this direction, instead of facing the camera. */
  across?: V;
  /** Stays with the scene, for whatever is fixed to the fighters. */
  stays?: boolean;
  /** Seconds before it shows. */
  after?: number;
}

const VERT = /* glsl */ `
  attribute vec3 place, way, tint;
  /** Width, height or length; turn; and what the way means: 0 nothing, 1 the picture lies across it, 2 it runs along it. */
  attribute vec4 form;
  /** Kind, age, power, seed. */
  attribute vec4 what;
  attribute float front;
  varying vec2 vP;
  varying vec3 vC;
  flat varying vec4 vK;
  varying float vLong;
  void main() {
    vec2 q = position.xy * 2.0;
    vP = q;
    vC = tint;
    vK = what;
    vLong = form.y / max(0.001, form.x);
    vec4 m;
    if (form.w > 1.5) {
      // A strip along the way, turned to the camera.
      vec3 a = (viewMatrix * vec4(place, 1.0)).xyz;
      vec3 b = (viewMatrix * vec4(place + way, 1.0)).xyz;
      vec3 c = mix(a, b, q.y * 0.5 + 0.5);
      vec3 side = cross(b - a, c);
      float len = length(side);
      side = len > 1e-5 ? side / len : vec3(1.0, 0.0, 0.0);
      vLong = length(b - a) / max(0.001, form.x);
      m = vec4(c + side * q.x * form.x * 0.5, 1.0);
    } else {
      float s = sin(form.z), c = cos(form.z);
      vec2 r = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
      if (form.w > 0.5) {
        vec3 n = normalize(way);
        vec3 u = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(vec3(0.0, 1.0, 0.0), n));
        vec3 v = cross(n, u);
        m = viewMatrix * vec4(place + (u * r.x * form.x + v * r.y * form.y) * 0.5, 1.0);
      } else {
        m = viewMatrix * vec4(place, 1.0);
        m.xy += vec2(q.x * form.x * c - q.y * form.y * s, q.x * form.x * s + q.y * form.y * c) * 0.5;
      }
    }
    // Along the line of sight, so it stays where it is on the screen.
    m.xyz *= max(0.05, 1.0 - front / max(0.3, length(m.xyz)));
    gl_Position = projectionMatrix * m;
  }`;

const FRAG = /* glsl */ `
  uniform float uTime, uBeat, uPlain;
  uniform sampler2D uNoise;
  varying vec2 vP;
  varying vec3 vC;
  flat varying vec4 vK;
  varying float vLong;
  float noise(vec2 p) {
    vec2 i = floor(p - 0.5), f = fract(p - 0.5);
    return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0).r;
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float line(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
  float hex(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.866)), p.x); }
  void main() {
    int kind = int(vK.x + 0.5);
    float age = clamp(vK.y, 0.0, 1.0), power = vK.z, seed = vK.w;
    vec2 p = clamp(vP, -1.0, 1.0);
    float d = length(p), a = atan(p.y, p.x), fade = 1.0 - age;
    // Light that is added, how white it is, and how much of what is behind it disappears.
    float light = 0.0, white = 0.0, cover = 0.0;
    vec3 smoke = vec3(0.0);

    if (kind == ${ID.flare}) {
      light = pow(max(0.0, 1.0 - d), 2.4) * 1.3 * fade;
      white = smoothstep(0.35, 0.0, d);
    } else if (kind == ${ID.star}) {
      float s = 0.24 + 0.7 * pow(abs(cos(a * 2.0 + seed)), 14.0) + 0.38 * pow(abs(cos(a * 3.5 + seed * 2.3)), 18.0);
      light = smoothstep(s, s * 0.25, d) * fade * 1.6;
      white = light * 0.7;
    } else if (kind == ${ID.ring}) {
      float w = 0.05 + 0.2 * fade * fade;
      // Taken from a circle, so that it closes without a seam.
      float rag = 0.9 - 0.14 * noise(vec2(cos(a), sin(a)) * 5.0 + vec2(seed * 9.0, age * 3.0 + seed)) * (0.4 + age);
      light = smoothstep(w, 0.0, rag - d) * step(d, rag) * fade * 1.5 + smoothstep(0.03, 0.0, abs(d - rag)) * fade;
      white = smoothstep(w * 0.25, 0.0, rag - d) * 0.8;
    } else if (kind == ${ID.rune}) {
      // A circle of signs that turns while a spell gathers.
      float t = uTime * 1.6 + seed;
      float open = min(1.0, age * 1.6);
      vec2 q = p / max(0.01, open);
      float r = length(q);
      float rim = line(r - 0.94, 0.025) + line(r - 0.74, 0.02) + 0.6 * line(r - 0.4, 0.016);
      float b = (a + t) / 6.28318 * 18.0;
      float sign_ = step(0.32, hash(floor(vec2(b * 4.0, r * 30.0)) + seed)) * step(0.14, fract(b)) * step(0.78, r) * step(r, 0.9);
      vec2 u = mat2(cos(-t), sin(-t), -sin(-t), cos(-t)) * q;
      vec2 v = vec2(u.x, -u.y);
      float tri = line(max(dot(abs(u), vec2(0.866, 0.5)) * step(0.0, u.y + 10.0), -u.y) - 0.37, 0.018) + line(max(dot(abs(v), vec2(0.866, 0.5)), -v.y) - 0.37, 0.018);
      float spokes = line(fract((a - t * 0.6) / 6.28318 * 6.0 + 0.5) - 0.5, 0.012 / max(0.1, r)) * step(0.4, r) * step(r, 0.74);
      light = (rim + sign_ * 0.8 + tri * step(r, 0.74) + spokes * 0.7 + 0.14 * smoothstep(1.0, 0.0, r)) * step(r, 1.0) * 0.9;
      white = 0.25;
    } else if (kind == ${ID.shield}) {
      // Hexagons that light up where they are struck, and a rim that spreads.
      vec2 g = p * 4.6;
      vec2 s = vec2(1.0, 1.732);
      vec2 h1 = mod(g, s) - s * 0.5, h2 = mod(g - s * 0.5, s) - s * 0.5;
      vec2 cell = dot(h1, h1) < dot(h2, h2) ? h1 : h2;
      vec2 at = (g - cell) / 4.6;
      float edge = smoothstep(0.4, 0.5, hex(cell));
      float wave = smoothstep(0.34, 0.0, abs(length(at) - age * 1.5)) + smoothstep(0.55, 0.0, length(at)) * fade;
      float shape = smoothstep(1.0, 0.72, d);
      light = (edge * 0.9 + 0.2 + 0.4 * hash(floor(at * 40.0) + seed) * wave) * wave * shape * fade * 1.5 + line(d - 0.93, 0.05) * fade * 0.8;
      white = edge * wave * 0.5 * fade;
    } else if (kind == ${ID.blade}) {
      // A crescent, sharp in front and torn behind.
      vec2 q = p * vec2(1.0, 1.05);
      float outer = length(q - vec2(-0.32, 0.0)) - 1.15, inner = length(q - vec2(-0.85, 0.0)) - 1.28;
      float body = smoothstep(0.02, -0.02, outer) * smoothstep(-0.02, 0.16 + 0.2 * noise(q * 6.0 + seed), inner) * step(abs(p.y), 0.99);
      light = body * smoothstep(-0.5, 0.0, outer) * 1.8 * fade;
      white = smoothstep(-0.12, 0.0, outer) * body;
      cover = body * 0.75 * fade;
    } else if (kind == ${ID.puff}) {
      float n = noise(p * 2.2 + seed * 13.0 + age * 0.6) * 0.6 + noise(p * 5.0 - seed * 7.0) * 0.4;
      cover = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.9) * fade * min(1.0, age * 9.0 + 0.3) * 0.75;
      smoke = vC * (0.35 + 0.75 * smoothstep(-0.8, 0.9, p.y + n * 0.6)) * cover;
    } else if (kind == ${ID.ball}) {
      // A sphere of light that boils.
      float n = noise(p * 3.0 + vec2(uTime * 3.0, seed * 5.0));
      light = smoothstep(0.62, 0.3, d + 0.12 * n) * 1.5 + pow(max(0.0, 1.0 - d), 2.0) * 1.1;
      white = smoothstep(0.46, 0.16, d + 0.1 * n);
      light *= fade;
    } else if (kind == ${ID.void}) {
      // A sphere of nothing, with fire around it.
      float n = noise(vec2(a * 2.2 + seed * 4.0 - uTime * 2.0, d * 4.0 - uTime * 5.0));
      cover = smoothstep(0.52, 0.46, d) * fade;
      light = (smoothstep(0.14, 0.0, abs(d - 0.5)) * 1.7 + smoothstep(1.0, 0.45, d + 0.35 * n) * step(0.46, d) * 0.9) * fade;
      white = smoothstep(0.05, 0.0, abs(d - 0.5)) * 0.7;
    } else if (kind == ${ID.cracks}) {
      // The ground splits open, glows, and goes dark again.
      float r = d + 0.16 * (noise(p * 5.0 + seed * 9.0) - 0.5);
      float k = a / 6.28318 * 9.0 + 0.9 * (noise(vec2(d * 5.0 + seed * 3.0, seed * 7.0)) - 0.5) + 0.5 * (noise(vec2(d * 14.0, a * 2.0 + seed)) - 0.5);
      float reach = 0.55 + 0.45 * hash(vec2(floor(k), seed));
      float open = min(1.0, age * 14.0);
      float w = 0.13 * smoothstep(reach * open, 0.0, r);
      float net = smoothstep(w, w * 0.35, abs(fract(k) - 0.5) * min(1.0, r * 3.0 + 0.2)) * step(0.001, w);
      float rings = line(r - 0.3 * open, 0.03) * step(0.45, noise(vec2(a * 3.0, seed * 5.0))) + line(r - 0.55 * open, 0.025) * step(0.55, noise(vec2(a * 3.0 + 4.0, seed * 3.0)));
      net = max(net, rings);
      float gone = smoothstep(1.0, 0.7, age);
      cover = (net * 0.95 + smoothstep(0.42 * open, 0.0, d) * 0.5) * gone * power;
      light = net * exp(-age * 5.0) * 2.0 + smoothstep(0.6, 0.0, d) * exp(-age * 9.0) * 0.8;
      white = net * exp(-age * 10.0);
    } else if (kind == ${ID.rays}) {
      float n = hash(vec2(floor((a / 6.28318 + 0.5) * 46.0), seed));
      float w = abs(fract((a / 6.28318 + 0.5) * 46.0) - 0.5) * 2.0;
      float from = 0.12 + 0.6 * age + 0.2 * n;
      light = step(0.52, n) * smoothstep(1.0, 0.2, w) * smoothstep(from, from + 0.12, d) * smoothstep(1.0, 0.5, d) * fade * 1.4;
      white = 0.5;
    } else if (kind == ${ID.zap}) {
      float t = floor(uTime * 24.0) + seed * 31.0;
      float v = p.y * vLong * 0.8;
      float x = (noise(vec2(v * 2.0 + t * 3.7, t)) - 0.5) * 1.1 + (noise(vec2(v * 6.0 - t * 5.1, t + 9.0)) - 0.5) * 0.5;
      x *= smoothstep(1.0, 0.8, abs(p.y));
      light = (smoothstep(0.09, 0.0, abs(p.x - x)) * 2.0 + smoothstep(0.5, 0.0, abs(p.x - x)) * 0.35) * fade;
      white = smoothstep(0.07, 0.0, abs(p.x - x));
    } else if (kind == ${ID.streak}) {
      // Bright at its head, which is at the end of the way.
      float u = p.y * 0.5 + 0.5;
      float w = mix(0.12, 1.0, u * u);
      light = smoothstep(w, 0.0, abs(p.x)) * u * u * smoothstep(1.0, 0.94, u) * fade * 1.5;
      white = smoothstep(w * 0.4, 0.0, abs(p.x)) * u;
    } else if (kind == ${ID.flame}) {
      // Licks upwards, away from the body.
      float u = p.y * 0.5 + 0.5;
      float n = noise(vec2(p.x * 1.6 + seed * 17.0, p.y * vLong * 0.7 - uTime * 4.2 + seed * 5.0)) * 0.65 + noise(vec2(p.x * 4.0 - seed * 9.0, p.y * vLong * 1.8 - uTime * 7.5)) * 0.35;
      float w = 1.0 - abs(p.x);
      float body = smoothstep(0.12, 0.72, w * (1.25 - 0.55 * u) + (n - 0.62) * 1.25) * smoothstep(0.0, 0.16, u) * smoothstep(1.0, 0.45, u);
      light = body * 1.05;
      white = smoothstep(0.75, 1.0, body) * 0.3;
    } else if (kind == ${ID.feather}) {
      // From its quill to its tip.
      float u = p.y * 0.5 + 0.5;
      float w = pow(max(0.0, 1.0 - u), 0.55) * smoothstep(0.0, 0.2, u) * 0.92;
      float x = p.x + 0.25 * u * u;
      float body = smoothstep(w, w * 0.72, abs(x));
      float barb = 0.62 + 0.38 * step(0.32, fract(u * 11.0 - abs(x) * 2.4 + seed));
      light = body * (barb * (0.42 + 0.5 * smoothstep(w * 0.4, w, abs(x))) + smoothstep(0.07, 0.0, abs(x)) * 0.8);
      white = body * smoothstep(0.5, 0.0, u) * 0.35 + smoothstep(0.05, 0.0, abs(x)) * body * 0.5;
    } else if (kind == ${ID.membrane}) {
      // A torn black wing with embers along its edges.
      float u = p.y * 0.5 + 0.5;
      float tear = noise(vec2(p.x * 3.0 + seed * 9.0, u * 5.0 + seed)) * 0.6 + noise(vec2(p.x * 9.0, u * 13.0 - seed * 5.0)) * 0.4;
      float w = (1.0 - 0.55 * u) * smoothstep(1.02, 0.72, u + tear * 0.5) * smoothstep(0.0, 0.12, u);
      float body = smoothstep(0.0, 0.06, w - abs(p.x));
      float rim = body * smoothstep(0.2, 0.0, w - abs(p.x));
      cover = body * 0.94;
      light = rim * 1.1 + body * line(p.x, 0.05) * 0.5 + body * step(0.93, tear + 0.25 * u) * 0.8;
      smoke = vec3(0.012, 0.006, 0.03) * body;
    } else if (kind == ${ID.ghost}) {
      // What is left of somebody who isn't there any more.
      float cap = max(abs(p.y) * vLong - max(0.0, vLong - 1.0), 0.0);
      float r = length(vec2(p.x, abs(p.y) * vLong > vLong - 1.0 ? cap : 0.0));
      light = smoothstep(1.0, 0.7, r) * (0.3 + 0.8 * smoothstep(0.3, 0.95, r)) * fade;
    } else if (kind == ${ID.beam}) {
      // Races along its way. The age is how far it has come undone.
      float u = p.y * 0.5 + 0.5;
      float v = u * vLong;
      float n = noise(vec2(p.x * 2.0 + seed * 7.0, v * 0.9 - uTime * 16.0)) * 0.6 + noise(vec2(p.x * 5.0, v * 2.4 - uTime * 29.0)) * 0.4;
      float w = 0.62 + 0.3 * n - 0.55 * age;
      float x = abs(p.x);
      light = smoothstep(w, w * 0.3, x) * (0.8 + 0.9 * n) * smoothstep(0.0, 0.04, u);
      white = smoothstep(w * 0.62, w * 0.3, x);
      // Threads that wind around it.
      float s = sin(v * 1.7 - uTime * 23.0 + seed) * 0.72;
      light += line(p.x - s, 0.07) * 0.8 * fade + line(p.x + s, 0.07) * 0.8 * fade;
      light *= fade;
    } else if (kind == ${ID.pillar}) {
      float u = p.y * 0.5 + 0.5;
      float n = noise(vec2(p.x * 3.0 + seed * 5.0, u * vLong * 0.8 - uTime * 11.0));
      float w = (0.9 - 0.75 * age) * (1.0 - 0.3 * u);
      light = smoothstep(w, w * 0.2, abs(p.x) + 0.25 * n) * smoothstep(1.0, 0.35, u) * fade * 1.3;
      white = smoothstep(w * 0.4, 0.0, abs(p.x)) * 0.8;
    } else if (kind == ${ID.rock}) {
      // A dark splinter that tumbles.
      float s = 0.55 + 0.3 * hash(vec2(floor((a / 6.28318 + 0.5) * 5.0), seed));
      cover = smoothstep(s, s - 0.08, d) * smoothstep(1.0, 0.85, age);
      smoke = (vec3(0.03, 0.025, 0.06) + vC * 0.12 * step(0.0, p.y + p.x * 0.6)) * cover;
      light = cover * smoothstep(s - 0.2, s, d) * 0.7 * exp(-age * 3.0);
    } else if (kind == ${ID.wave}) {
      // A wall of shadow that runs over the ground: high in front, ragged on top.
      float u = p.y * 0.5 + 0.5;
      float n = noise(vec2(p.x * 4.0 + seed * 7.0, uTime * 9.0)) * 0.6 + noise(vec2(p.x * 11.0, uTime * 14.0 + seed)) * 0.4;
      float top = (1.0 - p.x * p.x) * (0.5 + 0.5 * n);
      cover = smoothstep(top, top - 0.18, u) * 0.85 * fade;
      light = smoothstep(0.2, 0.0, abs(u - top)) * 1.5 * fade + smoothstep(0.35, 0.0, u) * 0.6 * fade * step(abs(p.x), 0.96);
      white = smoothstep(0.07, 0.0, abs(u - top)) * 0.6;
      // Nothing to stand on in the air: it fades out below.
      float foot = smoothstep(0.0, 0.3, u);
      light *= foot;
      cover *= foot;
    } else {
      // A square sign that floats by.
      vec2 g = floor((p * 0.5 + 0.5) * 5.0);
      light = step(0.42, hash(vec2(abs(g.x - 2.0), g.y) + floor(seed * 40.0))) * step(max(abs(p.x), abs(p.y)), 0.98) * fade * min(1.0, age * 8.0);
    }
    light *= power * 0.62;
    if (kind != ${ID.cracks} && kind != ${ID.rock} && kind != ${ID.membrane}) cover *= min(1.0, power);
    if (light + cover < 0.004) discard;
    vec3 col = mix(vC, vec3(1.0), clamp(white, 0.0, 1.0) * 0.85) * light + smoke;
    if (uPlain > 0.5) {
      float most = max(col.r, max(col.g, col.b));
      col *= 0.62 * (1.0 - exp(-most * 1.4)) / max(most, 1e-3);
    }
    gl_FragColor = vec4(col, clamp(cover, 0.0, 1.0));
    #include <colorspace_fragment>
    // Without the lens nothing holds back light upon light, so each light hides a part of what is behind it.
    if (uPlain > 0.5) gl_FragColor.a = max(gl_FragColor.a, 0.92 * max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)));
  }`;

interface Slot { on: boolean; kind: number; age: number; life: number; wait: number; p: V; v: V; way: V | null; look: Lasting; size: [number, number]; tall: number; turn: number }

const ZERO = new THREE.Vector3();

export class Fx {
  readonly mesh: THREE.InstancedMesh;
  private readonly u = { uTime: { value: 0 }, uBeat: { value: 0 }, uPlain: { value: 0 }, uNoise: { value: null as THREE.Texture | null } };
  private readonly place = attribute(3);
  private readonly way = attribute(3);
  private readonly tint = attribute(3);
  private readonly form = attribute(4);
  private readonly what = attribute(4);
  private readonly front = attribute(1);
  private readonly slots: Slot[] = Array.from({ length: LASTING }, () => ({ on: false, kind: 0, age: 0, life: 1, wait: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), way: null, look: null!, size: [0, 0], tall: 1, turn: 0 }));
  private next = 0;
  /** Pictures of this frame. */
  private n = 0;
  /** Fewer and dimmer flashes. */
  calm = false;

  /** For a stage that draws straight to the screen, with no lens to tame the light. */
  set plain(yes: boolean) {
    this.u.uPlain.value = +yes;
  }

  constructor(noise: THREE.Texture) {
    this.u.uNoise.value = noise;
    const geo = new THREE.PlaneGeometry(1, 1);
    for (const [name, a] of Object.entries({ place: this.place, way: this.way, tint: this.tint, form: this.form, what: this.what, front: this.front })) geo.setAttribute(name, a);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // Light is added and smoke covers, in the same draw call.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 8;
  }

  /** A picture that lasts for a while. */
  add(kind: Kind, at: V, o: Lasting) {
    let i = this.next;
    // Never one that is still on show, if there is another.
    for (let k = 0; k < LASTING && this.slots[i].on; k++) i = (i + 1) % LASTING;
    this.next = (i + 1) % LASTING;
    const s = this.slots[i];
    s.on = true;
    s.kind = ID[kind];
    s.age = 0;
    s.life = o.seconds;
    s.wait = o.after ?? 0;
    s.p.copy(at);
    s.v.copy(o.speed ?? ZERO);
    s.way = o.across ? (s.way ?? new THREE.Vector3()).copy(o.across) : null;
    s.look = { ...o, color: o.color.clone(), seed: o.seed ?? Math.random() };
    s.size = [o.from, o.to];
    s.tall = o.tall ?? 1;
    s.turn = o.turn ?? 0;
  }

  /** Everything is over at once. */
  clear() {
    for (const s of this.slots) s.on = false;
  }

  /** The scene ran ahead of the world by this much. */
  move(moved: Moved) {
    shift.set(moved.x, moved.y ?? 0, moved.z);
    for (const s of this.slots) if (s.on && !s.look.stays) s.p.add(shift);
  }

  /** Before anything of this frame is drawn: ages what lasts. */
  begin(dt: number, time: number, beat: number) {
    this.u.uTime.value = time % 512;
    this.u.uBeat.value = beat;
    this.n = 0;
    for (const s of this.slots) {
      if (!s.on) continue;
      if (s.wait > 0) {
        s.wait -= dt;
        continue;
      }
      s.age += dt / s.life;
      if (s.age >= 1) {
        s.on = false;
        continue;
      }
      const { look: o } = s;
      s.v.multiplyScalar(Math.exp(-dt * (o.drag ?? 0)));
      s.v.y -= (o.fall ?? 0) * dt;
      s.p.addScaledVector(s.v, dt);
      s.turn += (o.spin ?? 0) * dt;
      // Fast at first, like anything that bursts.
      const size = s.size[0] + (s.size[1] - s.size[0]) * (1 - (1 - s.age) ** 2.6);
      this.write(s.kind, s.p, s.way ?? ZERO, s.way ? 1 : 0, size, size * s.tall, s.turn, o, s.age);
    }
  }

  /** A picture for this frame only, facing the camera. */
  spot(kind: Kind, at: V, size: number, o: Look, tall = 1) {
    this.write(ID[kind], at, ZERO, 0, size, size * tall, o.turn ?? 0, o, o.age ?? 0);
  }
  /** One that lies across a direction. */
  disc(kind: Kind, at: V, across: V, size: number, o: Look) {
    this.write(ID[kind], at, across, 1, size, size, o.turn ?? 0, o, o.age ?? 0);
  }
  /** One that runs from a place to another. */
  strip(kind: Kind, from: V, to: V, width: number, o: Look) {
    this.write(ID[kind], from, along.subVectors(to, from), 2, width, 1, 0, o, o.age ?? 0);
  }

  private write(kind: number, at: V, way: V, mode: number, w: number, h: number, turn: number, o: Look, age: number) {
    const i = this.n;
    if (i >= MAX) return;
    this.n++;
    this.place.setXYZ(i, at.x, at.y, at.z);
    this.way.setXYZ(i, way.x, way.y, way.z);
    this.tint.setXYZ(i, o.color.r, o.color.g, o.color.b);
    this.form.setXYZW(i, w, h, turn, mode);
    this.what.setXYZW(i, kind, age, o.power ?? 1, o.seed ?? 0);
    this.front.setX(i, o.front ?? 0);
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.place, this.way, this.tint, this.form, this.what, this.front]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

const shift = new THREE.Vector3(), along = new THREE.Vector3();
const attribute = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage);
