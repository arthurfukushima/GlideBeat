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
};

/** The colours of a piece players can dye, shared by all its materials. */
export type Dye = Record<'uMain' | 'uDark' | 'uLine' | 'uAccent' | 'uInk', { value: THREE.Color }>;
export const newDye = (): Dye => ({ uMain: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uLine: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uInk: { value: look.uInk.value.clone() } });
/** The tones of her hair, shared by everything that has its colour. */
export const HAIR_TONES = {
  main: 'uMain', end: 'uEnd', low: 'uLow', under: 'uUnder', dark: 'uDark', line: 'uLine', faint: 'uFaint', shine: 'uShine', ink: 'uInk',
} as const;
export type HairTone = keyof typeof HAIR_TONES;
export type HairDye = Record<(typeof HAIR_TONES)[HairTone], { value: THREE.Color }>;
export const newHairDye = () => Object.fromEntries(Object.values(HAIR_TONES).map((u) => [u, { value: new THREE.Color() }])) as HairDye;
/** Contour of the clothes, darker than hers. */
const CLOTH_INK = new THREE.Color('#2b1a16');

/** Under a skirt the top of a lifted leg is this much thinner, in metres, growing between two heights at rest: folded against her belly it leaves no room for cloth.
 *  `behind`: when a leg is too fast for the cloth, it goes through it for a few pictures. Until the cloth has caught up, the leg is drawn as if it were this much further
 *  from the camera, which hides that. `x`: how far beside the middle of her the bone of a leg is. */
export const TUCK = { by: 0.013, behind: 0.08, from: 0.587, to: 0.688, x: 0.082 };

const SKIN = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  #ifdef TUCKED
    uniform vec2 uTuck;
    float behind(vec4 w) {
      vec4 far = projectionMatrix * (viewMatrix * w - vec4(0.0, 0.0, uTuck.y, 0.0));
      return far.z / far.w;
    }
  #endif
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
    #ifdef TUCKED
      vec3 inward = vec3(sign(position.x) * ${TUCK.x} - position.x, 0.0, -position.z);
      at += normalize(mat3(skinMatrix) * inward) * uTuck.x * swung * smoothstep(${TUCK.from}, ${TUCK.to}, position.y);
    #endif
  }
  void place(out vec3 at, out vec3 n) {
    float swung;
    place(at, n, swung);
  }`;

const VERT = /* glsl */ `
  ${SKIN}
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
  #if defined(SKIRT) || defined(ARMPITS)
    varying vec3 vRest;
  #endif
  #ifdef SPREADS
    uniform vec2 uArms;
  #endif
  #ifdef TUCKED
    varying float vUnder;
  #endif
  void main() {
    vec3 at, n;
    place(at, n);
    vTint = color;
    #ifdef TUCKED
      vUnder = step(0.0001, uTuck.x) * smoothstep(${TUCK.from}, ${TUCK.to}, position.y);
    #endif
    #ifdef SPREADS
      // Ink that isn't part of the print is the crease behind an arm that hangs. It goes when the arm does.
      at -= n * 0.03 * color.b * (position.x < 0.0 ? uArms.x : uArms.y);
    #endif
    #ifdef PRINT
      vUv = uv;
    #endif
    #if defined(SKIRT) || defined(ARMPITS)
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
    #ifdef TUCKED
      if (uTuck.y > 0.0) gl_Position.z = behind(w) * gl_Position.w;
    #endif
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uShade, uRimA, uRimB, uKey;
  uniform float uTime, uEdge, uFlash, uReflect, uRainbow, uStage, uFlat;
  #ifdef DYED
    uniform vec3 uMain, uDark, uLine, uInk, uAccent;
  #endif
  #ifdef PRINT
    uniform sampler2D uPrint;
    varying vec2 vUv;
  #endif
  #if defined(SKIRT) || defined(ARMPITS)
    uniform float uSkirt;
    varying vec3 vRest;
  #endif
  #ifdef SKIRT
    uniform vec2 uBare;
  #endif
  #ifdef HAIR
    uniform vec3 uMain, uEnd, uLow, uUnder, uDark, uLine, uFaint, uShine, uInk;
  #endif
  #ifdef TUCKED
    varying float vUnder;
  #endif
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vTint;
  vec3 hue(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vP);
    // Drawn shapes seen edge-on would only leave ragged bits.
    if (uFlat > 0.5 && uReflect < 0.5 && abs(dot(N, V)) < 0.25) discard;
    #ifdef TUCKED
      // They are drawn a little nearer than they are, so under a skirt they would come through it.
      if (uFlat > 0.5 && vUnder > 0.5) discard;
    #endif
    // Lit from beside the camera, as every view on the sheet is, in two flat tones.
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), V));
    #ifdef DYED
      // The sheet shades the clothes on both sides alike.
      right *= 0.0;
    #endif
    vec3 L = normalize(V * 0.85 - right * 0.22 + vec3(0.0, uReflect > 0.5 ? -0.5 : 0.5, 0.0));
    float light = dot(N, L);
    #ifdef ARMPITS
      // Where arm and back meet the skin is creased: next to a dress its shadow would be a few odd corners.
      light += uSkirt * (1.0 - smoothstep(0.03, 0.055, distance(vec3(abs(vRest.x), vRest.yz), vec3(0.106, 1.15, -0.05))));
    #endif
    float lit = max(uFlat, smoothstep(uEdge - 0.035, uEdge + 0.035, light));
    #ifdef SKIRT
      // Her legs are in its shadow down to the knees, a little further behind. It goes by where they are at rest, so it keeps its edge as they bend,
      // and draws back with the skirt from a knee above her hips.
      float end = 0.4345 + 0.12 * vRest.z + 0.42 * (vRest.x < 0.0 ? uBare.x : uBare.y), soft = fwidth(vRest.y);
      lit *= 1.0 - uSkirt * smoothstep(end - soft, end + soft, vRest.y);
    #endif
    #ifdef DYED
      // The colour channels say what a point is: a line, drawn shadow, contour, or none of these.
      vec3 plain = uMain, dark = uDark;
      float shadow = max(vTint.g, 1.0 - lit), line = vTint.r;
      #ifdef ACCENT
        plain = uAccent;
      #elif defined(PRINT)
        // Close up, edges stay as sharp as the screen allows; from afar the smaller versions of the picture blend them.
        // Blue holds two things: half of it is a line, all of it ink.
        vec4 print = texture2D(uPrint, vUv).rgbb * vec4(1.0, 1.0, 2.0, 2.0) - vec4(0.0, 0.0, 0.0, 1.0);
        vec2 at = vUv * vec2(textureSize(uPrint, 0));
        print = clamp((print - 0.5) * max(1.0, 1.0 / max(length(dFdx(at)), length(dFdy(at)))) + 0.5, 0.0, 1.0);
        plain = mix(uMain, uAccent, print.r);
        shadow = max(shadow, print.g);
        line = max(line, print.b);
      #endif
      #if defined(ACCENT) || defined(PRINT)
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
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

export interface ToonOptions {
  /** Multiplied in where the shape turns away from the light. */
  shade?: THREE.ColorRepresentation;
  /** Where the shadow starts: -1 is never, 1 is everywhere. */
  edge?: number;
  /** Drawn lines and highlights: one tone, and pulled towards the camera so they never sink into the surface. */
  flat?: boolean;
  /** Colours for a mesh whose vertex colours say what a point is (see build.py). */
  dye?: Dye;
  /** Flowers, shadows and lines on it (print.ts). The flowers have the dye's fourth colour. */
  print?: THREE.Texture;
  /** All of it has the dye's fourth colour. */
  accent?: boolean;
  /** Dyed, but inked in the brown of her own contour, as on the sheet of the sundress, or in the ink its colour brings along. */
  brown?: boolean;
  /** A dress whose skirt has bones of its own (cloth.ts): how far each arm is lifted, from 0 to 1. */
  arms?: { value: THREE.Vector2 };
  /** Legs and what covers them: 1 while she wears a skirt, which throws a shadow on them. */
  skirt?: { value: number };
  /** With it: the share of the skirt that has slid back from each leg. */
  bare?: { value: THREE.Vector2 };
  /** What a skirt covers: TUCK while she wears one. */
  tuck?: { value: THREE.Vector2 };
  /** Skin of the upper body: 1 while she wears a dress, which leaves her armpits bare. */
  armpits?: { value: number };
  /** The same for hair. `soft`: its shadows are gradients, as on the first model sheet; `crisp`: with an edge, as on the hair sheet. */
  hair?: { dye: HairDye; as: 'soft' | 'crisp' | 'lines' };
  /** Skin with a hairline: its first texture coordinate says how much of it is hair. */
  scalp?: HairDye;
}

/** Two-tone shading for skinned meshes with vertex colours. */
export function toon(o: ToonOptions, reflect = false) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    polygonOffset: !!o.flat,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    defines: { ...(o.dye && { DYED: '' }), ...(o.print && { PRINT: '' }), ...(o.accent && { ACCENT: '' }), ...(o.hair && { HAIR: { soft: 0, crisp: 1, lines: 2 }[o.hair.as] }), ...(o.scalp && { SCALP: '' }), ...(o.skirt && { SKIRT: '' }), ...(o.armpits && { ARMPITS: '' }), ...(o.arms && { SPREADS: '' }), ...(o.tuck && { TUCKED: '' }) },
    uniforms: {
      ...look,
      ...o.dye, ...(o.dye && !o.brown && { uInk: { value: CLOTH_INK } }),
      ...(o.print && { uPrint: { value: o.print } }),
      ...(o.arms && { uArms: o.arms }), ...(o.bare && { uBare: o.bare }), ...(o.tuck && { uTuck: o.tuck }),
      ...((o.skirt ?? o.armpits) && { uSkirt: o.skirt ?? o.armpits }),
      ...o.hair?.dye, ...o.scalp,
      uShade: { value: new THREE.Color(o.shade ?? '#d8c3c4') },
      uEdge: { value: o.edge ?? 0 },
      uFlat: { value: o.flat ? 1 : 0 },
      uReflect: { value: reflect ? 1 : 0 },
    },
  });
}

const isHair = (x: unknown): x is HairDye => typeof x === 'object' && x !== null && 'uUnder' in x;
const isDye = (x: unknown): x is Dye => typeof x === 'object' && x !== null && 'uDark' in x && !isHair(x);

/** Brown contour drawn by inflating the back faces of a mesh. The colour's fourth channel says how much of it a point gets.
 *  Faces turned further away than `from` (0 edge-on, 1 fully) are no contour but the inner side of cloth or flying hair, and get
 *  the colour `inside`, or a dye's shadow. Hair brings its own ink. The rounder and thinner a shape, the further round its contour reaches.
 *  `cloth`: drawn in the darker ink of the clothes.
 *  `hair`: where a strand swings out, neighbouring normals drift apart, so there the surface itself decides as well.
 *  `tuck`: as in ToonOptions.
 *  `skirt`: cloth whose colour says so (LINED in build.py) has an inner side of its own. Pulled askew, the contour would come out in front of it. */
export const outline = (inside: THREE.ColorRepresentation | Dye | HairDye, from: number, hair = false, cloth = isDye(inside), skirt = false, tuck?: { value: THREE.Vector2 }) => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  defines: { ...(skirt && { SPREADS: '' }), ...(tuck && { TUCKED: '' }) },
  uniforms: { ...look, ...(tuck && { uTuck: tuck }), ...(cloth && { uInk: { value: CLOTH_INK } }), ...(!cloth && (isHair(inside) || isDye(inside)) && { uInk: inside.uInk }), uInside: isHair(inside) ? inside.uUnder : isDye(inside) ? inside.uDark : { value: new THREE.Color(inside) }, uFrom: { value: from }, uHair: { value: hair ? 1 : 0 }, uSkirt: { value: skirt ? 1 : 0 } },
  vertexShader: /* glsl */ `
    ${SKIN}
    attribute vec4 color;
    uniform float uWidth;
    uniform float uHair, uSkirt;
    varying float vLined;
    varying float vAway;
    varying float vSwung;
    varying vec3 vP;
    void main() {
      vec3 at, n;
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
      #ifdef TUCKED
        if (uTuck.y > 0.0) gl_Position.z = behind(w) * gl_Position.w;
      #endif
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uInk, uInside, uKey;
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
      gl_FragColor = vec4(mix(uInk, uInside * uKey, smoothstep(uFrom - 0.03, uFrom + 0.03, away)), 1.0);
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
      uniform sampler2D uMap;
      uniform vec3 uKey;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.004) discard;
        vec3 c = t.rgb / t.a;
        c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
        gl_FragColor = vec4(c * uKey, t.a);
        #include <colorspace_fragment>
      }`,
  });
}
