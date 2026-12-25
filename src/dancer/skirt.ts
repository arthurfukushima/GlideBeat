// How each skirt moves, by the id of its piece in wardrobe.ts. Plain data: art/dancer/dress.py builds the shapes and rig.py their chains
// of bones, cloth.ts swings them.

import type * as THREE from 'three';
import type { StrandOptions } from './strand.ts';

export interface Skirt extends StrandOptions {
  /** Its bones are this name, the number of a chain, _ and a number counted from the waist. Chain 0 hangs in front, the others follow evenly round her. */
  name: string;
  chains: number;
  /** Length of a chain above its first bone, compared with the link below it. From there up the dress belongs to her body. */
  top: number;
  /** How fast neighbours drag each other along, per second. */
  linked: number;
  /** How close neighbours can get and how far apart, compared with how it was modelled. */
  gap: [number, number];
  /** The share of a turn that carries it along. The rest it is late. */
  follow: number;
  /** Turning opens it: by this many radians at most, and by half of that at this speed, in radians per second. */
  flare: [number, number];
  /** Its links never open further than this from hanging down, in radians, unless a leg is under them. */
  open: number;
  /** How much further down than its neighbour a chain hangs next to a lifted leg, in radians for each link. Less spans it like a tent, more lets it fall. */
  tent: number;
  /** How much cloth near a lifted leg runs along with it instead of straight away from her, from 0 to 1. */
  along: number;
  /** Height of the top of her hips as modelled. Below it the skirt moves, and it never rises above that line, wherever it is by then. */
  hips: number;
  /** How far its folds stand out from its chains, in metres: at the first bone and at the hem. */
  folds: [number, number];
  /** Lowest place of the hem above the floor. */
  floor: number;
  /** How thick what it lies on is, folds included, in metres: thigh at hip and knee, shin at knee and ankle, pelvis, forearm and hand. */
  over: { thigh: [number, number]; shin: [number, number]; hips: number; arm: number };
  /** The same for trousers under it: how much more. */
  trousers: number;
}

/** The bones of its chains, and the points of each at rest: where it hangs on her, and one at each bone. */
export function chainsOf({ name, chains, top }: Skirt, rest: Map<string, THREE.Vector3>) {
  return Array.from({ length: chains }, (_, i) => {
    const bones = [...rest.keys()].filter((n) => n.startsWith(`${name}${i}_`));
    const shape = bones.map((n) => rest.get(n)!.clone());
    shape.unshift(shape[0].clone().sub(shape[1]).multiplyScalar(top).add(shape[0]));
    return { bones, shape };
  });
}

export const SKIRTS: Record<string, Skirt> = {
  // Light cotton: follows her hips at once and settles within a beat.
  sundress: {
    name: 'skirt', chains: 12, top: 0.87, pull: [260, 90], drag: 5, hang: 0.9, bend: 0.5, firm: true, linked: 24,
    gap: [0.7, 1.15], follow: 0.75, flare: [0.5, 8], open: 0.9, tent: 0.9, along: 0.95, hips: 0.932, folds: [0.012, 0.022], floor: 0.012,
    over: { thigh: [0.102, 0.07], shin: [0.068, 0.045], hips: 0.105, arm: 0.04 }, trousers: 0.012,
  },
};
