import * as THREE from 'three';

/** Uniforms shared by the whole set. */
export const lights = {
  uTime: { value: 0 },
  uBeat: { value: 0 },
  uEnergy: { value: 0.3 },
  uA: { value: new THREE.Color('#58e6ff') },
  uB: { value: new THREE.Color('#ff7ccd') },
  uLight: { value: new THREE.Color('#8f9bff') },
  uBg: { value: new THREE.Color('#0b1440') },
  uRainbow: { value: 0 },
  /** Bass, mid, high levels from the music, 0 to 1. */
  uBands: { value: new THREE.Vector3() },
  uFlash: { value: 0 },
  uCalm: { value: 0 },
  /** 1 during play: the set steps back, so that only targets are bright and colourful. */
  uQuiet: { value: 0 },
  /** Middle of the arena on the floor, along z. */
  uMid: { value: -0.2 },
};

const COMMON = /* glsl */ `
  uniform float uTime, uBeat, uEnergy, uRainbow, uFlash, uCalm, uQuiet;
  uniform vec3 uA, uB, uLight, uBg, uBands;
  vec3 hue(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
  vec3 neon(vec3 c, float h) { return mix(c, hue(h - uTime * 0.25), uRainbow); }
  /** Darker, and part of the way to a cold grey-blue. */
  vec3 quiet(vec3 c, float light, float color) {
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    return mix(c, mix(l * vec3(0.62, 0.78, 1.3), c, color) * light, uQuiet);
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
`;
const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vW;
  varying vec3 vN;
  /** Copies of one mesh can carry a number that tells them apart. */
  varying float vId;
  #ifdef USE_INSTANCING
    attribute float aId;
  #endif
  void main() {
    vUv = uv;
    vId = 0.0;
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
      vId = aId;
    #endif
    vec4 w = m * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

export function glow(fragment: string, o: { additive?: boolean; transparent?: boolean; double?: boolean; uniforms?: Record<string, THREE.IUniform> } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...lights, ...o.uniforms },
    vertexShader: VERT,
    fragmentShader: `${COMMON}
      varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vId;
      ${fragment}`.replace(/\}\s*$/, '  #include <colorspace_fragment>\n}'),
    transparent: !!(o.additive || o.transparent),
    depthWrite: !(o.additive || o.transparent),
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
}

export const BACKDROP = /* glsl */ `
  void main() {
    vec2 p = vUv - vec2(0.5, 0.42);
    p.x *= 1.7;
    float d = length(p);
    vec3 col = mix(uBg * 1.5, uBg * 0.18, smoothstep(0.0, 0.62, d));
    float haze = smoothstep(0.42, 0.0, d);
    col += neon(uLight, vUv.x) * haze * (0.05 + 0.08 * uEnergy + 0.07 * uBands.x);
    // Truss lattice near the ceiling.
    float y = vUv.y;
    float t = step(0.71, y) * step(y, 0.735);
    float lattice = step(0.82, abs(fract(vUv.x * 34.0 + (y - 0.71) * 40.0) * 2.0 - 1.0)) + step(0.7345, y) + step(y, 0.7115);
    col = mix(col, vec3(0.02, 0.02, 0.05) + uLight * 0.12, t * clamp(lattice, 0.0, 1.0));
    // Equaliser skyline low on the back wall.
    float n = 46.0;
    float cx = floor(vUv.x * n);
    float mid = abs(cx / n - 0.5) * 2.0;
    float band = mix(uBands.x, uBands.z, smoothstep(0.0, 0.7, mid));
    float h = 0.292 + (0.035 + 0.13 * band) * (0.45 + 0.75 * hash(vec2(cx, floor(uBeat * 2.0)))) * (1.0 - 0.6 * mid);
    float cell = step(0.18, fract(vUv.x * n)) * step(0.25, fract(vUv.y * 110.0));
    float bar = step(0.285, vUv.y) * step(vUv.y, h) * cell;
    col += neon(mix(uA, uB, mid), mid) * bar * (0.13 + 0.2 * uEnergy) * mix(0.45, 1.0, smoothstep(0.05, 0.4, mid));
    gl_FragColor = vec4(quiet(col, 0.62, 0.8), 1.0);
  }`;

export const FLOOR = /* glsl */ `
  uniform float uMid;
  void main() {
    vec2 g = vW.xz / 0.46;
    vec2 id = floor(g);
    vec2 f = abs(fract(g) - 0.5);
    float line = smoothstep(0.475, 0.5, max(f.x, f.y));
    float r = length(vW.xz - vec2(0.0, uMid));
    float beat = fract(uBeat);
    float bar = floor(uBeat);
    float rate = mix(1.0, 0.5, uCalm);
    float lit = step(1.0 - (0.07 + 0.15 * uEnergy), hash(id + floor(uBeat * rate) * 7.13));
    float fade = mix(1.0 - 0.75 * beat, 0.45, uCalm);
    vec3 tile = neon(hash(id + bar) > 0.5 ? uA : uB, hash(id));
    // Ripple that leaves the dancer on every beat.
    float wave = smoothstep(0.32, 0.0, abs(r - beat * 3.2)) * (1.0 - beat) * (0.25 + 0.5 * uEnergy) * (1.0 - 0.6 * uCalm);
    vec3 col = uBg * 0.55 + uLight * 0.1 * smoothstep(2.6, 0.0, r);
    lit *= 1.0 - 0.86 * uQuiet;
    wave *= 1.0 - 0.9 * uQuiet;
    col += tile * lit * fade * (0.42 + 0.4 * uEnergy) * smoothstep(3.6, 1.0, r) * smoothstep(0.25, 0.7, r);
    col += neon(uLight, r * 0.3) * wave * 0.5;
    col += neon(uA, r) * line * (0.1 + 0.16 * wave);
    float ring = smoothstep(0.035, 0.0, abs(r - 2.35));
    col += neon(uA, atan(vW.z - uMid, vW.x) / 6.283) * ring * (1.0 + uBands.x) * (1.0 - 0.8 * uQuiet);
    // Streaks of light from the LED panels.
    float streak = smoothstep(0.55, 0.0, abs(abs(vW.x) - 1.55)) * smoothstep(1.4, -2.2, vW.z);
    col += neon(uB, 0.3) * streak * (0.12 + 0.2 * uBands.y);
    float a = 0.8 + 0.2 * clamp(lit * fade + ring + line * 0.3, 0.0, 1.0);
    col = mix(col, uBg * 0.12, smoothstep(2.4, 4.6, r));
    a = mix(a, 1.0, smoothstep(1.4, 2.6, r));
    gl_FragColor = vec4(quiet(col, 0.62, 0.3), a);
  }`;

export const PANEL = /* glsl */ `
  uniform float uSide;
  void main() {
    vec2 n = vec2(7.0, 14.0);
    vec2 id = floor(vUv * n);
    vec2 f = fract(vUv * n) - 0.5;
    float dotMask = smoothstep(0.38, 0.2, length(f));
    float halo = smoothstep(0.75, 0.0, length(f)) * 0.22;
    float b = fract(uBeat);
    float mode = mod(floor(uBeat / 8.0), 3.0);
    float level = mode < 0.5 ? step(id.y / n.y, 0.18 + uBands.x * 0.75 * (0.6 + 0.6 * hash(vec2(id.x, floor(uBeat * 2.0)))))
      : mode < 1.5 ? step(0.45, hash(id + floor(uBeat * mix(2.0, 0.5, uCalm))))
      : smoothstep(0.5, 0.0, abs(fract((id.x * uSide + id.y) / 9.0 - uBeat * 0.25) - 0.5));
    float amp = (0.35 + 0.65 * uEnergy) * mix(1.0 - 0.45 * b, 0.7, uCalm);
    vec3 c = neon(mix(uB, uA, id.y / n.y), id.y / n.y);
    vec3 col = c * (dotMask + halo) * (0.1 + level * amp * 1.35);
    gl_FragColor = vec4(quiet(col, 0.45, 0.75) + vec3(0.006, 0.006, 0.02), 1.0);
  }`;

export const BEAM = /* glsl */ `
  uniform float uTint, uPhase;
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    float edge = pow(abs(dot(normalize(vN), V)), 1.6);
    float along = vUv.y; // 1 at the lamp
    float fall = along * along;
    float dust = 0.85 + 0.15 * sin(vW.y * 9.0 + uTime * 0.7 + uPhase * 5.0) * sin(vW.x * 7.0 - uTime * 0.4);
    float pulse = mix(0.72 + 0.4 * (1.0 - fract(uBeat)), 0.85, uCalm);
    vec3 c = neon(mix(uLight, uTint < 0.5 ? uA : uB, 0.45), uPhase * 0.13);
    gl_FragColor = vec4(quiet(c * edge * fall * dust * pulse * (0.13 + 0.3 * uEnergy), 0.5, 0.75), 1.0);
  }`;

export const TUBE = /* glsl */ `
  uniform float uTint;
  void main() {
    vec3 c = neon(uTint < 0.5 ? uA : uB, vUv.x);
    float chase = 0.75 + 0.5 * smoothstep(0.25, 0.0, abs(fract(vUv.x * 2.0 - uBeat * 0.25) - 0.5));
    gl_FragColor = vec4(mix(c, vec3(1.0), 0.32) * chase * (0.85 + 0.5 * uBands.x), 1.0);
  }`;

export const FLARE = /* glsl */ `
  uniform float uTint;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    float core = smoothstep(0.22, 0.0, d);
    float halo = pow(max(0.0, 1.0 - d), 3.0) * 0.55;
    float streak = pow(max(0.0, 1.0 - abs(p.y) * 9.0), 2.0) * pow(max(0.0, 1.0 - abs(p.x)), 2.0) * 0.6;
    vec3 c = mix(neon(uLight, uTint), vec3(1.0), core);
    gl_FragColor = vec4(quiet(c * (core + halo + streak) * (0.4 + 0.75 * uEnergy), 0.3, 0.75), 1.0);
  }`;
