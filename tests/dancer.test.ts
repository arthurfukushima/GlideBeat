// The model files have to fit the code that moves them.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALWAYS, HAIR_MOVES } from '../src/dancer/hair.ts';
import { HAIRSTYLES, pieces, SLOTS } from '../src/dancer/wardrobe.ts';

const file = (name: string) => fileURLToPath(new URL(`../src/dancer/${name}.glb`, import.meta.url));

interface Gltf {
  nodes: { name: string; mesh?: number; skin?: number }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  skins: { joints: number[] }[];
  accessors: { count: number }[];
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

/** Meshes that always show; the rest belong to a piece in wardrobe.ts. */
const BODY = ['skin', 'headskin', 'fringe', 'fringe_lines', 'lines', 'face'];
const HAIR = ['mane', 'locks', 'lines'];

const bones = (g: Gltf) => new Set(g.skins[0].joints.map((i) => g.nodes[i].name));
const triangles = (g: Gltf, name: string) => g.accessors[g.meshes[g.nodes.find((n) => n.name === name)!.mesh!].primitives[0].indices].count / 3;
function bound(g: Gltf, name: string) {
  const node = g.nodes.find((n) => n.name === name);
  expect(node?.skin, name).toBe(0);
  const { attributes } = g.meshes[node!.mesh!].primitives[0];
  for (const a of ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0', name === 'face' ? 'TEXCOORD_0' : 'COLOR_0']) expect(attributes, `${name} ${a}`).toHaveProperty(a);
}

const dancer = read('dancer');
const hair = HAIRSTYLES.map((style) => ({ id: style.id, g: read(`hair/${style.id}`) }));

describe('dancer.glb', () => {
  it('has every bone the dancer moves', () => {
    const there = bones(dancer);
    expect(BONES.filter((n) => !there.has(n))).toEqual([]);
  });

  it('has every mesh, bound to the skeleton and with what the shaders read', () => {
    for (const name of [...BODY, ...SLOTS.flatMap((s) => pieces(s).flatMap((p) => p.meshes))]) bound(dancer, name);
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
  const meshes = (g: Gltf) => g.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
  const heaviest = SLOTS.reduce((n, s) => n + Math.max(...pieces(s).map((p) => sum(dancer, p.meshes))), sum(dancer, BODY)) + Math.max(...hair.map(({ g }) => sum(g, meshes(g))));
  expect(heaviest).toBeLessThan(60_000);
  const size = (name: string) => statSync(file(name)).size;
  expect(size('dancer') + Math.max(...hair.map(({ id }) => size(`hair/${id}`)))).toBeLessThan(2e6);
});
