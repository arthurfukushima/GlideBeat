import * as THREE from 'three';

/** Uniforms shared by every character material, driven by the stage lighting. */
export const look = {
  uTime: { value: 0 },
  uRimA: { value: new THREE.Color('#58e6ff') },
  uRimB: { value: new THREE.Color('#ff7ccd') },
  uKey: { value: new THREE.Color('#ffffff') },
  uAmbient: { value: new THREE.Color('#5a5c9c') },
  /** Short glow pulse when an energy orb arrives. */
  uFlash: { value: 0 },
  uRainbow: { value: 0 },
  /** 1 while a target lies over her: she steps back into the shade, so that it stands out. */
  uShaded: { value: 0 },
};

const VERT = /* glsl */ `
  #ifdef USE_RING_COLOR
    attribute vec3 ringColor;
  #endif
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vTint;
  void main() {
    vTint = vec3(1.0);
    #ifdef USE_RING_COLOR
      vTint = ringColor;
    #endif
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uColor, uShade, uRimA, uRimB, uKey, uAmbient;
  uniform float uTime, uSoft, uGloss, uIri, uGlow, uFlash, uReflect, uRainbow, uShaded;
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vTint;
  vec3 hue(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vP);
    if (uReflect < 0.5 && !gl_FrontFacing) N = -N;
    vec3 L = normalize(vec3(-0.35, 0.75, 0.75));
    float d = dot(N, L);
    float band = mix(smoothstep(-0.02, 0.07, d) * 0.66 + smoothstep(0.52, 0.6, d) * 0.34, 0.35 + 0.65 * smoothstep(-0.45, 0.35, d), uSoft);
    vec3 base = uColor * vTint;
    vec3 col = mix(base * uShade * uAmbient * 1.7, base * uKey, band);
    float nv = clamp(dot(N, V), 0.0, 1.0);
    if (uIri > 0.0) {
      // Holographic foil: silver, sky blue, violet and pink bands that slide with the angle.
      float f = fract(nv * 0.85 + N.y * 0.4 + N.x * 0.3 + vP.y * 0.5 + uTime * 0.05) * 4.0;
      vec3 film = mix(vec3(0.78, 0.9, 1.0), vec3(0.24, 0.66, 1.0), smoothstep(0.0, 1.0, f));
      film = mix(film, vec3(0.5, 0.36, 0.98), smoothstep(1.0, 2.0, f));
      film = mix(film, vec3(1.0, 0.5, 0.86), smoothstep(2.0, 3.0, f));
      film = mix(film, vec3(0.78, 0.9, 1.0), smoothstep(3.0, 4.0, f));
      col = mix(col, film * vTint * (0.34 + 0.62 * band), uIri);
      col += pow(max(0.0, dot(reflect(-L, N), V)), 18.0) * 0.75;
    }
    if (uGloss > 0.0) {
      float s = pow(max(0.0, dot(reflect(-L, N), V)), 26.0);
      col += smoothstep(0.25, 0.4, s) * uGloss;
    }
    float rim = smoothstep(0.55, 0.95, 1.0 - nv);
    vec3 side = mix(uRimA, uRimB, smoothstep(-0.5, 0.5, N.x));
    side = mix(side, hue(vP.y * 0.8 - uTime * 0.6), uRainbow);
    col += side * rim * (0.62 + uFlash * 1.1);
    col += side * uFlash * 0.12;
    col = mix(col, base * 1.35, uGlow);
    if (uReflect > 0.5) {
      float fade = smoothstep(-0.95, 0.0, vP.y);
      col *= fade * fade * 0.85;
    }
    col = mix(col, mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 0.85, 1.2), col, 0.6) * 0.3, uShaded);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

export interface ToonOptions {
  color: THREE.ColorRepresentation;
  shade?: THREE.ColorRepresentation;
  gloss?: number;
  iridescent?: number;
  glow?: number;
  ringColors?: boolean;
  double?: boolean;
  /** 0 = hard cel shading, 1 = soft (skin). */
  soft?: number;
}

export function toon(o: ToonOptions, reflect = false) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: o.ringColors ? { USE_RING_COLOR: '' } : {},
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ...look,
      uColor: { value: new THREE.Color(o.color) },
      uShade: { value: new THREE.Color(o.shade ?? '#b9b0ff') },
      uSoft: { value: o.soft ?? 0 },
      uGloss: { value: o.gloss ?? 0 },
      uIri: { value: o.iridescent ?? 0 },
      uGlow: { value: o.glow ?? 0 },
      uReflect: { value: reflect ? 1 : 0 },
    },
  });
}

/** Dark contour drawn by inflating the back faces of a mesh. */
export const outline = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { uWidth: { value: 0.0062 }, uInk: { value: new THREE.Color('#170a35') } },
  vertexShader: /* glsl */ `
    uniform float uWidth;
    void main() {
      vec3 n = normalize(mat3(modelMatrix) * normal);
      vec4 w = modelMatrix * vec4(position, 1.0);
      w.xyz += n * uWidth;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uInk;
    void main() {
      gl_FragColor = vec4(uInk, 1.0);
      #include <colorspace_fragment>
    }`,
});
