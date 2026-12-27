import * as THREE from 'three';

/** Uniforms shared by every character material, driven by the stage lighting. */
export const look = {
  uTime: { value: 0 },
  uRimA: { value: new THREE.Color('#58e6ff') },
  uRimB: { value: new THREE.Color('#ff7ccd') },
  /** Tint of the light on the dancer. She keeps the sheet's colours, so it stays close to white. */
  uKey: { value: new THREE.Color('#ffffff') },
  /** How much the stage lights show on her edges. */
  uStage: { value: 1 },
  /** Short glow pulse when an energy orb arrives. */
  uFlash: { value: 0 },
  uRainbow: { value: 0 },
  /** Contour width in metres. */
  uWidth: { value: 0.0036 },
  uInk: { value: new THREE.Color('#4d2b20') },
  /** 1 while a target lies over her in a street fight. */
  uShaded: { value: 0 },
};

/** She steps back into the shade, so that a target that lies over her stands out. */
const SHADED = /* glsl */ `
  uniform float uShaded;
  vec3 shaded(vec3 c) { return mix(c, mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 0.85, 1.2), c, 0.6) * 0.3, uShaded); }`;

type Tone = { value: THREE.Color };
/** The colours of a piece players can dye. */
export type Dye = Record<'uMain' | 'uDark' | 'uLine' | 'uAccent' | 'uInk', Tone>;
export const newDye = (): Dye => ({ uMain: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uLine: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uInk: { value: look.uInk.value.clone() } });
/** The colours one of its meshes is drawn in, and the inner side of its outline. */
export type Tones = Dye & Record<'uInside', Tone>;
export const newTones = (): Tones => ({ ...newDye(), uInside: { value: new THREE.Color() } });
export interface Dyeing {
  /** All of it has the dye's fourth colour. `like`: a shade of the first, and so are its shadows. `own`: another colour, with shadows of its own.
   *  `shine`: light on leather instead, a little brighter than the first colour. */
  accent?: 'like' | 'own' | 'shine';
  /** Inked in the brown of her own contour, as on the sheet of the sundress, or in the ink its colour brings along. */
  brown?: boolean;
}
/** Works out the tones of a mesh from the colours of its piece. */
export function dyeMesh(to: Tones, dye: Dye, { accent, brown }: Dyeing) {
  for (const k of ['uMain', 'uDark', 'uLine', 'uAccent'] as const) to[k].value.copy(dye[k].value);
  to.uInside.value.copy(dye.uDark.value);
  to.uInk.value.copy(brown ? dye.uInk.value : CLOTH_INK);
  const main = to.uMain.value, dark = to.uDark.value, own = dye.uAccent.value;
  if (accent === 'like') for (const c of ['r', 'g', 'b'] as const) dark[c] = THREE.MathUtils.lerp((own[c] * dark[c]) / Math.max(main[c], 0.01), dark[c], 0.25);
  if (accent === 'own') dark.copy(own).multiplyScalar(0.6);
  if (accent === 'shine') main.lerp(SHINE, 0.14);
  else if (accent) main.copy(own);
}
/** The tones of her hair, shared by everything that has its colour. */
export const HAIR_TONES = {
  main: 'uMain', end: 'uEnd', low: 'uLow', under: 'uUnder', dark: 'uDark', line: 'uLine', faint: 'uFaint', shine: 'uShine', ink: 'uInk',
} as const;
export type HairTone = keyof typeof HAIR_TONES;
export type HairDye = Record<(typeof HAIR_TONES)[HairTone], { value: THREE.Color }>;
export const newHairDye = () => Object.fromEntries(Object.values(HAIR_TONES).map((u) => [u, { value: new THREE.Color() }])) as HairDye;
/** Contour of the clothes, darker than hers. */
export const CLOTH_INK = new THREE.Color('#2b1a16');
const SHINE = new THREE.Color().setRGB(1, 0.8, 0.55);

/** Height as modelled from which on up a dress always covers her. */
export const COVERED = 0.8;

/** Several meshes drawn as one (joined.ts): each point says which of them it belongs to, and what differs between them comes from lists. */
const PART = /* glsl */ `
  #ifdef PARTS
    attribute float part;
    flat varying int vPart;
  #endif`;

const SKIN = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  /** swung: 0 where the bones hang as modelled, 1 from about 45 degrees away. */
  void place(out vec3 at, out vec3 n, out float swung) {
    vec3 transformed = position;
    vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #ifdef SPREADS
      // The bones of a skirt also press its folds flat, and what is flat faces up.
      mat3 m = mat3(skinMatrix);
      objectNormal = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])) * normal;
    #endif
    #include <skinning_vertex>
    at = transformed;
    n = objectNormal;
    swung = smoothstep(0.08, 0.3, 1.0 - skinMatrix[1][1]);
  }
  void place(out vec3 at, out vec3 n) {
    float swung;
    place(at, n, swung);
  }`;

const VERT = /* glsl */ `
  ${SKIN}
  ${PART}
  attribute vec3 color;
  #ifdef SCALP
    uniform vec3 uUnder;
  #endif
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vTint;
  #ifdef PRINT
    varying vec2 vUv;
  #endif
  #ifdef BODY
    varying vec3 vRest;
  #endif
  #ifdef SPREADS
    uniform vec2 uArms;
  #endif
  #ifdef OVER
    centroid varying vec2 vDepth;
  #endif
  void main() {
    vec3 at, n;
    place(at, n);
    vTint = color;
    #ifdef PARTS
      vPart = int(part);
    #endif
    #ifdef SPREADS
      // Ink that isn't part of the print is the crease behind an arm that hangs. It goes when the arm does.
      at -= n * 0.03 * color.b * (position.x < 0.0 ? uArms.x : uArms.y);
    #endif
    #ifdef PRINT
      vUv = uv;
    #endif
    #ifdef BODY
      vRest = position;
    #endif
    #ifdef SCALP
      // How much hair there is on the skin.
      vTint = mix(vTint, uUnder, uv.x);
    #endif
    vec4 w = modelMatrix * vec4(at, 1.0);
    vP = w.xyz;
    vN = mat3(modelMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * w;
    #ifdef OVER
      vDepth = gl_Position.zw;
    #endif
  }`;

const FRAG = /* glsl */ `
  ${SHADED}
  uniform vec3 uRimA, uRimB, uKey;
  uniform float uTime, uFlash, uReflect, uRainbow, uStage, uFlat;
  #ifdef PARTS
    flat varying int vPart;
    uniform vec3 uShades[PARTS], uMains[PARTS], uDarks[PARTS], uLines[PARTS], uInks[PARTS];
    uniform float uEdges[PARTS], uLegs[PARTS];
    #define uShade uShades[vPart]
    #define uEdge uEdges[vPart]
    #define uMain uMains[vPart]
    #define uDark uDarks[vPart]
    #define uLine uLines[vPart]
    #define uInk uInks[vPart]
  #else
    uniform vec3 uShade;
    uniform float uEdge;
    #if defined(DYED) || defined(HAIR)
      uniform vec3 uMain, uDark, uLine, uInk;
    #endif
  #endif
  #ifdef PRINT
    uniform sampler2D uPrint;
    uniform vec3 uAccent;
    varying vec2 vUv;
  #endif
  #ifdef BODY
    uniform float uSkirt, uArmpits;
    varying vec3 vRest;
  #endif
  #ifdef HAIR
    uniform vec3 uEnd, uLow, uUnder, uFaint, uShine;
  #endif
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vTint;
  #ifdef OVER
    centroid varying vec2 vDepth;
  #endif
  vec3 hue(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vP);
    // Drawn shapes seen edge-on would only leave ragged bits.
    if (uFlat > 0.5 && uReflect < 0.5 && abs(dot(N, V)) < 0.25) discard;
    #ifdef BODY
      // Under a dress nobody sees the top of her shorts, and folded over they would come through it. So would lines, which are drawn a little nearer than they are.
      float skirt = uSkirt * uLegs[vPart];
      if (skirt > 0.5 && vRest.y > (uFlat > 0.5 ? 0.64 : ${COVERED.toFixed(3)})) discard;
    #endif
    // Lit from beside the camera, as every view on the sheet is, in two flat tones.
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), V));
    #ifdef DYED
      // The sheet shades the clothes on both sides alike.
      right *= 0.0;
    #endif
    vec3 L = normalize(V * 0.85 - right * 0.22 + vec3(0.0, uReflect > 0.5 ? -0.5 : 0.5, 0.0));
    float light = dot(N, L);
    #ifdef BODY
      // Where arm and back meet the skin is creased: next to a dress its shadow would be a few odd corners.
      light += uArmpits * (1.0 - smoothstep(0.03, 0.055, distance(vec3(abs(vRest.x), vRest.yz), vec3(0.106, 1.15, -0.05))));
    #endif
    float lit = max(uFlat, smoothstep(uEdge - 0.035, uEdge + 0.035, light));
    #ifdef BODY
      // Her legs are in its shadow down to the knees, a little further behind. It goes by where they are at rest, so it keeps its edge as they bend.
      float end = 0.4345 + 0.12 * vRest.z, soft = fwidth(vRest.y);
      lit *= 1.0 - (1.0 - uFlat) * skirt * smoothstep(end - soft, end + soft, vRest.y);
    #endif
    #ifdef DYED
      // The colour channels say what a point is: a line, drawn shadow, contour, or none of these.
      vec3 plain = uMain, dark = uDark;
      float shadow = max(vTint.g, 1.0 - lit), line = vTint.r;
      #ifdef PRINT
        // Close up, edges stay as sharp as the screen allows; from afar the smaller versions of the picture blend them.
        // Blue holds two things: half of it is a line, all of it ink.
        vec4 print = texture2D(uPrint, vUv).rgbb * vec4(1.0, 1.0, 2.0, 2.0) - vec4(0.0, 0.0, 0.0, 1.0);
        vec2 at = vUv * vec2(textureSize(uPrint, 0));
        print = clamp((print - 0.5) * max(1.0, 1.0 / max(length(dFdx(at)), length(dFdy(at)))) + 0.5, 0.0, 1.0);
        plain = mix(uMain, uAccent, print.r);
        shadow = max(shadow, print.g);
        line = max(line, print.b);
        dark = mix(plain * uDark / max(uMain, vec3(0.01)), uDark, 0.25);
      #endif
      vec3 col = mix(plain, dark, shadow);
      col = mix(col, uLine, line);
      #ifdef PRINT
        col = mix(col, uInk, print.a);
      #endif
      col = mix(col, uInk, vTint.b) * uKey;
    #elif defined(HAIR)
      // The channels say what a point is; what is left of 1 is the first tone.
      float rest = 1.0 - vTint.r - vTint.g - vTint.b;
      #if HAIR == 2
        vec3 col = (uInk * rest + uLine * vTint.r + uFaint * vTint.g + uShine * vTint.b) * uKey;
      #elif HAIR == 1
        // Crisp shadows: the second channel is a field with their edge half way up.
        float soft = max(fwidth(vTint.g), 0.02);
        float dark = max(smoothstep(0.5 - soft, 0.5 + soft, vTint.g), 1.0 - lit);
        vec3 col = mix(mix(mix(uMain, uEnd, vTint.r), uDark, dark), uUnder, vTint.b) * uKey;
      #else
        vec3 col = (uMain * rest + uEnd * vTint.r + uLow * vTint.g + uUnder * vTint.b) * mix(uShade, vec3(1.0), lit) * uKey;
      #endif
    #else
      vec3 col = vTint * mix(uShade, vec3(1.0), lit) * uKey;
    #endif
    float rim = smoothstep(0.62, 0.96, 1.0 - clamp(dot(N, V), 0.0, 1.0)) * (1.0 - uFlat);
    // Skin stretched at a raised arm keeps odd normals; the surface itself tells whether this really is an edge.
    float facing = abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), V));
    #ifdef DYED
      // Cloth stretches more, and a deep bend brings its undersides up.
      rim *= 0.75 * (1.0 - smoothstep(0.25, 0.45, facing)) * smoothstep(-0.35, -0.05, N.y);
    #else
      rim *= 1.0 - smoothstep(0.4, 0.7, facing);
    #endif
    vec3 side = mix(mix(uRimA, uRimB, smoothstep(-0.5, 0.5, N.x)), hue(vP.y * 0.8 - uTime * 0.6), uRainbow);
    col += side * rim * uStage * (0.16 + uFlash * 0.7 + uRainbow * 0.3);
    col += side * uFlash * uStage * 0.08;
    if (uReflect > 0.5) {
      float fade = smoothstep(-0.95, 0.0, vP.y);
      col *= fade * fade * 0.8;
    }
    #ifdef OVER
      // What polygonOffset does for the drawn shapes. It has no limit, and would pull what is seen edge-on right through her.
      // For the same reason the depth is that of a place on the face itself, which the middle of the pixel needn't be.
      float turned = abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), V));
      gl_FragDepth = 0.5 + 0.5 * vDepth.x / vDepth.y - max(abs(dFdx(gl_FragCoord.z)), abs(dFdy(gl_FragCoord.z))) * min(1.0, turned / 0.25) - 2e-7;
    #endif
    gl_FragColor = vec4(shaded(col), 1.0);
    #include <colorspace_fragment>
  }`;

export interface ToonOptions {
  /** Multiplied in where the shape turns away from the light. */
  shade?: THREE.ColorRepresentation;
  /** Where the shadow starts: -1 is never, 1 is everywhere. */
  edge?: number;
  /** Drawn lines and highlights: one tone, and pulled towards the camera so they never sink into the surface. */
  flat?: boolean;
  /** Lies on clothes with drawn shapes, and is pulled as far as they are: further the smaller she is on the screen, where they would cover it otherwise. */
  over?: boolean;
  /** Colours for a mesh whose vertex colours say what a point is (see build.py). */
  dye?: Tones;
  /** Flowers, shadows and lines on it (print.ts). The flowers have the dye's fourth colour. */
  print?: THREE.Texture;
  /** A dress whose skirt has bones of its own (cloth.ts): how far each arm is lifted, from 0 to 1. */
  arms?: { value: THREE.Vector2 };
  /** Legs and what covers them: a skirt throws its shadow on them. Only for joined meshes. */
  legs?: boolean;
  /** The same for hair. `soft`: its shadows are gradients, as on the first model sheet; `crisp`: with an edge, as on the hair sheet. */
  hair?: { dye: HairDye; as: 'soft' | 'crisp' | 'lines' };
  /** Skin with a hairline: its first texture coordinate says how much of it is hair. */
  scalp?: HairDye;
}

type Values = Record<string, THREE.IUniform>;
const shaded = (defines: Record<string, unknown>, uniforms: Values, flat = false, reflect = false) => new THREE.ShaderMaterial({
  vertexShader: VERT,
  fragmentShader: FRAG,
  polygonOffset: flat,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -2,
  defines,
  uniforms: { ...look, ...uniforms, uFlat: { value: flat ? 1 : 0 }, uReflect: { value: reflect ? 1 : 0 } },
});
const shade = (o: ToonOptions) => new THREE.Color(o.shade ?? '#d8c3c4');

/** Two-tone shading for skinned meshes with vertex colours. */
export const toon = (o: ToonOptions, reflect = false) => shaded(
  { ...(o.dye && { DYED: '' }), ...(o.print && { PRINT: '' }), ...(o.over && { OVER: '' }), ...(o.hair && { HAIR: { soft: 0, crisp: 1, lines: 2 }[o.hair.as] }), ...(o.scalp && { SCALP: '' }), ...(o.arms && { SPREADS: '' }) },
  { ...o.dye, ...(o.print && { uPrint: { value: o.print } }), ...(o.arms && { uArms: o.arms }), ...o.hair?.dye, ...o.scalp, uShade: { value: shade(o) }, uEdge: { value: o.edge ?? 0 } },
  o.flat, reflect,
);

/** What her body has to know about her clothes. uSkirt: 1 while she wears one. uArmpits: the same for whatever leaves her armpits bare. */
export type Worn = Record<'uSkirt' | 'uArmpits', { value: number }>;
/** The same for meshes drawn as one: either all of them are flat or none, and all dyed or none. */
export function toons(parts: ToonOptions[], worn: Worn, reflect = false) {
  const each = <T>(f: (o: ToonOptions) => T) => ({ value: parts.map(f) }), tones = (k: keyof Tones) => each((o) => o.dye![k].value), dyed = !!parts[0].dye;
  return shaded(
    { PARTS: parts.length, ...(dyed ? { DYED: '' } : { BODY: '' }) },
    { uEdges: each((o) => o.edge ?? 0), ...(dyed ? { uMains: tones('uMain'), uDarks: tones('uDark'), uLines: tones('uLine'), uInks: tones('uInk') } : { ...worn, uShades: each(shade), uLegs: each((o) => (o.legs ? 1 : 0)) }) },
    parts[0].flat, reflect,
  );
}

export interface Contour {
  /** Faces turned further away than `from` (0 edge-on, 1 fully) are no contour but the inner side of cloth or flying hair, and get the colour `inside`. The rounder and thinner a shape, the further round its contour reaches. */
  inside: Tone;
  from?: number;
  /** The colour of the line. Without one it is the brown of her own. */
  ink?: Tone;
  /** Where a strand swings out, neighbouring normals drift apart, so there the surface itself decides as well. */
  hair?: boolean;
  /** Cloth whose colour says so (LINED in build.py) has an inner side of its own. Pulled askew, the contour would come out in front of it. */
  skirt?: boolean;
}
/** Contour drawn by inflating the back faces of a mesh. The colour's fourth channel says how much of it a point gets. */
export const outline = ({ inside, from = 0.7, ink = look.uInk, hair, skirt }: Contour) => contour(skirt ? { SPREADS: '' } : {}, { uInk: ink, uInside: inside, uFrom: { value: from }, uHair: { value: hair ? 1 : 0 }, uSkirt: { value: skirt ? 1 : 0 } });
/** The same for meshes drawn as one. None of them is hair or a skirt. */
export const outlines = (parts: Contour[]) => contour({ PARTS: parts.length }, { uInks: { value: parts.map((o) => (o.ink ?? look.uInk).value) }, uInsides: { value: parts.map((o) => o.inside.value) }, uFrom: { value: 0.7 }, uHair: { value: 0 }, uSkirt: { value: 0 } });

const contour = (defines: Record<string, unknown>, uniforms: Values) => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  defines,
  uniforms: { ...look, ...uniforms },
  vertexShader: /* glsl */ `
    ${SKIN}
    ${PART}
    attribute vec4 color;
    uniform float uWidth;
    uniform float uHair, uSkirt;
    varying float vLined;
    varying float vAway;
    varying float vSwung;
    varying vec3 vP;
    void main() {
      vec3 at, n;
      #ifdef PARTS
        vPart = int(part);
      #endif
      place(at, n, vSwung);
      vec4 w = modelMatrix * vec4(at, 1.0);
      vec3 N = normalize(mat3(modelMatrix) * n);
      float facing = dot(N, normalize(cameraPosition - w.xyz));
      vAway = -facing;
      // Only the rim: what faces the camera would show as stray ink.
      float rim = 1.0 - smoothstep(0.3, 0.65, facing);
      w.xyz += N * uWidth * color.a * rim;
      vLined = uSkirt * step(0.002, color.g) * step(color.g, 0.01);
      // Bones that turned different ways shorten the normal between them.
      w.xyz += normalize(w.xyz - cameraPosition) * 0.01 * vLined * max(vSwung, smoothstep(0.02, 0.15, 1.0 - length(n)));
      vSwung *= uHair;
      vP = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    ${SHADED}
    uniform vec3 uKey;
    #ifdef PARTS
      flat varying int vPart;
      uniform vec3 uInks[PARTS], uInsides[PARTS];
      #define uInk uInks[vPart]
      #define uInside uInsides[vPart]
    #else
      uniform vec3 uInk, uInside;
    #endif
    uniform float uFrom;
    varying float vAway;
    varying float vSwung;
    varying float vLined;
    varying vec3 vP;
    void main() {
      float flatness = abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), normalize(cameraPosition - vP)));
      if (vLined > 0.99 && flatness > 0.3) discard;
      float away = max(vAway, flatness * vSwung);
      // Where its inner side begins, close to her lap.
      if (vLined > 0.01 && flatness > 0.5) away = 1.0;
      gl_FragColor = vec4(shaded(mix(uInk, uInside * uKey, smoothstep(uFrom - 0.03, uFrom + 0.03, away))), 1.0);
      #include <colorspace_fragment>
    }`,
});

/** The drawn face, lit like the skin around it. */
export function faceMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: { ...look, uMap: { value: map } },
    vertexShader: /* glsl */ `
      ${SKIN}
      varying vec2 vUv;
      void main() {
        vec3 at, n;
        place(at, n);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SHADED}
      uniform sampler2D uMap;
      uniform vec3 uKey;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.004) discard;
        vec3 c = t.rgb / t.a;
        c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
        gl_FragColor = vec4(shaded(c * uKey), t.a);
        #include <colorspace_fragment>
      }`,
  });
}
