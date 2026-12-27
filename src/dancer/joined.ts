// Several meshes drawn as one. The graphics card is asked once for a mesh, once for its outline and once for its mirror image, and asking
// takes longer than drawing the triangles. With clothes on, she has up to forty meshes.

import * as THREE from 'three';

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
/** What a point carries: numbers for each, and how they are stored, which is how the files have them. */
const KINDS = {
  position: { type: Float32Array, size: 3 }, normal: { type: Int8Array, size: 4 }, color: { type: Uint8Array, size: 4 },
  skinIndex: { type: Uint16Array, size: 4 }, skinWeight: { type: Uint8Array, size: 4 }, part: { type: Float32Array, size: 1 },
} as const;
const KIND = Object.entries(KINDS);

/** The numbers of a point as they are in the file. */
function stored(a: Attribute) {
  const { array, stride, offset } = a instanceof THREE.InterleavedBufferAttribute ? { array: a.data.array, stride: a.data.stride, offset: a.offset } : { array: a.array, stride: a.itemSize, offset: 0 };
  return (i: number, k: number) => (k < a.itemSize ? array[i * stride + offset + k] : 0);
}

const rims = new WeakMap<THREE.BufferGeometry, Uint32Array>();
/** The triangles of a mesh that get an outline. Without ink a triangle would still show from behind, through an open end. */
export function rimOf(geo: THREE.BufferGeometry) {
  const known = rims.get(geo);
  if (known) return known;
  const ink = geo.attributes.color, index = geo.index!, keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.some((v) => ink.getW(v) > 0.01)) keep.push(...t);
  }
  const out = new Uint32Array(keep);
  rims.set(geo, out);
  return out;
}

/** Holds the points of all its meshes, also of those she doesn't wear. What shows is a list of triangles, so changing it is quick. */
export class Joined {
  /** All that shows, and those triangles of it that have an outline. */
  readonly shape = new THREE.BufferGeometry();
  readonly rim = new THREE.BufferGeometry();
  readonly names: string[];
  private readonly triangles = new Map<string, { shape: Uint32Array; rim: Uint32Array }>();
  private points = 0;
  private now = '';

  /** `names`: the meshes that belong here, whether they are loaded or not. The place of each is its `part`. They are drawn in this order. */
  constructor(names: string[]) {
    this.names = names;
  }

  /** Adds those meshes of a file that belong here. `bones`: which number each bone of the file has now. */
  add(meshes: Map<string, THREE.BufferGeometry>, bones: number[]) {
    const mine = this.names.flatMap((name, part) => { const geo = meshes.get(name); return geo && !this.triangles.has(name) ? [{ name, part, geo }] : []; });
    if (!mine.length) return;
    const before = this.points, old = this.shape.attributes;
    this.points += mine.reduce((n, { geo }) => n + geo.attributes.position.count, 0);
    const arrays = KIND.map(([name, { type, size }]) => {
      const to = new type(this.points * size);
      if (before) to.set(old[name].array);
      return to;
    });
    let at = before;
    for (const { name, part, geo } of mine) {
      const { count } = geo.attributes.position;
      KIND.forEach(([kind, { size }], j) => {
        const from = kind === 'part' ? () => part : stored(geo.attributes[kind]), to = arrays[j];
        for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) { const n = from(i, k); to[(at + i) * size + k] = kind === 'skinIndex' ? bones[n] : n; }
      });
      const moved = (list: ArrayLike<number>) => Uint32Array.from(list, (v) => v + at);
      this.triangles.set(name, { shape: moved(geo.index!.array), rim: moved(rimOf(geo)) });
      at += count;
    }
    const attributes = KIND.map(([name, { size }], j) => [name, new THREE.BufferAttribute(arrays[j], size, name === 'normal' || name === 'color' || name === 'skinWeight')] as const);
    for (const which of ['shape', 'rim'] as const) {
      const geo = this[which];
      geo.dispose();
      for (const [name, a] of attributes) geo.setAttribute(name, a);
      const room = [...this.triangles.values()].reduce((n, t) => n + t[which].length, 0);
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(room), 1).setUsage(THREE.DynamicDrawUsage));
    }
    this.now = '';
  }

  /** Chooses the meshes that show. */
  show(shows: (name: string) => boolean) {
    const list = this.names.filter((name) => this.triangles.has(name) && shows(name)), now = list.join();
    if (now === this.now) return;
    this.now = now;
    for (const which of ['shape', 'rim'] as const) {
      const index = this[which].index!;
      let at = 0;
      for (const name of list) {
        const t = this.triangles.get(name)![which];
        index.array.set(t, at);
        at += t.length;
      }
      index.clearUpdateRanges();
      index.addUpdateRange(0, at);
      index.needsUpdate = true;
      this[which].setDrawRange(0, at);
    }
  }
}
