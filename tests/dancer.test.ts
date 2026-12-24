// The model file has to fit the code that moves it.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pieces, SLOTS } from '../src/dancer/wardrobe.ts';

const path = fileURLToPath(new URL('../src/dancer/dancer.glb', import.meta.url));

interface Gltf {
  nodes: { name: string; mesh?: number; skin?: number }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  skins: { joints: number[] }[];
  accessors: { count: number }[];
}

/** The JSON part of a .glb: 12 bytes of header, then length, type and content of the first chunk. */
function read(): Gltf {
  const b = readFileSync(path);
  expect(b.toString('latin1', 0, 4)).toBe('glTF');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as Gltf;
}

const sides = (names: string[]) => names.flatMap((n) => ['L', 'R'].map((s) => n.replace('*', s)));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const BONES = [
  'hips', 'waist', 'chest', 'neck', 'head',
  ...sides(['arm*', 'fore*', 'twist*', 'hand*', 'thigh*', 'shin*', 'foot*', 'toe*']),
  ...sides(['thumb', 'index', 'middle', 'ring', 'little'].flatMap((f) => [`${f}*1`, `${f}*2`])),
  ...range(7).flatMap((i) => range(5).map((k) => `hair${i}_${k}`)),
  ...sides(range(3).map((k) => `lock*${k}`)),
  ...range(3).map((k) => `ahoge${k}`),
];

/** Meshes that always show; the rest belong to a piece in wardrobe.ts. */
const ALWAYS = ['skin', 'headskin', 'mane', 'locks', 'lines', 'face'];

describe('dancer.glb', () => {
  const g = read();
  const triangles = (name: string) => g.accessors[g.meshes[g.nodes.find((n) => n.name === name)!.mesh!].primitives[0].indices].count / 3;

  it('has every bone the dancer moves', () => {
    const bones = new Set(g.skins[0].joints.map((i) => g.nodes[i].name));
    expect(BONES.filter((n) => !bones.has(n))).toEqual([]);
  });

  it('has every mesh, bound to the skeleton and with what the shaders read', () => {
    for (const name of [...ALWAYS, ...SLOTS.flatMap((s) => pieces(s).flatMap((p) => p.meshes))]) {
      const node = g.nodes.find((n) => n.name === name);
      expect(node?.skin, name).toBe(0);
      const { attributes } = g.meshes[node!.mesh!].primitives[0];
      for (const a of ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0', name === 'face' ? 'TEXCOORD_0' : 'COLOR_0']) expect(attributes, `${name} ${a}`).toHaveProperty(a);
    }
  });

  it('stays small enough for phones, whatever she wears', () => {
    expect(statSync(path).size).toBeLessThan(2e6);
    const sum = (names: string[]) => names.reduce((n, name) => n + triangles(name), 0);
    const heaviest = SLOTS.reduce((n, s) => n + Math.max(...pieces(s).map((p) => sum(p.meshes))), sum(ALWAYS));
    expect(heaviest).toBeLessThan(60_000);
  });
});
