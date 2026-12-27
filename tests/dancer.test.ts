// The model files have to fit the code that moves them.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALWAYS, HAIR_MOVES } from '../src/dancer/hair.ts';
import { HER_BONES as B } from '../src/dancer/joints.ts';
import { SKIRTS } from '../src/dancer/skirt.ts';
import { defaultOutfit, goWith, HAIRSTYLES, meshesOf, type Outfit, pieces, shown, SLOTS, visible } from '../src/dancer/wardrobe.ts';

const file = (name: string) => fileURLToPath(new URL(`../src/dancer/${name}.glb`, import.meta.url));

interface Gltf {
  nodes: { name: string; mesh?: number; skin?: number; children?: number[]; translation?: number[] }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  skins: { joints: number[] }[];
  accessors: { count: number }[];
  scenes: { extras?: { print?: unknown } }[];
}

/** The JSON part of a .glb: 12 bytes of header, then length, type and content of the first chunk. */
function read(name: string): Gltf {
  const b = readFileSync(file(name));
  expect(b.toString('latin1', 0, 4)).toBe('glTF');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as Gltf;
}

const sides = (names: string[]) => names.flatMap((n) => ['L', 'R'].map((s) => n.replace('*', s)));
const BONES = [
  'hips', 'waist', 'chest', 'neck', 'head',
  ...sides(['arm*', 'fore*', 'twist*', 'hand*', 'thigh*', 'shin*', 'foot*', 'toe*']),
  ...sides(['thumb', 'index', 'middle', 'ring', 'little'].flatMap((f) => [`${f}*1`, `${f}*2`])),
];

/** The place of a bone at rest, seen from another one. None of them is turned. */
function between(g: Gltf, from: string, to: string) {
  const at = (name: string) => {
    let i = g.nodes.findIndex((n) => n.name === name);
    const sum = [0, 0, 0];
    while (i >= 0) {
      g.nodes[i].translation?.forEach((v, k) => { sum[k] += v; });
      i = g.nodes.findIndex((n) => n.children?.includes(i));
    }
    return sum;
  };
  const a = from ? at(from) : [0, 0, 0];
  return at(to).map((v, k) => v - a[k]);
}

/** Meshes that always show; the rest belong to a piece in wardrobe.ts. */
const BODY = ['skin', 'headskin', 'fringe', 'fringe_lines', 'lines', 'face'];
const HAIR = ['mane', 'locks', 'lines'];

const bones = (g: Gltf) => new Set(g.skins[0].joints.map((i) => g.nodes[i].name));
const meshes = (g: Gltf) => g.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
const triangles = (g: Gltf, name: string) => g.accessors[g.meshes[g.nodes.find((n) => n.name === name)!.mesh!].primitives[0].indices].count / 3;
function bound(g: Gltf, name: string) {
  const node = g.nodes.find((n) => n.name === name);
  expect(node?.skin, name).toBe(0);
  const { attributes } = g.meshes[node!.mesh!].primitives[0];
  for (const a of ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0', name === 'face' ? 'TEXCOORD_0' : 'COLOR_0']) expect(attributes, `${name} ${a}`).toHaveProperty(a);
}

const dancer = read('dancer');
const clothes = SLOTS.flatMap((s) => pieces(s)).filter((p) => p.file).map((piece) => ({ id: piece.id, piece, g: read(`clothes/${piece.id}`) }));
/** Everything she can have on together: what is worn, and the meshes that show then. */
const outfits = SLOTS.reduce<Outfit['worn'][]>((list, slot) => list.flatMap((worn) => pieces(slot).map((p) => ({ ...worn, [slot]: p.id }))), [defaultOutfit().worn])
  .map((worn): Outfit => ({ ...defaultOutfit(), worn, under: worn.bottom }))
  .map((outfit) => ({ on: shown(outfit).map(({ piece }) => piece), names: visible(outfit) }))
  .filter(({ on }) => on.every((a, i) => on.slice(i + 1).every((b) => goWith(a, b))));
const hair = HAIRSTYLES.map((style) => ({ id: style.id, g: read(`hair/${style.id}`) }));

describe('dancer.glb', () => {
  it('has every bone the dancer moves', () => {
    const there = bones(dancer);
    expect(BONES.filter((n) => !there.has(n))).toEqual([]);
  });

  it('is as tall and long-limbed as the fight thinks', () => {
    const near = (got: number[], want: readonly number[], what: string) => got.forEach((v, k) => expect(Math.abs(v - want[k]), `${what} ${k}`).toBeLessThan(0.001));
    near(between(dancer, '', 'hips').slice(1, 2), [B.hipY], 'hips');
    near(between(dancer, '', 'footR').slice(1, 2), [B.ankle], 'ankle');
    for (const [from, to, length] of [['armR', 'foreR', B.upper], ['foreR', 'handR', B.fore], ['thighR', 'shinR', B.thigh], ['shinR', 'footR', B.shin]] as const) near([Math.hypot(...between(dancer, from, to))], [length], to);
    for (const [from, to, at] of [['hips', 'chest', B.waist], ['hips', 'thighR', B.leg], ['chest', 'neck', B.neck], ['chest', 'armR', B.shoulder], ['footR', 'toeR', B.toe]] as const) near(between(dancer, from, to), at, to);
  });

  it('has every mesh, bound to the skeleton and with what the shaders read', () => {
    // A piece with its own file can also show parts of her that are here.
    const own = new Set(clothes.flatMap(({ g }) => meshes(g)));
    for (const name of [...BODY, ...SLOTS.flatMap((s) => pieces(s).flatMap(meshesOf)).filter((n) => !own.has(n))]) bound(dancer, name);
  });

  it('comes with everything an outfit shows, together with the files of what she has on', () => {
    for (const { on, names } of outfits) {
      const there = new Set([dancer, ...clothes.filter(({ piece }) => on.includes(piece)).map(({ g }) => g)].flatMap(meshes));
      expect(names.filter((n) => !there.has(n)), on.map((p) => p.id).join()).toEqual([]);
    }
  });
});

describe.each(clothes)('clothes/$id.glb', ({ id, piece, g }) => {
  it('has meshes that only show with it, and no bones but those of its skirt or pouches', () => {
    for (const name of meshes(g)) {
      bound(g, name);
      // Some only show next to another piece, such as the end of the T-shirt that these shorts take in.
      const by = outfits.filter(({ names }) => names.includes(name));
      expect(by.length, name).toBeGreaterThan(0);
      expect(by.every(({ on }) => on.includes(piece)), name).toBe(true);
    }
    const { name, chains } = SKIRTS[id] ?? { name: '', chains: 0 }, own = [...bones(g)].filter((n) => !bones(dancer).has(n) && !(piece.pouches && /^pouch[LR]$/.test(n))), links = own.length / chains || 0;
    expect(own.sort()).toEqual(Array.from({ length: chains }, (_, i) => Array.from({ length: links }, (_, k) => `${name}${i}_${k}`)).flat().sort());
    if (chains) expect(links).toBeGreaterThanOrEqual(2);
    if (piece.pouches) for (const bone of ['pouchL', 'pouchR']) expect(bones(g)).toContain(bone);
  });

  it('has its flowers', () => {
    // Only the sundress has any: the picture's shapes, and where each point lies in it.
    expect(!!g.scenes[0].extras?.print).toBe(id === 'sundress');
    if (id === 'sundress') expect(g.meshes[g.nodes.find((n) => n.name === id)!.mesh!].primitives[0].attributes).toHaveProperty('TEXCOORD_0');
  });

  it('is quick to load', () => {
    expect(piece.colours.length).toBeGreaterThan(0);
    expect(statSync(file(`clothes/${id}`)).size).toBeLessThan(0.35e6);
  });
});

describe.each(hair)('hair/$id.glb', ({ id, g }) => {
  it('has its meshes', () => HAIR.forEach((name) => bound(g, name)));

  it('has at least two bones for every chain that swings, and moves every bone of its own', () => {
    const own = [...bones(g)].filter((n) => !BONES.includes(n)), both = new Set([...own, ...bones(dancer)]);
    const chains = [...HAIR_MOVES[id], ...ALWAYS].map((c) => c.name);
    const chain = (n: string) => chains.find((c) => n.startsWith(c) && /^\d+$/.test(n.slice(c.length)));
    for (const c of chains) expect([...both].filter((n) => chain(n) === c).length, c).toBeGreaterThan(1);
    expect(own.filter((n) => !chain(n))).toEqual([]);
  });
});

it('stays small enough for phones, whatever she wears', () => {
  const sum = (g: Gltf, names: string[]) => names.reduce((n, name) => n + triangles(g, name), 0);
  const files = [dancer, ...clothes.map(({ g }) => g)];
  const weight = (name: string) => triangles(files.find((g) => meshes(g).includes(name))!, name);
  const sums = (list: string[]) => list.reduce((n, name) => n + weight(name), 0);
  const clothing = Math.max(...outfits.map(({ names }) => sums(names)));
  expect(sum(dancer, BODY) + clothing + Math.max(...hair.map(({ g }) => sum(g, meshes(g))))).toBeLessThan(65_000);
  // Pieces with a limit of their own, with all skin and lines they show next to whatever else she wears.
  for (const [slot, id, most] of [['top', 'sports', 9_500], ['bottom', 'shorts', 10_500], ['shoes', 'boots', 9_500], ['gloves', 'gloves', 5_500]] as const) {
    const piece = pieces(slot).find((p) => p.id === id)!, own = new Set(meshesOf(piece));
    expect(Math.max(...outfits.filter(({ on }) => on.includes(piece)).map(({ names }) => sums(names.filter((n) => own.has(n))))), id).toBeLessThan(most);
  }
  const size = (name: string) => statSync(file(name)).size;
  expect(size('dancer') + Math.max(...hair.map(({ id }) => size(`hair/${id}`)))).toBeLessThan(2e6);
});
