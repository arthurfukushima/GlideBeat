// Where a blow meets a body. Limbs end in a ball (a fist, a knee, a heel) and bodies are made of capsules
// between joints, so "touching" is exact. Used to work out how far apart two poses have to stand, and in
// every frame to bring a fist to the forearm that stops it.

import * as THREE from 'three';
import { type Bones, BONES, HER_BONES } from '../dancer/joints.ts';
import type { V3 } from '../dancer/poses.ts';
import { figure, J } from './figure.ts';

/** `side` 0 is the leading side of the body, 1 the one further back. */
export interface Limb { kind: 'hand' | 'elbow' | 'knee' | 'foot'; side: 0 | 1 }
export type Part = 'head' | 'chest' | 'belly' | 'arm0' | 'arm1' | 'shin0' | 'shin1';

/** How big a fighter is, how thick for that size, whether the poses are used mirrored, and the skeleton at size 1. */
export interface Build { size: number; bulk: number; mirrored: boolean; bones: Bones }
/** Both turn their chest to the camera: she faces right with the mirrored poses, he faces left. */
export const HER: Build = { size: 1, bulk: 1, mirrored: true, bones: HER_BONES };
export const HIM: Build = { size: 1.2, bulk: 1.28, mirrored: false, bones: BONES };

export const poseOf = (b: Build, name: string, air = false) => `${name}${b.mirrored ? 'R' : ''}${air ? '~' : ''}`;
/** The joint of a pair that is on the leading (0) or the other side (1). */
export const sideOf = (b: Build, side: 0 | 1): 0 | 1 => (b.mirrored ? (1 - side) as 0 | 1 : side);

/** The bones that carry the ball, how far past the last joint it sits, and its radius. For size 1. */
const BALLS = {
  hand: { root: J.shoulder, mid: J.elbow, end: J.wrist, past: 0.05, r: 0.042 },
  elbow: { root: J.shoulder, mid: J.shoulder, end: J.elbow, past: 0, r: 0.045 },
  knee: { root: J.leg, mid: J.leg, end: J.knee, past: 0.01, r: 0.066 },
  foot: { root: J.leg, mid: J.knee, end: J.ankle, past: 0.045, r: 0.05 },
} as const;

/** Each part runs between two joints, from one share of the way to another, with a radius. */
const PARTS: Record<Part, { a: number; b: number; from: number; to: number; r: number; pair?: true; side?: 0 | 1 }> = {
  head: { a: J.head, b: J.crown, from: -0.25, to: 0.2, r: 0.118 },
  chest: { a: J.waist, b: J.neck, from: 0.3, to: 0.8, r: 0.1 },
  belly: { a: J.hip, b: J.neck, from: 0.12, to: 0.5, r: 0.098 },
  arm0: { a: J.elbow, b: J.wrist, from: 0.1, to: 1, r: 0.036, side: 0 },
  arm1: { a: J.elbow, b: J.wrist, from: 0.1, to: 1, r: 0.036, side: 1 },
  shin0: { a: J.knee, b: J.ankle, from: 0.1, to: 0.9, r: 0.05, side: 0 },
  shin1: { a: J.knee, b: J.ankle, from: 0.1, to: 0.9, r: 0.05, side: 1 },
};

const v = () => new THREE.Vector3();
const A = v(), B = v(), C = v(), N = v(), Q = v(), U = v(), SPOT = v();

export const limbJoints = (b: Build, l: Limb) => {
  const { root, mid, end } = BALLS[l.kind];
  const i = sideOf(b, l.side);
  return { root: root + i, mid: mid + i, end: end + i };
};
export const ballRadius = (b: Build, l: Limb) => BALLS[l.kind].r * b.size * (l.kind === 'elbow' || l.kind === 'knee' ? b.bulk : (1 + b.bulk) / 2);
/** From the last joint of a limb to the middle of its ball. */
export const ballPast = (b: Build, l: Limb) => BALLS[l.kind].past * b.size;

/** The middle of the fist, knee or heel. */
export function ballAt(j: readonly THREE.Vector3[], b: Build, l: Limb, out: THREE.Vector3) {
  const { mid, end } = limbJoints(b, l);
  return out.subVectors(j[end], j[mid]).setLength(ballPast(b, l)).add(j[end]);
}

/** The axis of a body part, into A and B. Returns its radius. */
function capsule(j: readonly THREE.Vector3[], b: Build, part: Part) {
  const p = PARTS[part];
  const i = p.side === undefined ? 0 : sideOf(b, p.side);
  A.lerpVectors(j[p.a + i], j[p.b + i], p.from);
  B.lerpVectors(j[p.a + i], j[p.b + i], p.to);
  return p.r * b.size * b.bulk;
}

/** The closest point to `at` on the line from A to B, into C. */
function closest(at: THREE.Vector3) {
  U.subVectors(B, A);
  const u = Math.min(1, Math.max(0, Q.subVectors(at, A).dot(U) / (U.lengthSq() || 1)));
  C.copy(A).addScaledVector(U, u);
}

/** Metres between the surface of a ball and the nearest of some body parts. Negative when it is inside. */
export function clearance(at: THREE.Vector3, r: number, j: readonly THREE.Vector3[], b: Build, parts: readonly Part[]) {
  let best = Infinity;
  for (const part of parts) {
    const R = capsule(j, b, part);
    closest(at);
    best = Math.min(best, C.distanceTo(at) - R - r);
  }
  return best;
}

/**
 * Where the middle of a ball has to be to touch one of the parts of a body, into `out`. It touches on the
 * side the limb comes from: from its root for a straight blow, or from `side`.
 */
export function meet(at: THREE.Vector3, root: THREE.Vector3, side: THREE.Vector3 | null, r: number, j: readonly THREE.Vector3[], b: Build, parts: readonly Part[], out: THREE.Vector3) {
  let best = Infinity;
  let off = 0;
  for (const part of parts) {
    const R = capsule(j, b, part);
    closest(at);
    if (side) N.copy(side);
    else N.subVectors(root, C);
    U.subVectors(B, A).normalize();
    N.addScaledVector(U, -N.dot(U));
    if (N.lengthSq() < 1e-6) N.set(0, 1, 0);
    C.addScaledVector(N.normalize(), R + r);
    // Of two crossed arms it meets the one in front.
    const d = C.distanceTo(at);
    SPOT.copy(C);
    const cost = d - 4 * Math.min(0, clearance(SPOT, r, j, b, parts) + 0.004);
    if (cost >= best) continue;
    best = cost;
    off = d;
    out.copy(SPOT);
  }
  return off;
}

/** The side a blow comes from, as seen by whoever strikes, turned into the scene. */
export function sideways(from: V3 | undefined, b: Build, yaw: number, out: THREE.Vector3) {
  if (!from) return null;
  return out.set(from[0] * (b.mirrored ? -1 : 1), from[1], from[2]).applyAxisAngle(UP, yaw);
}
const UP = new THREE.Vector3(0, 1, 0);

/** The joints of a pose, for a fighter who stands at (x, y, z) and faces `yaw`. */
export function stand(b: Build, pose: string, z = 0, yaw = 0, y = 0, x = 0) {
  return figure(poseOf(b, pose), b.bones).map((p) => p.clone().multiplyScalar(b.size).applyAxisAngle(UP, yaw).add(Q.set(x, y, z)));
}

export interface Meeting {
  /** Metres between the two, from root to root. */
  gap: number;
  /** Where the ball meets the body, with the striker at the origin facing +z. */
  at: THREE.Vector3;
  /** Metres the limb has to be led away from its pose. */
  off: number;
}

/** How far apart two fighters stand when a blow lands. */
export function meeting(a: Build, pose: string, limb: Limb, from: V3 | undefined, d: Build, answer: string, parts: readonly Part[], lift = 0): Meeting {
  const mine = stand(a, pose, 0, 0, lift);
  const { root } = limbJoints(a, limb);
  const ball = ballAt(mine, a, limb, v());
  const r = ballRadius(a, limb);
  const side = sideways(from, a, 0, v());
  const theirs = stand(d, answer, 0, Math.PI);
  const out = v();
  const place = (gap: number) => meet(ball, mine[root], side, r, theirs.map((p) => p.clone().setZ(p.z + gap)), d, parts, out);
  let gap = 0.8;
  for (let i = 0; i < 12; i++) {
    place(gap);
    gap += ball.z - out.z;
  }
  // Not every point is within reach: closer, then.
  const long = limb.kind === 'elbow' || limb.kind === 'knee' ? Infinity : reachOf(a, limb) * a.size * 0.985 + ballPast(a, limb) * 0.9;
  let off = place(gap);
  while (out.distanceTo(mine[root]) > long && gap > 0.4) off = place((gap -= 0.01));
  return { gap, at: out, off };
}

const reachOf = ({ bones: b }: Build, l: Limb) => (l.kind === 'foot' ? b.thigh + b.shin : b.upper + b.fore);
