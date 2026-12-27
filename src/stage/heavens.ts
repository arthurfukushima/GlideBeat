// Everything around a boss battle that isn't the street: the night above it, the sea of clouds they are
// thrown up to, and the void behind the sky once that has fallen to pieces. Where they are and how far they
// have got is up to src/fight/saga.ts.

import * as THREE from 'three';
import type { Voyage } from '../fight/saga.ts';
import { glow } from './shaders.ts';

const TAU = Math.PI * 2;
/** Metres round the middle in which rocks and pieces of the city float. */
const ROOM = 23;
const ROCKS = 26;
const TOWERS = 7;

const NOISE = /* glsl */ `
  uniform sampler2D uNoise;
  float noise(vec2 p) {
    vec2 i = floor(p - 0.5), f = fract(p - 0.5);
    return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0).r;
  }
  float fbm(vec2 p) { return noise(p) * 0.52 + noise(p * 2.07 + 3.1) * 0.27 + noise(p * 4.3 + 7.7) * 0.14 + noise(p * 9.1 + 1.3) * 0.07; }
`;

const DOME = /* glsl */ `
  ${NOISE}
  /** Metres above the street, how much of the sky has fallen, whether the street is what they see, and a flash in the clouds. */
  uniform float uHigh, uRift, uStreet, uBolt, uTravel;
  /** The way to the moon, or to what is left of it. */
  uniform vec3 uMoon;

  float stars(vec3 r, float n) {
    vec2 g = vec2(atan(r.x, r.z) * n * 1.3, r.y * n * 1.6);
    vec2 c = floor(g);
    float h = hash(c);
    vec2 q = fract(g) - 0.5 - (vec2(hash(c + 3.0), hash(c + 7.0)) - 0.5) * 0.6;
    float twinkle = mix(0.6 + 0.4 * sin(uTime * (1.0 + 3.0 * h) + h * 40.0), 0.8, uCalm);
    return step(0.86, h) * smoothstep(0.16, 0.0, length(q)) * (h - 0.86) * 7.0 * twinkle;
  }

  /** Round tops of clouds side by side, n of them in a full circle. */
  float tops(float turn, float n, float s) {
    float x = turn * n, h = 0.0;
    for (int k = -1; k <= 1; k++) {
      float c = floor(x) + float(k), id = mod(c, n);
      float size = 0.5 + 0.42 * hash(vec2(id, s));
      float d = (x - c - 0.5 - (hash(vec2(id, s + 9.0)) - 0.5) * 0.7) / size;
      h = max(h, sqrt(max(0.0, 1.0 - d * d)) * size);
    }
    return h;
  }

  /** Above the clouds, or the night over the street. */
  vec3 night(vec3 r) {
    vec3 deep = uBg * 0.26 + vec3(0.002, 0.002, 0.012);
    vec2 flat_ = normalize(r.xz + 1e-5);
    vec3 warm = mix(uB, uA, 0.5 + 0.5 * flat_.x);
    float up = max(0.0, r.y);
    vec3 col = mix(uBg * 0.5 + warm * 0.1 + uLight * 0.05, deep, smoothstep(0.0, 0.55, up));
    col += stars(r, 22.0) * smoothstep(0.06, 0.4, up) * 0.8;
    // Curtains of light that sway with the music.
    float fold = noise(flat_ * 2.6 + uTime * 0.05 + 8.0) + 0.5 * noise(flat_ * 7.0 - uTime * 0.09 + 20.0);
    float foot = 0.12 + 0.24 * fold;
    float curtain = smoothstep(foot, foot + 0.03, up) * exp(-(up - foot) * 6.0) * (0.3 + 0.7 * noise(flat_ * 24.0 + fold * 5.0));
    col += mix(neon(uA, 0.1), neon(uB, 0.6), smoothstep(0.1, 0.55, up)) * curtain * (0.12 + 0.2 * uEnergy + 0.2 * uBands.x) * (1.0 - 0.75 * uStreet);

    // A moon far too big, with the light around it.
    float m = acos(clamp(dot(r, uMoon), -1.0, 1.0));
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), top = cross(uMoon, side);
    vec2 q = vec2(dot(r, side), dot(r, top)) * 4.0;
    float size = mix(0.3, 0.15, uStreet);
    float face = 0.62 + 0.42 * fbm(q * 2.4 + 5.0) - 0.26 * smoothstep(0.5, 0.62, noise(q * 1.9 + 2.0));
    vec3 pale = mix(uLight, vec3(1.0, 0.95, 0.88), 0.5);
    float disc = smoothstep(size + 0.004, size - 0.004, m);
    col = mix(col, pale * face * (0.4 + 0.26 * smoothstep(0.0, size, m)), disc);
    col += (pale * 0.14 + uLight * 0.1) * exp(-max(0.0, m - size) * 7.0) * (1.0 - disc) * mix(1.0, 0.5, uStreet);

    if (uStreet > 0.5 && r.y < 0.0) {
      // The city from above: streets like glowing threads, and thousands of windows.
      float t = min(400.0, max(0.5, uHigh) / max(0.002, -r.y));
      vec2 p = cameraPosition.xz + r.xz * t;
      vec2 g = abs(fract(p / 13.0) - 0.5);
      float road = smoothstep(0.47, 0.5, max(g.x, g.y));
      float lit = step(0.84, hash(floor(p / 1.1))) * step(0.3, fract(p.x / 1.1)) * step(0.3, fract(p.y / 1.1));
      vec3 town = uBg * 0.2 + road * (warm * 0.5 + uLight * 0.2) + lit * mix(vec3(1.0, 0.7, 0.4), uLight, hash(floor(p / 13.0))) * 0.5;
      col = mix(col * 0.7, town * smoothstep(1.5, 9.0, uHigh), exp(-t * 0.016));
    }
    // Banks of cloud, one behind the other, lit from behind by the moon.
    float turn = atan(r.x, r.z) / 6.28318 + 0.5;
    float glare = exp(-m * 1.7);
    vec3 dye = mix(neon(uB, 0.1), neon(uA, 0.1), 0.5 + 0.5 * flat_.x);
    for (int i = 0; i < 5; i++) {
      if (uStreet > 0.5) break;
      float k = float(i), near = k / 4.0;
      float n = floor(mix(42.0, 13.0, near));
      float at = fract(turn + uTravel * 0.01 * (k + 1.0) + uTime * 0.0006 * (k + 1.0));
      float high = mix(0.16, -0.62, pow(near, 1.35)) - 0.05;
      float h = high + mix(0.075, 0.2, near) * (tops(at, n, k * 3.0) + 0.42 * tops(at, n * 3.0, k * 3.0 + 1.0));
      float inside = smoothstep(0.0, 0.006 + 0.01 * near, h - r.y);
      if (inside <= 0.0) continue;
      float depth = (h - r.y) / mix(0.11, 0.32, near);
      // A second row of tops inside the first gives it body.
      float h2 = h - mix(0.035, 0.1, near) - mix(0.03, 0.1, near) * tops(at, n * 2.0, k * 3.0 + 2.0);
      float lump = smoothstep(0.0, 0.02 + 0.05 * near, h2 - r.y);
      float rim = exp(-depth * 9.0) + 0.4 * exp(-max(0.0, h2 - r.y) / mix(0.018, 0.05, near)) * lump;
      vec3 shade = mix(uBg * 0.32 + dye * 0.05 + uLight * 0.02, uBg * 0.1 + vec3(0.003, 0.003, 0.016), near);
      vec3 c = shade * (1.0 - 0.45 * smoothstep(0.0, 1.0, depth)) + (pale * (0.03 + 0.46 * glare) + dye * 0.2) * rim * mix(0.7, 0.34, near);
      c += (uLight * 0.35 + 0.1) * uBolt * step(0.6, hash(vec2(floor(at * 7.0), k + floor(uTime * 3.0)))) * pow(sin(fract(at * 7.0) * 3.14159), 2.0) * exp(-depth * 1.5);
      col = mix(col, c, inside);
    }
    return col;
  }

  /** Behind the sky: a dead sun that swallows light. */
  vec3 beyond(vec3 r) {
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), top = cross(uMoon, side);
    float front = dot(r, uMoon);
    vec2 q = vec2(dot(r, side), dot(r, top)) / max(0.18, 0.5 + 0.5 * front);
    float rad = length(q);
    float ang = atan(q.y, q.x);
    // Arms of dust that turn slowly round the middle.
    float w = ang + 2.6 * log(rad + 0.12) - uTime * 0.07;
    vec2 s = vec2(cos(w), sin(w)) * (0.7 + rad * 1.8);
    float n = fbm(s * 1.9 + 4.0);
    float m = fbm(s * 3.7 - vec2(uTime * 0.03, 8.0));
    vec3 col = vec3(0.005, 0.0, 0.016) + uBg * 0.16;
    col += neon(uB, 0.2) * pow(n, 3.4) * 0.72 * smoothstep(1.6, 0.25, rad);
    col += neon(uA, 0.7) * pow(m, 4.4) * 0.8 * smoothstep(1.9, 0.3, rad);
    col += (stars(r, 30.0) + stars(r.zxy, 17.0)) * (0.5 + m) * smoothstep(0.32, 0.6, rad);
    // Light that never gets away: bent round the dark, with a disc of fire across.
    float hole = smoothstep(0.268, 0.255, rad);
    float halo = exp(-abs(rad - 0.283) * 70.0) * 0.8 + exp(-max(0.0, rad - 0.27) * 10.0) * 0.12;
    vec3 fire = mix(vec3(1.0, 0.74, 0.42), neon(uB, 0.0), 0.22);
    float pulse = 1.0 + 0.35 * uBands.x;
    col = col * (1.0 - hole) + fire * halo * (1.0 - hole) * pulse;
    vec2 e = mat2(0.955, -0.296, 0.296, 0.955) * q;
    float ring = length(vec2(e.x, e.y * 6.2));
    float swirl = 0.55 + 0.75 * noise(vec2(atan(e.y * 6.2, e.x) * 4.0 + uTime * 1.3, ring * 9.0));
    float band = smoothstep(0.36, 0.44, ring) * smoothstep(0.98, 0.5, ring);
    // The far half goes behind the dark, the near one in front of it.
    float shown = max(1.0 - hole, step(e.y, 0.0));
    col += mix(fire, neon(uA, 0.4), 0.7 * smoothstep(0.5, 1.0, ring)) * band * swirl * shown * 0.5 * pulse;
    return col;
  }

  void main() {
    vec3 r = normalize(vW - cameraPosition);
    vec3 col;
    if (uRift <= 0.0) col = night(r);
    else if (uRift >= 1.0) col = beyond(r);
    else {
      // The sky is made of glass after all.
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), top = cross(uMoon, side);
      vec2 q = vec2(dot(r, side), dot(r, top)) / max(0.25, 0.5 + 0.5 * dot(r, uMoon)) * 3.4;
      vec2 cell = floor(q);
      float d1 = 9.0, d2 = 9.0;
      vec2 mine = cell;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = cell + vec2(float(x), float(y));
        float d = length(c + 0.15 + 0.7 * vec2(hash(c), hash(c + 5.0)) - q);
        if (d < d1) { d2 = d1; d1 = d; mine = c; } else if (d < d2) d2 = d;
      }
      float far_ = length(mine + 0.5);
      float when = 0.22 + 0.07 * far_ + 0.3 * hash(mine + 11.0);
      float gone = step(when, uRift);
      float reach = smoothstep(far_ - 1.0, far_, uRift * 26.0);
      float edge = smoothstep(0.075, 0.0, d2 - d1);
      // Every piece tilts a little before it falls.
      vec3 tilt = r + (side * (hash(mine) - 0.5) + top * (hash(mine + 2.0) - 0.5)) * 0.5 * smoothstep(when - 0.2, when, uRift);
      col = gone > 0.5 ? beyond(r) : night(normalize(tilt)) * (1.0 + 0.7 * reach * hash(mine + 4.0));
      col += (uLight * 0.4 + 0.75) * edge * reach * (1.0 - 0.9 * smoothstep(when, when + 0.2, uRift)) * 1.6;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

const ROCK = /* glsl */ `
  void main() {
    vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
    float d = max(0.0, dot(N, normalize(vec3(-0.4, 0.75, -0.35))));
    float rim = pow(1.0 - abs(dot(N, V)), 2.0);
    vec3 col = (uBg * 0.4 + 0.012) * (0.5 + 0.5 * d) + uLight * d * 0.13 + mix(uA, uB, hash(vec2(vId, 3.0))) * rim * 0.3;
    float reach = distance(cameraPosition, vW);
    col = mix(col, uBg * 0.7 + uLight * 0.06, 0.75 * (1.0 - exp(-max(0.0, reach - 9.0) * 0.045)));
    gl_FragColor = vec4(col, 1.0);
  }`;

/** Pieces of the houses below, torn out and carried up. */
const TOWER = /* glsl */ `
  void main() {
    vec3 N = normalize(vN);
    vec2 g = vUv * (abs(N.y) > 0.8 ? vec2(3.0, 3.0) : vec2(5.0, 11.0));
    vec2 f = abs(fract(g) - 0.5);
    float win = step(max(f.x * 1.1, f.y), 0.3) * step(vUv.y, 0.9);
    float lit = step(0.45, hash(floor(g) + vId * 3.0));
    float torn = step(vUv.y, 0.12 + 0.12 * hash(vec2(floor(vUv.x * 9.0), vId)));
    float d = max(0.0, dot(N, normalize(vec3(-0.4, 0.75, -0.35))));
    vec3 wall = (uBg * 0.42 + 0.01) * (0.5 + 0.6 * d);
    vec3 glass = mix(uBg * 0.2, mix(vec3(1.0, 0.72, 0.42), neon(hash(vec2(vId, 1.0)) < 0.5 ? uA : uB, 0.2), 0.55) * 0.7, lit);
    vec3 col = mix(wall, glass, win * (1.0 - torn)) * (1.0 - 0.7 * torn);
    col = mix(col, uBg * 0.7 + uLight * 0.06, 0.6 * (1.0 - exp(-max(0.0, distance(cameraPosition, vW) - 9.0) * 0.05)));
    gl_FragColor = vec4(col, 1.0);
  }`;

const MIST = /* glsl */ `
  ${NOISE}
  uniform float uThick, uRush, uPart;
  void main() {
    vec2 p = vUv * vec2(1.7, 2.6) + uPart * 7.0;
    float n = noise(vec2(p.x * 1.6, p.y * 0.7 + uRush * 0.9)) * 0.6 + noise(vec2(p.x * 4.0, p.y * 1.6 + uRush * 1.7) + 5.0) * 0.4;
    float a = clamp(uThick * (0.75 + 0.9 * n) - 0.2 * (1.0 - uThick), 0.0, 1.0);
    vec3 col = uBg * 0.75 + uLight * 0.16 + 0.05 + uLight * n * 0.2;
    gl_FragColor = vec4(col, a * a * (1.0 - 0.5 * uPart));
  }`;

/** A lump of rock: a ball with every corner pushed in or out. */
function rock() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const s = 0.78 + 0.32 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9);
    // Flat on top and pointed below, like something torn out of the ground.
    p.setXYZ(i, x * s, y > 0 ? y * s * 0.45 : y * s * (1.25 + 0.4 * Math.cos(x * 3)), z * s);
  }
  g.computeVertexNormals();
  return g;
}

interface Floater { x: number; y: number; z: number; size: number; stretch: number; spin: number; turn: THREE.Euler }

const wrap = (a: number, n: number) => ((((a + n) % (2 * n)) + 2 * n) % (2 * n)) - n;
const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

export class Heavens {
  readonly group = new THREE.Group();
  private readonly u;
  private readonly dome: THREE.Mesh;
  private readonly rocks: THREE.InstancedMesh;
  private readonly towers: THREE.InstancedMesh;
  private readonly floaters: Floater[];
  private readonly mists: THREE.Mesh[];
  /** Where the moon hangs: it follows the camera, but not all the way. */
  private moonYaw = 0;
  private lastYaw = 0;
  private bolt = 0;
  private nextBolt = 2;
  private time = 0;
  /** Frames for which everything is drawn, so that nothing has to be made ready later on. */
  warming = 0;
  private readonly o = new THREE.Object3D();

  constructor(noise: THREE.Texture) {
    this.u = {
      uNoise: { value: noise }, uHigh: { value: 0 }, uRift: { value: 0 }, uStreet: { value: 1 }, uBolt: { value: 0 }, uTravel: { value: 0 },
      uMoon: { value: new THREE.Vector3(0, 0.2, -1).normalize() }, uThick: { value: 0 }, uRush: { value: 0 },
    };
    const add = <T extends THREE.Object3D>(o: T, order = 0) => {
      o.renderOrder = order;
      o.frustumCulled = false;
      this.group.add(o);
      return o;
    };
    // After everything solid, so only what can be seen of it is worked out.
    const mat = glow(DOME, { uniforms: this.u });
    mat.side = THREE.BackSide;
    mat.depthWrite = false;
    this.dome = add(new THREE.Mesh(new THREE.SphereGeometry(112, 24, 16), mat), 3);

    const ids = (g: THREE.BufferGeometry, n: number) => {
      g.setAttribute('aId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
      return g;
    };
    const stone = glow(ROCK, {});
    this.rocks = add(new THREE.InstancedMesh(ids(rock(), ROCKS), stone, ROCKS));
    this.towers = add(new THREE.InstancedMesh(ids(new THREE.BoxGeometry(1, 1, 1), TOWERS), glow(TOWER), TOWERS));
    let seed = 11;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.floaters = Array.from({ length: ROCKS + TOWERS }, (_, i) => {
      const tower = i >= ROCKS;
      return {
        x: (r() * 2 - 1) * ROOM, z: (r() * 2 - 1) * ROOM, y: tower ? -7 + r() * 13 : -5.5 + r() * 13,
        size: tower ? 1.5 + r() * 1.6 : 0.18 + r() ** 3 * 2.1, stretch: 1.8 + r() * 1.6, spin: (r() - 0.5) * (tower ? 0.1 : 0.4),
        turn: new THREE.Euler(tower ? (r() - 0.5) * 1.1 : r() * 0.5, r() * TAU, tower ? (r() - 0.5) * 1.1 : (r() - 0.5) * 0.6),
      };
    });

    // Clouds they fly through: one sheet behind them, and a thinner one in front.
    this.mists = [0, 1].map((part) => add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow(MIST, { transparent: true, uniforms: { ...this.u, uPart: { value: part } } })), part ? 9 : 2));
    this.group.visible = false;
  }

  /** `at` is the middle of the fight on the street, `down` how far the street is below the scene. */
  update(voyage: Voyage, camera: THREE.PerspectiveCamera, yaw: number, back: number, at: { x: number; z: number }, down: number, dt: number, energy: number, calm: boolean) {
    const { u } = this;
    this.time += dt;
    const sky = voyage.shown === 'sky';
    this.dome.position.copy(camera.position);
    u.uHigh.value = camera.position.y + down;
    u.uStreet.value = sky ? 0 : 1;
    u.uRift.value = voyage.rift;
    u.uTravel.value = at.z * 0.12;

    // Never far from where the camera looks, but late: it moves against the fighters in every sweep.
    const turned = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw));
    if (Math.abs(turned) > 0.3) this.moonYaw = yaw + 0.16 * Math.sign(turned);
    this.lastYaw = yaw;
    const off = Math.atan2(Math.sin(yaw - this.moonYaw), Math.cos(yaw - this.moonYaw));
    this.moonYaw += off * (1 - Math.exp(-dt * 0.55));
    const high = sky ? (voyage.rift > 0.5 ? 0.2 : 0.17) : 0.5;
    u.uMoon.value.set(-Math.sin(this.moonYaw) * Math.cos(high), Math.sin(high), -Math.cos(this.moonYaw) * Math.cos(high));

    // Lightning in the clouds, on its own time.
    this.nextBolt -= dt * (0.4 + energy);
    if (this.nextBolt < 0) {
      this.nextBolt = 1.2 + Math.random() * 2.6;
      this.bolt = calm ? 0.25 : 1;
    }
    this.bolt *= Math.exp(-dt * 6);
    u.uBolt.value = this.bolt * (calm ? 1 : 0.55 + 0.45 * Math.sin(this.time * 55));

    // In the clouds.
    u.uThick.value = voyage.mist;
    u.uRush.value += voyage.speed * dt * 0.12;
    camera.getWorldDirection(ahead);
    this.mists.forEach((m, i) => {
      m.visible = voyage.mist > 0.01 || this.warming > 0;
      if (!m.visible) return;
      const d = i ? Math.max(0.5, back - 2.2) : back + 3.4;
      m.position.copy(camera.position).addScaledVector(ahead, d);
      m.quaternion.copy(camera.quaternion);
      const h = 2 * Math.tan((camera.fov * Math.PI) / 360) * d * 1.9;
      m.scale.set(h * Math.max(1, camera.aspect), h, 1);
    });

    this.rocks.visible = this.towers.visible = sky || this.warming-- > 0;
    if (!this.rocks.visible) return;
    const { o } = this;
    const near = 1 - 0.5 * voyage.mist;
    const [bx, bz] = [Math.sin(yaw), Math.cos(yaw)];
    // After the sky broke, everything that floats is drawn towards the dark.
    const pull = voyage.rift;
    this.floaters.forEach((f, i) => {
      const x = wrap(f.x - at.x, ROOM), z = wrap(f.z - at.z, ROOM);
      const y = f.y + Math.sin(this.time * 0.5 + i * 2.1) * 0.3 + pull * 0.8;
      const r = Math.hypot(x, z);
      // Neither between the camera and the fight nor in the fight, and out of sight before it wraps round.
      const behind = -(x * bx + z * bz);
      const s = f.size * smooth(ROOM, ROOM - 5, r) * smooth(2.2 + f.size, 4 + f.size, behind) * near;
      o.position.set(x, y + 1, z);
      o.rotation.set(f.turn.x + this.time * f.spin * 0.4, f.turn.y + this.time * f.spin, f.turn.z);
      o.scale.set(s, i >= ROCKS ? s * f.stretch : s, s);
      o.updateMatrix();
      if (i < ROCKS) this.rocks.setMatrixAt(i, o.matrix);
      else this.towers.setMatrixAt(i - ROCKS, o.matrix);
    });
    this.rocks.instanceMatrix.needsUpdate = this.towers.instanceMatrix.needsUpdate = true;
  }
}

const ahead = new THREE.Vector3();
