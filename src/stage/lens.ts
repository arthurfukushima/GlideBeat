// The last pass over the picture of a boss battle. Blows bend the air, split the colours and, now and then,
// turn everything into two colours for an instant.

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Seconds between two impact frames, at least, and how long one lasts. */
const APART = 1.6;
const FRAME = 0.055;

const FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  /** Two waves: place on the screen, radius, strength. All of them in screen heights. */
  uniform vec4 uWave[2];
  uniform float uAspect, uSplit, uInk, uSpeed, uTime, uDark;
  uniform vec2 uHeart;
  uniform vec3 uTone;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  vec3 look(vec2 uv) { return texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb; }
  void main() {
    vec2 uv = vUv;
    vec2 size = vec2(uAspect, 1.0);
    float bent = 0.0;
    for (int i = 0; i < 2; i++) {
      vec4 w = uWave[i];
      if (w.w <= 0.0) continue;
      vec2 d = (vUv - w.xy) * size;
      float r = length(d);
      float k = smoothstep(0.075, 0.0, abs(r - w.z)) * w.w;
      uv -= d / max(r, 1e-3) / size * k * 0.045;
      bent += k;
    }
    vec2 c = (uv - uHeart) * size;
    float r = length(c);
    float split = (uSplit * (0.25 + r) + bent * 0.18) * 0.02;
    vec3 col;
    if (split > 0.0004) {
      vec2 o = c / max(r, 1e-3) / size * split;
      col = vec3(look(uv + o).r, look(uv).g, look(uv - o).b);
    } else col = look(uv);
    // Lines that rush past from the middle of the fight.
    if (uSpeed > 0.01) {
      float a = atan(c.y, c.x) / 6.28318 * 90.0;
      float n = hash(vec2(floor(a), floor(uTime * 20.0)));
      float l = step(0.66, n) * smoothstep(1.0, 0.1, abs(fract(a) - 0.5) * 2.0) * smoothstep(0.16 + 0.16 * n, 0.55, r);
      col += (uTone * 0.6 + 0.4) * l * uSpeed * 0.55;
    }
    col *= 1.0 - uDark * smoothstep(0.12, 0.62, r);
    // Light upon light keeps its colour for as long as it can.
    float peak = max(col.r, max(col.g, col.b));
    if (peak > 0.55) {
      col *= (0.55 + 0.45 * (1.0 - exp(-(peak - 0.55) / 0.6))) / peak;
      col = mix(col, vec3(1.0), 0.8 * smoothstep(1.4, 6.0, peak));
    }
    // The haze of the sky washes everything out a little. This gives it back.
    col = max(vec3(0.0), mix(vec3(dot(col, vec3(0.25, 0.6, 0.15))), col, 1.28));
    if (uInk > 0.0) {
      float l = dot(col, vec3(0.3, 0.59, 0.11));
      float a = atan(c.y, c.x) / 6.28318 * 40.0;
      float n = hash(vec2(floor(a), 3.0));
      l += step(0.7, n) * smoothstep(1.0, 0.3, abs(fract(a) - 0.5) * 2.0) * smoothstep(0.14, 0.5, r) * 0.5;
      float ink = smoothstep(0.34, 0.46, l);
      col = uInk > 1.5 ? mix(vec3(1.0), uTone * 0.02, ink) : mix(uTone * 0.03, vec3(1.0, 0.98, 0.95), ink);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

interface Wave { x: number; y: number; r: number; speed: number; power: number }

export class Lens {
  readonly pass: ShaderPass;
  private readonly u;
  private readonly waves: Wave[] = [];
  private split = 0;
  private speed = 0;
  private dark = 0;
  private darkTo = 0;
  private ink = 0;
  private last = 9;
  private frames = 0;
  calm = false;

  constructor() {
    this.pass = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, uWave: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uAspect: { value: 0.5 }, uSplit: { value: 0 }, uInk: { value: 0 },
        uSpeed: { value: 0 }, uTime: { value: 0 }, uDark: { value: 0 }, uHeart: { value: new THREE.Vector2(0.5, 0.7) }, uTone: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
    }));
    this.u = this.pass.uniforms;
  }

  reset() {
    this.waves.length = 0;
    this.split = this.speed = this.dark = this.darkTo = this.ink = 0;
    this.last = 9;
  }

  /** The air bends around (x, y), which is a place on the screen: 0 to 1 from the bottom left. */
  wave(x: number, y: number, power: number) {
    if (this.calm) power *= 0.35;
    this.waves.push({ x, y, r: 0.01, speed: 0.75 + 0.45 * power, power });
    if (this.waves.length > 2) this.waves.shift();
    this.split = Math.max(this.split, power * (this.calm ? 0.2 : 1));
  }

  /** Two colours, for two or three frames. Not too often, and never for players who asked for less flashing. */
  impact(tone: THREE.Color, apart = APART) {
    if (this.calm || this.last < apart) return;
    this.last = 0;
    this.ink = FRAME;
    this.frames = 0;
    this.u.uTone.value.copy(tone);
  }

  /** Speed lines, from 0 to 1. Wear off by themselves. */
  rush(power: number, tone: THREE.Color) {
    this.speed = Math.max(this.speed, power * (this.calm ? 0.25 : 1));
    if (this.ink <= 0) this.u.uTone.value.copy(tone);
  }

  /** The edges of the picture go dark for as long as this is set. */
  gloom(power: number) {
    this.darkTo = power;
  }

  update(dt: number, time: number, aspect: number, x: number, y: number) {
    const { u } = this;
    u.uTime.value = time % 64;
    u.uAspect.value = aspect;
    u.uHeart.value.set(x, y);
    for (const w of this.waves) {
      w.r += w.speed * dt;
      w.power *= Math.exp(-dt * 5.5);
    }
    while (this.waves[0]?.power < 0.03) this.waves.shift();
    for (const i of [0, 1]) {
      const w = this.waves[i];
      (u.uWave.value as THREE.Vector4[])[i].set(w?.x ?? 0, w?.y ?? 0, w?.r ?? 0, w?.power ?? 0);
    }
    this.split *= Math.exp(-dt * 6.5);
    u.uSplit.value = this.split;
    this.speed *= Math.exp(-dt * 7);
    u.uSpeed.value = this.speed;
    this.dark += (this.darkTo - this.dark) * (1 - Math.exp(-dt * 9));
    u.uDark.value = this.dark;
    this.last += dt;
    // First black on white, then the other way round.
    u.uInk.value = this.ink > 0 ? (this.frames++ < 2 ? 1 : 2) : 0;
    this.ink -= dt;
  }
}
