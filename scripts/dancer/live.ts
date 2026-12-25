// The dancer without a browser and without pictures, for tests and checks that only ask where things are.
// Has to be loaded by vite (`ssrLoadModule`) or vitest, which know the addresses of her files.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Dancer } from '../../src/dancer/dancer.ts';
import { TUCK } from '../../src/dancer/materials.ts';
import { type DancerFile, unpack } from '../../src/dancer/model.ts';
import { defaultOutfit, hairOf, type Outfit, shown } from '../../src/dancer/wardrobe.ts';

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
export async function dressed(o: { hair?: string; dress?: string; under?: string; bottom?: string; shoes?: string } = {}) {
  const outfit: Outfit = defaultOutfit();
  outfit.hair = o.hair ?? 'bob';
  outfit.under = o.under ?? 'none';
  outfit.worn = { ...outfit.worn, dress: o.dress ?? 'none', bottom: o.bottom ?? 'pants', shoes: o.shoes ?? 'none' };
  const { style } = hairOf(outfit);
  const d = new Dancer(await read('dancer'), await read(`hair/${style.id}`), style);
  const clothes = shown(outfit).filter(({ piece }) => piece.file);
  d.wear(outfit, new Map(await Promise.all(clothes.map(async ({ piece: { id } }) => [id, await read(`clothes/${id}`)] as const))));
  return { d, outfit };
}

/** Where the points of a mesh are now, in the world: the same sum the graphics card does. `covered`: it is under a skirt (TUCK in materials.ts). */
export function skinned(d: Dancer, geo: THREE.BufferGeometry, names: string[], out: Float32Array, covered = false) {
  const { position, skinIndex, skinWeight } = geo.attributes, { smoothstep } = THREE.MathUtils, n = new THREE.Vector3(), own = new THREE.Vector3(), m = names.map((n) => {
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
    const tuck = covered ? TUCK.by * smoothstep(y, TUCK.from, TUCK.to) : 0;
    if (tuck) {
      n.set(0, 0, 0);
      let up = 0;
      own.set(Math.sign(x) * TUCK.x - x, 0, -z);
      for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(i, k), e = m[skinIndex.getComponent(i, k)];
        up += w * e[5];
        n.x += w * (e[0] * own.x + e[4] * own.y + e[8] * own.z);
        n.y += w * (e[1] * own.x + e[5] * own.y + e[9] * own.z);
        n.z += w * (e[2] * own.x + e[6] * own.y + e[10] * own.z);
      }
      n.setLength(tuck * smoothstep(1 - up, 0.08, 0.3));
      a += n.x; b += n.y; c += n.z;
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
  /** How far a point is from the nearest triangle, up to 12 cm. */
  far(p: THREE.Vector3) {
    let best = 3 * this.size;
    const { pts, tris, seen } = this, turn = ++this.turn, at = p.toArray(), [a, b, c] = CORNERS;
    for (let n = 0; n * this.size < best; n++) this.each(at.map((v) => v - n * this.size), at.map((v) => v + n * this.size), (key) => {
      for (const t of this.boxes.get(key) ?? []) {
        if (seen[t / 3] === turn) continue;
        seen[t / 3] = turn;
        CORNERS.forEach((v, k) => v.fromArray(pts, tris[t + k] * 3));
        best = Math.min(best, FLAT.set(a, b, c).closestPointToPoint(p, NEAR).distanceTo(p));
      }
    });
    return best;
  }
}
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
  private readonly waist: number;
  private readonly cloth: { geo: THREE.BufferGeometry; names: string[]; pts: Float32Array; tris: number[]; low: number[]; ring: THREE.Vector3[]; edges: [number, number, number][] };
  private readonly body: { mesh: string; geo: THREE.BufferGeometry; names: string[]; pts: Float32Array; tests: { p: number[]; part: string; side: 'L' | 'R'; bone: 0 | 1 | 2 | 3; share: number }[] }[] = [];

  /** `waist`: height of the top of her hips when she stands. */
  constructor(d: Dancer, outfit: Outfit, waist: number) {
    this.d = d;
    this.waist = waist;
    const now = shown(outfit), dress = now.find(({ piece }) => piece.skirt)!.piece;
    const find = (mesh: string) => (d.model.group.children as THREE.SkinnedMesh[]).find((m) => m.isSkinnedMesh && meshName(d, m) === mesh && !(m.material as THREE.Material).side)!;
    const geo = find(dress.id).geometry, at = geo.attributes.position;
    const bonesOf = (mesh: string) => find(mesh).skeleton.bones.map((b) => b.name);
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

    const joint = (n: string) => d.model.rest.get(n)!;
    const meshes = [...now.filter(({ piece }) => piece !== dress).flatMap(({ piece }) => piece.meshes), 'skin'].filter((m) => !/lines|soles/.test(m));
    for (const mesh of meshes) {
      const g = find(mesh).geometry, own = bonesOf(mesh), { position, skinIndex, skinWeight } = g.attributes;
      const strongest = (i: number) => own[skinIndex.getComponent(i, [0, 1, 2, 3].reduce((x, y) => (skinWeight.getComponent(i, y) > skinWeight.getComponent(i, x) ? y : x)))];
      const tests: (typeof this.body)[number]['tests'] = [];
      const test = (p: number[]) => {
        const v = p.reduce((s, i) => s.add(new THREE.Vector3().fromBufferAttribute(position, i)), new THREE.Vector3()).divideScalar(p.length);
        const part = PARTS.find(([, r]) => r.test(strongest(p[0])))?.[0], side = v.x < 0 ? 'L' : 'R';
        if (!part) return;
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
      skinned(d, geo, names, skin, !/^skin(_top)?$/.test(mesh));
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
    // Her legs and hands hide them too.
    let rest: Boxes[] | undefined;
    const hidden = (a: THREE.Vector3, b: THREE.Vector3) => (rest ??= this.body.filter(({ mesh }) => mesh !== 'shorts').map(({ geo, pts }) => new Boxes(pts, [...geo.index!.array]))).some((x) => x.cross(a, b).length);
    if (shorts) for (const turn of [0, 90, 180]) {
      const eye = new THREE.Vector3(Math.sin(turn / 57.2958) * 5, 1, Math.cos(turn / 57.2958) * 5), index = shorts.geo.index!, [a, b, c] = CORNERS, n = new THREE.Vector3();
      let area = 0;
      for (let t = 0; t < index.count; t += 3) {
        // Closed on top, where her body is.
        if (shorts.geo.attributes.position.getY(index.getX(t)) > this.waist - 0.02) continue;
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
/** Name of the mesh of the file that a drawn mesh shows. */
function meshName(d: Dancer, m: THREE.Object3D) {
  for (const [name, all] of (d.model as unknown as { parts: Map<string, THREE.Object3D[]> }).parts) if (all[0] === m) return name;
}
