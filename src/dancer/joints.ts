// The skeleton as the fight sees it: which joint is where in a list, and how long the bones are.
// Needs no model files, so the rules of the fight can be tested without them.

import * as THREE from 'three';

/** Where each joint is in a list of them. Pairs are left, then right. */
export const J = { hip: 0, waist: 1, neck: 2, head: 3, face: 4, crown: 5, shoulder: 6, elbow: 8, wrist: 10, leg: 12, knee: 14, ankle: 16, toe: 18 } as const;
export const JOINTS = 20;

/** Measures of a body in metres. Places are seen from the joint they hang on, for the right side. */
export interface Bones {
  hipY: number; ankle: number; thigh: number; shin: number; upper: number; fore: number;
  /** From the hips to the waist and the leg. */
  waist: readonly [number, number, number]; leg: readonly [number, number, number];
  /** From the waist to the neck and the shoulder, and from the neck to the middle of the head. */
  neck: readonly [number, number, number]; shoulder: readonly [number, number, number]; head: readonly [number, number, number];
  /** From the ankle to the front of the foot. */
  toe: readonly [number, number, number];
}
/** The shadows and the boss. */
export const BONES: Bones = {
  hipY: 0.85, ankle: 0.085, thigh: 0.378, shin: 0.373, upper: 0.225, fore: 0.215,
  waist: [0, 0.1, 0], leg: [0.082, -0.035, 0], neck: [0, 0.33, 0], shoulder: [0.142, 0.275, 0], head: [0, 0.155, 0.012], toe: [0, -0.045, 0.13],
};
/** Hers, as in dancer.glb. */
export const HER_BONES: Bones = {
  hipY: 0.8504, ankle: 0.1094, thigh: 0.3642, shin: 0.342, upper: 0.224, fore: 0.2031,
  waist: [0, 0.0992, 0.0086], leg: [0.082, -0.036, 0.0029], neck: [0, 0.3051, -0.023], shoulder: [0.1237, 0.2605, -0.0403], head: [0, 0.1817, 0.0155], toe: [0.0043, -0.0864, 0.1237],
};

/** Whoever leads the limbs of a body: given its joints in the scene, moves the ends of arms and legs, then the body. */
export interface Lead {
  /** Where the wrist or ankle of a limb (its number in the list) has to go, into `out`. False to leave it alone. */
  limb(end: number, joints: readonly THREE.Vector3[], out: THREE.Vector3): boolean;
  /** Metres the whole body has to move for the limbs to arrive, into `out`. */
  body(joints: readonly THREE.Vector3[], out: THREE.Vector3): boolean;
}

const along = new THREE.Vector3(), aside = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0), swing = new THREE.Quaternion();
/** Which way a knee points: ahead where the foot does while the leg hangs, and turned with the leg when that is raised. So the knee of a leg kicked
 *  forwards points up, and that of one behind her down. `leg`: from hip to ankle. `yaw`: of the foot, in radians. */
export function kneeOf(leg: THREE.Vector3, yaw: number, out: THREE.Vector3) {
  swing.setFromUnitVectors(DOWN, along.copy(leg).normalize());
  return out.set(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(swing);
}

/** Two-bone inverse kinematics: writes the middle joint and the reachable end point. `from` and `to` must not be the outputs. */
export function solve(from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) {
  along.subVectors(to, from);
  const d = Math.min((a + b) * 0.998, Math.max(Math.abs(a - b) + 0.02, along.length()));
  along.normalize();
  end.copy(from).addScaledVector(along, d);
  const x = (a * a - b * b + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, a * a - x * x));
  aside.copy(pole).addScaledVector(along, -pole.dot(along));
  if (aside.lengthSq() < 1e-4) aside.set(0, 0, 1).addScaledVector(along, -along.z);
  aside.normalize();
  mid.copy(from).addScaledVector(along, x).addScaledVector(aside, off);
}
