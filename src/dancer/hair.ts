// How each hairstyle moves. Plain data: art/dancer/hairstyles.py builds the shapes and their chains of bones, strand.ts swings them.

import type * as THREE from 'three';
import type { StrandOptions } from './strand.ts';

export interface Chain extends StrandOptions {
  /** Its bones are this name and a number, counted from the root. */
  name: string;
  /** Length of the end after the last bone, compared with the link before it. */
  tip: number;
  /** Grows out of another chain instead of the head. */
  on?: string;
  /** The side of the body it belongs to: shoulders and arms sweep it back there. */
  side: 'back' | 'front';
  /** At the back: anything above 0 lets it slide along her back when she leans forward, instead of hanging straight down.
   *  At the front: how far her chest carries its lower end along, from 0 (it hangs from the head alone) to 1. */
  lies?: number;
  /** Chains that have this drag their neighbours along, this fast per second: the edge they carry sways as one shape and can't crumple. */
  linked?: number;
}

/** The bones of a chain, and its points at rest: one at each bone and one at its end. */
export function chainOf({ name, tip }: Chain, rest: Map<string, THREE.Vector3>) {
  const bones = [...rest.keys()].filter((n) => n.startsWith(name) && /^\d+$/.test(n.slice(name.length)));
  const shape = bones.map((n) => rest.get(n)!.clone());
  const [a, b] = shape.slice(-2);
  shape.push(b.clone().sub(a).multiplyScalar(tip).add(b));
  return { bones, shape };
}

/** On all hairstyles: the locks beside her face and the stray one on top. */
export const ALWAYS: Chain[] = [
  ...['lockL', 'lockR'].map((name): Chain => ({ name, tip: 1, side: 'back', pull: [700, 260], drag: 9, hang: 0.6, bend: 0.5 })),
  { name: 'ahoge', tip: 1, side: 'back', pull: [700, 240], drag: 5, hang: 0, bend: 0.3 },
];

/** The same chain hanging at every place around the head. */
const round = (name: string, o: Omit<Chain, 'name' | 'side'>) => Array.from({ length: 7 }, (_, i): Chain => ({ name: `${name}${i}_`, side: 'back', ...o }));
/** Left and right of a pair are never quite alike, or they would swing like one. */
const pair = (name: string, uneven: number, o: Omit<Chain, 'name'>) => (['L', 'R'] as const).map((s, i): Chain => {
  const k = 1 + (i ? uneven : -uneven);
  return { ...o, name: name + s, pull: [o.pull[0] * k, o.pull[1] * k], drag: o.drag * k };
});

export const HAIR_MOVES: Record<string, Chain[]> = {
  long: round('hair', { tip: 1.2, pull: [260, 55], drag: 5.5, hang: 1, bend: 0.6, lies: 1, linked: 30 }),
  // One heavy pendulum. Its ends follow late.
  ponytail: [
    { name: 'pony', tip: 0.9, side: 'back', pull: [200, 32], drag: 3, hang: 1, bend: 0.5, swing: 0.5, stretch: 0.03 },
    ...pair('strand', 0.12, { tip: 0.9, side: 'back', on: 'pony', pull: [300, 130], drag: 4.5, hang: 0, bend: 0.4 }),
  ],
  // Two light, bouncing ones.
  twintails: pair('twin', 0.13, { tip: 1.5, side: 'back', pull: [330, 84], drag: 3.2, hang: 1, bend: 0.5, swing: 0.7, stretch: 0.08 }),
  // A bell.
  bob: round('bob', { tip: 0.9, pull: [420, 200], drag: 7, hang: 0.7, bend: 0.5, swing: 1.1, linked: 22 }),
  // A rope on her shoulder. Only its loose end is light.
  braid: [
    { name: 'braid', tip: 0.3, side: 'front', pull: [80, 36], drag: 4.8, hang: 0.8, bend: 0.2, swing: 0.1, lies: 0.75 },
    { name: 'tuft', tip: 0.9, side: 'front', on: 'braid', pull: [240, 110], drag: 3, hang: 0.3, bend: 0.5, swing: 0.6 },
  ],
  // A quick little tail over calm long hair.
  halfup: [
    { name: 'tail', tip: 1.1, side: 'back', pull: [460, 150], drag: 3.4, hang: 0.9, bend: 0.5, swing: 0.9, stretch: 0.04 },
    ...round('hair', { tip: 1.2, pull: [260, 60], drag: 7, hang: 1, bend: 0.6, lies: 1, linked: 30 }),
    ...pair('front', 0.08, { tip: 0.8, side: 'front', pull: [240, 90], drag: 5, hang: 0.9, bend: 0.26, swing: 0.2, lies: 0.4 }),
  ],
};
