import * as THREE from 'three';
import type { Moved } from './particles.ts';

/** Places remembered, and points drawn on the smooth line through them. */
const PLACES = 16;
const POINTS = 46;
/** The body, then hands and feet: metres wide. */
const WIDTH = [0.34, 0.08, 0.08, 0.1, 0.1];

/** Smooth line through b and c. */
function curve(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u: number) {
  const f = (a: number, b: number, c: number, d: number) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  out.set(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z));
}

/** Ribbons of light behind the hero when she crosses the stage, and behind her blows during Fever. */
export class Trails {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly way: Float32Array;
  /** Side (-1 or 1), age from 0 to 1, strength, width. */
  private readonly look: Float32Array;
  private readonly at = WIDTH.map(() => Array.from({ length: PLACES }, () => new THREE.Vector3()));
  private readonly age = WIDTH.map(() => new Float32Array(PLACES).fill(1));
  private readonly power = WIDTH.map(() => new Float32Array(PLACES));
  private readonly u = { uColor: { value: new THREE.Color() }, uRainbow: { value: 0 }, uTime: { value: 0 } };
  private readonly d = new THREE.Vector3();
  private readonly line = Array.from({ length: POINTS }, () => new THREE.Vector3());
  private warming = 0;

  constructor() {
    const n = WIDTH.length * POINTS * 2;
    this.pos = new Float32Array(n * 3);
    this.way = new Float32Array(n * 3);
    this.look = new Float32Array(n * 4);
    const index: number[] = [];
    WIDTH.forEach((w, r) => {
      for (let i = 0; i < POINTS; i++) {
        const a = (r * POINTS + i) * 2;
        this.look.set([-1, 1, 0, w, 1, 1, 0, w], a * 4);
        if (i < POINTS - 1) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('way', new THREE.BufferAttribute(this.way, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 4));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 way; attribute vec4 look; varying vec3 vL;
        void main(){
          vL = look.xyz;
          vec4 m = modelViewMatrix * vec4(position, 1.0);
          vec2 t = (mat3(viewMatrix) * way).xy;
          float len = length(t);
          if (len > 1e-4) m.xy += vec2(-t.y, t.x) / len * look.x * look.w * 0.5 * (1.0 - look.y * 0.75);
          gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: `varying vec3 vL; uniform vec3 uColor; uniform float uRainbow, uTime;
        void main(){
          // At the rim of very thin triangles these values overshoot, and a single such pixel would light up the screen.
          float edge = clamp(1.0 - vL.x * vL.x, 0.0, 1.0), age = clamp(vL.y, 0.0, 1.0);
          vec3 hue = 0.5 + 0.5 * cos(6.28318 * (age * 0.9 - uTime * 0.9 + vec3(0.0, 0.33, 0.67)));
          vec3 c = mix(uColor, hue, uRainbow);
          gl_FragColor = vec4(mix(c, vec3(1.0), 0.35 * edge * edge) * edge * (1.0 - age) * clamp(vL.z, 0.0, 1.0), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  /**
   * `body` holds the chest, hands and feet in the scene. `fever` from 0 to 1 makes the trails longer and
   * colourful. `limbs` is how much of them hands and feet leave behind.
   */
  update(dt: number, time: number, body: readonly THREE.Vector3[], color: THREE.Color, fever: number, moved: Moved, limbs = fever) {
    this.u.uColor.value.copy(color);
    this.u.uRainbow.value = fever;
    this.u.uTime.value = time;
    const life = 0.16 + 0.2 * fever;
    let alive = false;
    body.forEach((p, r) => {
      const at = this.at[r];
      const age = this.age[r];
      const power = this.power[r];
      for (const q of at) {
        q.x += moved.x;
        q.y += moved.y ?? 0;
        q.z += moved.z;
      }
      const last = at.pop()!;
      const speed = dt > 0 && dt < 0.1 ? this.d.subVectors(p, at[0]).length() / dt : 0;
      at.unshift(last.copy(p));
      age.copyWithin(1, 0, PLACES - 1);
      power.copyWithin(1, 0, PLACES - 1);
      age[0] = 0;
      for (let i = 1; i < PLACES; i++) age[i] = Math.min(1, age[i] + dt / life);
      // Only fast moves leave light behind. Hands and feet do so during Fever.
      power[0] = r === 0 ? Math.min(1, Math.max(0, (speed - 4) / 8)) * (0.4 + 0.15 * fever) : Math.min(1, Math.max(0, (speed - 2.5) / 6)) * limbs * 0.55;
      if (!power.some((w, i) => w > 0 && age[i] < 1)) {
        for (let i = 0; i < POINTS * 2; i++) this.look[(r * POINTS * 2 + i) * 4 + 2] = 0;
        return;
      }
      alive = true;
      const { line } = this;
      for (let i = 0; i < POINTS; i++) {
        const u = (i / (POINTS - 1)) * (PLACES - 1);
        const j = Math.min(PLACES - 2, Math.floor(u));
        curve(line[i], at[Math.max(0, j - 1)], at[j], at[j + 1], at[Math.min(PLACES - 1, j + 2)], u - j);
      }
      for (let i = 0; i < POINTS; i++) {
        const u = (i / (POINTS - 1)) * (PLACES - 1);
        const j = Math.min(PLACES - 2, Math.floor(u));
        const old = age[j] + (age[j + 1] - age[j]) * (u - j);
        this.d.subVectors(line[Math.max(0, i - 1)], line[Math.min(POINTS - 1, i + 1)]);
        for (const side of [0, 1]) {
          const k = (r * POINTS + i) * 2 + side;
          line[i].toArray(this.pos, k * 3);
          this.d.toArray(this.way, k * 3);
          this.look[k * 4 + 1] = old;
          this.look[k * 4 + 2] = old < 1 ? power[j] + (power[j + 1] - power[j]) * (u - j) : 0;
        }
      }
    });
    this.mesh.visible = alive || this.warming-- > 0;
    if (!alive) return;
    for (const name of ['position', 'way', 'look']) this.mesh.geometry.attributes[name].needsUpdate = true;
  }

  /** Draws nothing for a moment, so that the first leap doesn't cost a slow frame. */
  warm() {
    this.warming = 4;
  }
}
