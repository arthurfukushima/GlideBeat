// The dancer without a browser and without pictures, for tests and checks that only ask where things are.
// Has to be loaded by vite (`ssrLoadModule`) or vitest, which know the addresses of her files.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Dancer } from '../../src/dancer/dancer.ts';
import { COVERED } from '../../src/dancer/materials.ts';
import { type DancerFile, unpack } from '../../src/dancer/model.ts';
import { POUCH } from '../../src/dancer/pouches.ts';
import { defaultOutfit, hairOf, type Outfit, shown, visible } from '../../src/dancer/wardrobe.ts';

// Her face and the print of a dress are painted at run time. Nobody sees them here.
const nothing: unknown = new Proxy(() => nothing, { get: () => nothing, set: () => true });
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => nothing }) };

const files = new Map<string, Promise<DancerFile>>();
function read(name: string) {
  const known = files.get(name);
  if (known) return known;
  const b = readFileSync(fileURLToPath(new URL(`../../src/dancer/${name}.glb`, import.meta.url)));
  const file = new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, '').then(unpack);
  files.set(name, file);
  return file;
}

/** Her in an outfit. `under` is what she wears under a dress. */
export async function dressed(o: { hair?: string; top?: string; dress?: string; under?: string; bottom?: string; shoes?: string; gloves?: string } = {}) {
  const outfit: Outfit = defaultOutfit();
  outfit.hair = o.hair ?? 'bob';
  outfit.under = o.under ?? 'none';
  outfit.worn = { ...outfit.worn, top: o.top ?? 'tee', dress: o.dress ?? 'none', bottom: o.bottom ?? 'pants', shoes: o.shoes ?? 'none', gloves: o.gloves ?? 'none' };
  const { style } = hairOf(outfit);
  const d = new Dancer(await read('dancer'), await read(`hair/${style.id}`), style);
  const clothes = shown(outfit).filter(({ piece }) => piece.file);
  d.wear(outfit, new Map(await Promise.all(clothes.map(async ({ piece: { id } }) => [id, await read(`clothes/${id}`)] as const))));
  return { d, outfit };
}

/** Where the points of a mesh are now, in the world: the same sum the graphics card does. */
export function skinned(d: Dancer, geo: THREE.BufferGeometry, names: string[], out: Float32Array) {
  const { position, skinIndex, skinWeight } = geo.attributes, m = names.map((n) => {
    const b = d.model.bone(n), at = d.model.rest.get(n)!;
    return new THREE.Matrix4().multiplyMatrices(b.matrixWorld, new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)).elements;
  });
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (!w) continue;
      const e = m[skinIndex.getComponent(i, k)];
      a += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
      b += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
      c += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
    }
    out[i * 3] = a; out[i * 3 + 1] = b; out[i * 3 + 2] = c;
  }
  return out;
}

/** Triangles in boxes of space, to find quickly which of them a line crosses. */
class Boxes {
  private readonly size = 0.04;
  private readonly boxes = new Map<number, number[]>();
  private readonly seen: Int32Array;
  private turn = 0;
  private readonly pts: Float32Array;
  private readonly tris: number[];
  constructor(pts: Float32Array, tris: number[]) {
    this.pts = pts;
    this.tris = tris;
    this.seen = new Int32Array(tris.length / 3);
    for (let t = 0; t < tris.length; t += 3) {
      const lo = [9, 9, 9], hi = [-9, -9, -9];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) {
        const v = pts[tris[t + k] * 3 + c];
        lo[c] = Math.min(lo[c], v);
        hi[c] = Math.max(hi[c], v);
      }
      this.each(lo, hi, (key) => { const b = this.boxes.get(key); if (b) b.push(t); else this.boxes.set(key, [t]); });
    }
  }
  private each(lo: ArrayLike<number>, hi: ArrayLike<number>, f: (key: number) => void) {
    const [a, b, c, d, e, g] = [lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]].map((v) => Math.floor(v / this.size) + 512);
    for (let x = a; x <= b; x++) for (let y = c; y <= d; y++) for (let z = e; z <= g; z++) f((x * 1024 + y) * 1024 + z);
  }
  /** Shares of the way from a to b at which it goes through a triangle. */
  cross(a: THREE.Vector3, b: THREE.Vector3): number[] {
    const out: number[] = [], { pts, tris, seen } = this, turn = ++this.turn;
    const parts = Math.max(1, Math.ceil(a.distanceTo(b) / (2 * this.size)));
    const { x: x0, y: y0, z: z0 } = a, wx = b.x - x0, wy = b.y - y0, wz = b.z - z0, box = (v: number) => Math.floor(v / this.size) + 512;
    for (let s = 0; s < parts; s++) {
      const span = (from: number, way: number) => { const p = box(from + (way * s) / parts), q = box(from + (way * (s + 1)) / parts); return p < q ? [p, q] : [q, p]; };
      const [i0, i1] = span(x0, wx), [j0, j1] = span(y0, wy), [k0, k1] = span(z0, wz);
      for (let bx = i0; bx <= i1; bx++) for (let by = j0; by <= j1; by++) for (let bz = k0; bz <= k1; bz++) {
        const list = this.boxes.get((bx * 1024 + by) * 1024 + bz);
        if (list) for (const t of list) {
          if (seen[t / 3] === turn) continue;
          seen[t / 3] = turn;
          const i = tris[t] * 3, j = tris[t + 1] * 3, k = tris[t + 2] * 3;
          const ux = pts[j] - pts[i], uy = pts[j + 1] - pts[i + 1], uz = pts[j + 2] - pts[i + 2], vx = pts[k] - pts[i], vy = pts[k + 1] - pts[i + 1], vz = pts[k + 2] - pts[i + 2];
          const hx = wy * vz - wz * vy, hy = wz * vx - wx * vz, hz = wx * vy - wy * vx, det = ux * hx + uy * hy + uz * hz;
          if (Math.abs(det) < 1e-14) continue;
          const sx = x0 - pts[i], sy = y0 - pts[i + 1], sz = z0 - pts[i + 2], u = (sx * hx + sy * hy + sz * hz) / det;
          if (u < 0 || u > 1) continue;
          const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (wx * qx + wy * qy + wz * qz) / det;
          if (v < 0 || u + v > 1) continue;
          const at = (vx * qx + vy * qy + vz * qz) / det;
          if (at > 0 && at <= 1) out.push(at);
        }
      }
    }
    return out;
  }
  /** How far a point is from the nearest triangle, up to 12 cm. After that OFF is the way from there to the point, and FACE where the triangle faces. */
  far(p: THREE.Vector3) {
    let best = 3 * this.size;
    const { pts, tris, seen } = this, turn = ++this.turn, at = p.toArray(), [a, b, c] = CORNERS;
    OFF.set(0, 0, 0);
    for (let n = 0; n * this.size < best; n++) this.each(at.map((v) => v - n * this.size), at.map((v) => v + n * this.size), (key) => {
      for (const t of this.boxes.get(key) ?? []) {
        if (seen[t / 3] === turn) continue;
        seen[t / 3] = turn;
        CORNERS.forEach((v, k) => v.fromArray(pts, tris[t + k] * 3));
        const far = FLAT.set(a, b, c).closestPointToPoint(p, NEAR).distanceTo(p);
        if (far >= best) continue;
        best = far;
        OFF.subVectors(p, NEAR);
        FLAT.getNormal(FACE);
      }
    });
    return best;
  }
}
const OFF = new THREE.Vector3(), FACE = new THREE.Vector3();
const CORNERS = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], FLAT = new THREE.Triangle(), NEAR = new THREE.Vector3();

/** The part of her a point belongs to, by the bone it follows most. */
const PARTS: [string, RegExp][] = [['hips', /^(hips|waist)/], ['thigh', /^thigh/], ['shin', /^shin/], ['foot', /^(foot|toe)/], ['arm', /^(arm|fore|twist)/], ['hand', /^(hand|thumb|index|middle|ring|little)/]];
export interface Found { part: string; mesh: string; depth: number; at: THREE.Vector3 }
export interface Seen {
  /** Deepest place of each part of her that is on the wrong side of the cloth. */
  through: Found[];
  /** Of the points that only its own bones move: how far the highest is above the top of her hips, wherever that is highest now, and the lowest above the floor. */
  top: number; low: number;
  /** Square centimetres of her shorts that are to be seen from the front, from the side and from behind. */
  shorts: number[];
  /** Longest an edge of the cloth is compared with how it was modelled, and shortest. */
  stretch: number; squeeze: number;
}

/** Finds out whether a skirt covers what it should. It asks where points are: the way from the middle of a leg to its skin must not cross the cloth. */
export class Watch {
  private readonly d: Dancer;
  private readonly cloth: { geo: THREE.BufferGeometry; names: string[]; pts: Float32Array; tris: number[]; low: number[]; ring: THREE.Vector3[]; edges: [number, number, number][] };
  private readonly body: { mesh: string; geo: THREE.BufferGeometry; names: string[]; pts: Float32Array; tests: { p: number[]; part: string; side: 'L' | 'R'; bone: 0 | 1 | 2 | 3; share: number }[] }[] = [];

  /** What else can be in front of her shorts: all of the dress with its bows, and the skin that belongs to it. */
  private readonly covers: { geo: THREE.BufferGeometry; names: string[]; pts: Float32Array }[];

  /** `waist`: height of the top of her hips when she stands. */
  constructor(d: Dancer, outfit: Outfit, waist: number) {
    this.d = d;
    const now = shown(outfit), dress = now.find(({ piece }) => piece.skirt)!.piece;
    const find = (mesh: string) => meshOf(d, mesh), bonesOf = (mesh: string) => find(mesh).skeleton.bones.map((b) => b.name);
    const geo = find(dress.id).geometry, at = geo.attributes.position;
    // The dress itself is the largest part that hangs together; bows and tails lie on it.
    const all = [...geo.index!.array], root = all.map((_, i) => i), same = new Map<string, number>();
    const top = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
    const point = Array.from({ length: at.count }, (_, i) => { const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 2e4)).join(); return same.get(key) ?? (same.set(key, i), i); });
    for (let t = 0; t < all.length; t += 3) for (const k of [1, 2]) root[top(point[all[t]])] = top(point[all[t + k]]);
    const count = new Map<number, number>();
    for (const i of all) count.set(top(point[i]), (count.get(top(point[i])) ?? 0) + 1);
    const main = [...count].sort((a, b) => b[1] - a[1])[0][0], tris = all.filter((_, i) => top(point[all[i - (i % 3)]]) === main);
    const used = [...new Set(tris)], rest = (i: number) => new THREE.Vector3().fromBufferAttribute(at, i);
    // Above the first of its own bones it also belongs to her waist.
    const own = bonesOf(dress.id).filter((n) => !/^(hips|waist|chest)/.test(n)).map((n) => d.model.rest.get(n)!.y), free = Math.max(...own.filter((y) => y < waist)) + 1e-3;
    const edges: [number, number, number][] = [];
    for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = tris[t + k], b = tris[t + ((k + 1) % 3)], long = rest(a).distanceTo(rest(b));
      if (a < b && long > 0.004 && rest(a).y < waist) edges.push([a, b, long]);
    }
    this.cloth = { geo, names: bonesOf(dress.id), pts: new Float32Array(at.count * 3), tris, edges, low: used.filter((i) => at.getY(i) <= free), ring: used.filter((i) => Math.abs(at.getY(i) - waist) < 0.015).map(rest) };

    this.covers = dress.meshes.filter((m) => !/lines/.test(m)).map((mesh) => { const { geometry: g } = find(mesh); return { geo: g, names: bonesOf(mesh), pts: new Float32Array(g.attributes.position.count * 3) }; });

    const joint = (n: string) => d.model.rest.get(n)!;
    const meshes = [...visible(outfit).filter((m) => !dress.meshes.includes(m)), 'skin'].filter((m) => !/lines|soles/.test(m));
    for (const mesh of meshes) {
      const g = find(mesh).geometry, own = bonesOf(mesh), { position, skinIndex, skinWeight } = g.attributes;
      const strongest = (i: number) => own[skinIndex.getComponent(i, [0, 1, 2, 3].reduce((x, y) => (skinWeight.getComponent(i, y) > skinWeight.getComponent(i, x) ? y : x)))];
      const tests: (typeof this.body)[number]['tests'] = [];
      const test = (p: number[]) => {
        const v = p.reduce((s, i) => s.add(new THREE.Vector3().fromBufferAttribute(position, i)), new THREE.Vector3()).divideScalar(p.length);
        const part = PARTS.find(([, r]) => r.test(strongest(p[0])))?.[0], side = v.x < 0 ? 'L' : 'R';
        if (!part || (/^shorts/.test(mesh) && v.y > COVERED)) return;
        const line = part === 'arm' || part === 'hand' ? [`arm${side}`, `fore${side}`, `hand${side}`, `middle${side}2`] : [`thigh${side}`, `shin${side}`, `foot${side}`];
        let best = Infinity, bone: 0 | 1 | 2 | 3 = 3, share = 0;
        // Around the hips there is no single leg: from the middle of the pelvis.
        if (part !== 'hips' && !(part === 'thigh' && v.y > joint('thighL').y - 0.02)) for (const k of [0, 1, 2] as const) {
          if (!line[k + 1]) continue;
          const a = joint(line[k]), b = joint(line[k + 1]).clone().sub(a), t = clamp(v.clone().sub(a).dot(b) / b.lengthSq()), far = v.distanceTo(b.multiplyScalar(t).add(a));
          if (far < best) [best, bone, share] = [far, k, t];
        }
        tests.push({ p, part, side, bone, share });
      };
      for (const i of new Set(g.index!.array)) test([i]);
      for (let t = 0; t < g.index!.count; t += 3) test([0, 1, 2].map((k) => g.index!.getX(t + k)));
      this.body.push({ mesh, geo: g, names: own, pts: new Float32Array(position.count * 3), tests });
    }
  }

  /** Only how high and how low the skirt is. */
  reach(): Pick<Seen, 'top' | 'low'> {
    const { d, cloth } = this, { pts } = cloth;
    skinned(d, cloth.geo, cloth.names, pts);
    const height = (list: number[], f: (...v: number[]) => number) => list.reduce((x, i) => f(x, pts[i * 3 + 1]), f());
    const hips = d.model.bone('hips'), line = Math.max(...cloth.ring.map((p) => p.clone().sub(d.model.rest.get('hips')!).applyMatrix4(hips.matrixWorld).y));
    return { top: height(cloth.low, Math.max) - line, low: height(cloth.low, Math.min) };
  }

  /** `views`: also look for her shorts. */
  look(views = false): Seen {
    const { d, cloth } = this, { pts, tris } = cloth;
    const out: Seen = { ...this.reach(), through: [], shorts: [], stretch: 0, squeeze: 9 };
    const boxes = new Boxes(pts, tris), at = (n: string) => d.model.bone(n).getWorldPosition(new THREE.Vector3());
    for (const [a, b, long] of cloth.edges) {
      const k = Math.hypot(pts[a * 3] - pts[b * 3], pts[a * 3 + 1] - pts[b * 3 + 1], pts[a * 3 + 2] - pts[b * 3 + 2]) / long;
      out.stretch = Math.max(out.stretch, k);
      out.squeeze = Math.min(out.squeeze, k);
    }
    const middle = at('thighL').lerp(at('thighR'), 0.5);
    const lines = Object.fromEntries((['L', 'R'] as const).flatMap((s) => {
      const leg = [middle, at(`thigh${s}`), at(`shin${s}`), at(`foot${s}`)], arm = [at(`arm${s}`), at(`fore${s}`), at(`hand${s}`), at(`middle${s}2`)];
      return [[`leg${s}`, leg], [`arm${s}`, arm]].map(([name, line]) => [name, { line: line as THREE.Vector3[], cuts: (line as THREE.Vector3[]).slice(1).map((b, i) => boxes.cross((line as THREE.Vector3[])[i], b)) }]);
    }));
    const worst = new Map<string, Found>(), v = new THREE.Vector3(), from = new THREE.Vector3();
    const add = (key: string, found: Found) => { if (found.depth > (worst.get(key)?.depth ?? 5e-4)) worst.set(key, found); };
    for (const { mesh, geo, names, pts: skin, tests } of this.body) {
      skinned(d, geo, names, skin);
      for (const { p, part, side, bone, share } of tests) {
        v.set(0, 0, 0);
        for (const i of p) v.add(from.fromArray(skin, i * 3));
        v.divideScalar(p.length);
        const arm = part === 'arm' || part === 'hand', { line, cuts } = lines[`${arm ? 'arm' : 'leg'}${side}`];
        let n = 0;
        if (bone === 3) from.copy(middle);
        else {
          const k = bone + (arm ? 0 : 1);
          from.lerpVectors(line[k], line[k + 1], share);
          for (let i = 0; i < k; i++) n += cuts[i].length;
          n += cuts[k].filter((t: number) => t < share).length;
        }
        // Past the cloth with its bone and all, a leg stays out there from that place on.
        if (n % 2) add(`all ${side} ${arm}`, { part: `${part}${side}`, mesh: 'all of it', depth: boxes.far(from), at: from.clone() });
        else if (boxes.cross(from, v).length % 2) add(`${part}${side} ${mesh}`, { part: part + side, mesh, depth: boxes.far(v), at: v.clone() });
      }
    }
    out.through = [...worst.values()].sort((a, b) => b.depth - a.depth);
    const shorts = views && this.body.find((b) => b.mesh === 'shorts');
    // The rest of her hides them too.
    let rest: Boxes[] | undefined;
    const others = () => {
      for (const { geo, names, pts } of this.covers) skinned(d, geo, names, pts);
      return [...this.body.filter(({ mesh }) => mesh !== 'shorts'), ...this.covers].map(({ geo, pts }) => new Boxes(pts, [...geo.index!.array]));
    };
    const hidden = (a: THREE.Vector3, b: THREE.Vector3) => (rest ??= others()).some((x) => x.cross(a, b).length);
    if (shorts) for (const turn of [0, 90, 180]) {
      const eye = new THREE.Vector3(Math.sin(turn / 57.2958) * 5, 1, Math.cos(turn / 57.2958) * 5), index = shorts.geo.index!, [a, b, c] = CORNERS, n = new THREE.Vector3();
      let area = 0;
      for (let t = 0; t < index.count; t += 3) {
        if ([0, 1, 2].every((k) => shorts.geo.attributes.position.getY(index.getX(t + k)) > COVERED)) continue;
        CORNERS.forEach((x, k) => x.fromArray(shorts.pts, index.getX(t + k) * 3));
        FLAT.set(a, b, c).getMidpoint(v);
        if (FLAT.getNormal(n).dot(from.subVectors(eye, v)) <= 0) continue;
        const size = FLAT.getArea();
        if (!boxes.cross(v, from.subVectors(eye, v).setLength(1.2).add(v)).length && !hidden(v.lerp(from, 0.004), from)) area += size * 1e4;
      }
      out.shorts.push(area);
    }
    return out;
  }
}
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** What draws a mesh of a file. */
const meshOf = (d: Dancer, name: string) => (d.model as unknown as { parts: Map<string, THREE.SkinnedMesh[]> }).parts.get(name)![0];

/** What she can have on besides a dress, from her skin outwards. Gloves are only over her arms. Something comes through where a point is on the wrong side of a layer that covers it when she stands. */
const LAYERS: [string, RegExp][] = [
  ['skin', /^(skin(_top|_fold|_vest|_sports|_bottom|_seat|_ankles|_hands)?|waist_skin|short_pants_skin)$/], ['socks', /^boots_socks$/], ['boots', /^boots(_shaft|_slim)?$/], ['gloves', /^gloves(_bands)?$/],
  ['top', /^(cami(_hem)?|tee(_hem|_tucked)?|sports(_edge)?)$/],
  ['bottom', /^((shorts|pants)(_top)?|(cream|pants)_waist|short_pants)$/], ['belt', /^short_pants_leather$/], ['suspenders', /^suspenders(_tee)?(_metal)?$/],
];
/** How far a layer is looked for: over a point at rest, over it in a pose, and under a point that came through. */
const REACH = { rest: 0.03, over: 0.045, under: 0.025 };
export interface Slip { part: string; over: string; depth: number; /** Whether someone who walks round her sees it. */ seen: boolean; at: THREE.Vector3; /** The same place on the model at rest. */ rest: THREE.Vector3 }

interface Skin { mesh: string; geo: THREE.BufferGeometry; names: string[]; pts: Float32Array; tris: number[]; /** The first point at the same place, for smooth normals. */ same: number[]; n: Float32Array }
/** Finds what comes through between clothes that lie on each other, and arms in the pouches of her shorts. */
export class Layers {
  private readonly d: Dancer;
  private readonly all: Skin[];
  private readonly layers: { name: string; skins: Skin[] }[];
  /** Points and middles of triangles of one mesh that belong under a layer. */
  private readonly pairs: { skin: Skin; over: number; tests: number[][] }[] = [];
  /** The same from outside: suspenders on the mesh they lie on, and the rings of the belt on the shorts. */
  private readonly lying: { skin: Skin; tests: { p: number[]; far: number; on: Skin }[] }[] = [];
  private readonly boxed: { side: number; part: string; skin: Skin; points: number[] }[] = [];
  /** How far suspenders stand off more than they do at rest, and where on the model. */
  loose = { most: 0, at: new THREE.Vector3() };

  constructor(d: Dancer, outfit: Outfit) {
    this.d = d;
    const names = ['skin', ...visible(outfit)].filter((m) => !/lines|shade|soles/.test(m));
    this.all = names.map((mesh) => {
      const { geometry: geo, skeleton } = meshOf(d, mesh), at = geo.attributes.position, known = new Map<string, number>();
      const same = Array.from({ length: at.count }, (_, i) => { const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 2e4)).join(); return known.get(key) ?? (known.set(key, i), i); });
      return { mesh, geo, names: skeleton.bones.map((b) => b.name), pts: Float32Array.from(at.array), tris: [...geo.index!.array], same, n: new Float32Array(at.count * 3) };
    });
    this.layers = LAYERS.map(([name, r]) => ({ name, skins: this.all.filter(({ mesh }) => r.test(mesh)) }));
    this.all.forEach(normals);
    const boxes = this.layers.map(({ skins }) => skins.map((s) => new Boxes(s.pts, s.tris))), from = new THREE.Vector3(), to = new THREE.Vector3(), n = new THREE.Vector3();
    const strongest = ({ geo: { attributes: { skinIndex: s, skinWeight: w } }, names }: Skin, i: number) => names[s.getComponent(i, [0, 1, 2, 3].reduce((x, y) => (w.getComponent(i, y) > w.getComponent(i, x) ? y : x)))];
    // Her arms are only under gloves, and nothing else is. Fingers go in and out of theirs when they bend.
    const samples = (s: Skin, arms = false) => [...[...new Set(s.tris)].map((i) => [i]), ...Array.from({ length: s.tris.length / 3 }, (_, t) => s.tris.slice(t * 3, t * 3 + 3))].filter((p) => (arms ? /^(fore|twist|hand)/.test(strongest(s, p[0])) : !/^(arm|fore|twist|hand|thumb|index|middle|ring|little|head)/.test(strongest(s, p[0]))));
    const near = (list: Boxes[], way: number) => { to.copy(from).addScaledVector(n, way); return Math.min(...list.flatMap((b) => b.cross(from, to))) * Math.abs(way); };
    /** It lies on this already as modelled: right above it, and facing the same way. */
    const on = (list: Boxes[]) => list.some((b) => { const far = b.far(from); return far < 0.012 && OFF.dot(FACE) > far * 0.8 && FACE.dot(n) > 0.5; });
    this.layers.forEach(({ name, skins }, inner) => this.layers.forEach(({ name: outer }, over) => {
      // A wide top hangs over what she wears below, a narrow one goes into it.
      if ((over <= inner && !(name === 'bottom' && outer === 'top')) || name === 'gloves') return;
      for (const skin of skins) {
        // Skin belongs under all cloth, even where it comes out already as modelled. Of cloth that is only known where it is clearly under something:
        // loops go over the belt, hems are folded round.
        const sure = name === 'skin' && outer !== 'suspenders';
        const tests = samples(skin, outer === 'gloves').filter((p) => { middle(skin, p, from, n); return near(boxes[over], REACH.rest) <= REACH.rest ? sure || near(boxes[over], -REACH.under) > REACH.under : sure && on(boxes[over]); });
        if (tests.length) this.pairs.push({ skin, over, tests });
      }
    }));
    const lie = (skins: Skin[], ...on: number[]) => skins.forEach((s) => this.lying.push({ skin: s, tests: samples(s).flatMap((p) => {
      middle(s, p, from, n);
      // Only their outer side: it faces the same way as what is under it.
      const [first] = on.flatMap((i) => this.layers[i].skins.map((s, k) => ({ on: s, far: boxes[i][k].far(from), same: FACE.dot(n) > 0.3 }))).sort((a, b) => a.far - b.far);
      return first?.far < 0.02 && first.same && !/^pouch/.test(strongest(s, p[0])) ? [{ p, far: first.far, on: first.on }] : [];
    }) }));
    const at = (name: string) => LAYERS.findIndex(([n]) => n === name);
    lie(this.layers[at('suspenders')].skins, at('skin'), at('top'));
    lie(this.all.filter(({ mesh }) => mesh === 'short_pants_metal'), at('bottom'));
    if (shown(outfit).some(({ piece }) => piece.pouches)) for (const side of [-1, 1]) for (const [part, meshes, r] of [['arm', /^(skin|gloves_bands)$/, /^(arm|fore|twist)/], ['hand', /^(skin|skin_hands|gloves|gloves_bands|gloves_metal)$/, /^(hand|thumb|index|middle|ring|little)/], ['cloth', /^short_pants$/, /./]] as const) for (const skin of this.all.filter((s) => meshes.test(s.mesh))) {
      this.boxed.push({ side, part: part + (side < 0 ? 'L' : 'R'), skin, points: [...new Set(skin.tris)].filter((i) => r.test(strongest(skin, i)) && Math.sign(skin.pts[i * 3]) === side) });
    }
  }

  look(): Slip[] {
    const { d, layers } = this, found: (Slip & { n: THREE.Vector3 })[] = [], from = new THREE.Vector3(), to = new THREE.Vector3(), n = new THREE.Vector3();
    for (const s of this.all) { skinned(d, s.geo, s.names, s.pts); normals(s); }
    const boxes = layers.map(({ skins }) => skins.map((s) => new Boxes(s.pts, s.tris)));
    const near = (list: Boxes[], way: number) => { to.copy(from).addScaledVector(n, way); return Math.min(...list.flatMap((b) => b.cross(from, to))) * Math.abs(way); };
    const add = (part: string, over: string, depth: number, skin: Skin, p: number[]) => { if (depth > 5e-4) found.push({ part, over, depth, seen: false, at: from.clone(), n: n.clone(), rest: rested(skin, p) }); };
    for (const { skin, over, tests } of this.pairs) for (const p of tests) {
      middle(skin, p, from, n);
      if (near(boxes[over], REACH.over) <= REACH.over || near(boxes[over], -REACH.under) > REACH.under) continue;
      // How far it stands out of the cloth, not how far beside it: what slid out from under an edge is only bare.
      const [cloth] = boxes[over].map((b) => ({ far: b.far(from), out: OFF.dot(n) })).sort((a, b) => a.far - b.far);
      add(skin.mesh, layers[over].name, cloth.out, skin, p);
    }
    this.loose.most = 0;
    const single = new Map(layers.flatMap(({ skins }, i) => skins.map((s, k) => [s, [boxes[i][k]]] as [Skin, Boxes[]])));
    for (const { skin, tests } of this.lying) for (const { p, far, on } of tests) {
      middle(skin, p, from, n);
      const [box] = single.get(on)!, off = box.far(from), out = OFF.dot(FACE);
      if (out < 0 && FACE.dot(n) > 0.3 && near([box], 0.02) <= 0.02) {
        // What is to be seen is the cloth over it.
        from.sub(OFF);
        add(on.mesh, skin.mesh, -out, skin, p);
      }
      else if (off - far > this.loose.most && skin.mesh !== 'short_pants_metal') this.loose = { most: off - far, at: rested(skin, p) };
    }
    // Pouches are boxes on their bones.
    const { at, out, half } = POUCH;
    for (const { side, part, skin, points } of this.boxed) for (const [space] of [[d.model.bone(side < 0 ? 'pouchL' : 'pouchR').matrixWorld.clone().invert()]]) for (const i of points) {
      const p = from.fromArray(skin.pts, i * 3).clone().applyMatrix4(space), x = p.x * side - at[0], y = p.y - at[1];
      const off = x * out[0] + y * out[1], beside = Math.min(half[1] - Math.abs(y * out[0] - x * out[1]), half[2] - Math.abs(p.z - at[2]));
      n.fromArray(skin.n, i * 3);
      // They lie half in the cloth. It must not come out in front of them.
      if (/^cloth/.test(part)) { if (beside > 0.004 && off < 0.05) add(part, 'pouch', off - half[0], skin, [i]); } else add(part, 'pouch', Math.min(half[0] - Math.abs(off), beside), skin, [i]);
    }
    if (found.length) {
      const all = this.all.map((s) => new Boxes(s.pts, s.tris)), eye = new THREE.Vector3();
      for (const f of found) f.seen = /^(arm|hand)/.test(f.part) || Array.from({ length: 12 }, (_, k) => k * Math.PI / 6).some((turn) => {
        eye.set(Math.sin(turn) * 5, 1, Math.cos(turn) * 5).sub(f.at);
        if (eye.dot(f.n) <= 0) return false;
        from.copy(f.at).addScaledVector(f.n, 4e-4);
        to.copy(eye).setLength(1.2).add(from);
        return !all.some((b) => b.cross(from, to).length);
      });
    }
    const worst = new Map<string, Slip>();
    for (const { n: _, ...f } of found) for (const key of [`${f.part} ${f.over} ${f.seen}`]) if (f.depth > (worst.get(key)?.depth ?? 0)) worst.set(key, f);
    return [...worst.values()].sort((a, b) => b.depth - a.depth);
  }
}

/** Smooth normals of a mesh as it is now, whatever its corners and drawn edges have. */
function normals({ pts, tris, same, n }: Skin) {
  n.fill(0);
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3], ux = pts[j] - pts[i], uy = pts[j + 1] - pts[i + 1], uz = pts[j + 2] - pts[i + 2], vx = pts[k] - pts[i], vy = pts[k + 1] - pts[i + 1], vz = pts[k + 2] - pts[i + 2];
    const add = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let c = 0; c < 3; c++) for (const p of [tris[t], tris[t + 1], tris[t + 2]]) n[same[p] * 3 + c] += add[c];
  }
  for (let i = 0; i < same.length; i++) for (let c = 0; c < 3; c++) n[i * 3 + c] = n[same[i] * 3 + c];
}
const rested = ({ geo }: Skin, p: number[]) => p.reduce((s, i) => s.add(NEAR.fromBufferAttribute(geo.attributes.position, i)), new THREE.Vector3()).divideScalar(p.length);
function middle({ pts, n }: Skin, p: number[], at: THREE.Vector3, normal: THREE.Vector3) {
  at.set(0, 0, 0);
  normal.set(0, 0, 0);
  for (const i of p) {
    at.add(NEAR.fromArray(pts, i * 3));
    normal.add(NEAR.fromArray(n, i * 3).normalize());
  }
  at.divideScalar(p.length);
  normal.normalize();
}
