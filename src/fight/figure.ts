// Turns a pose into the joints of a body. Enemies blend between joints, which is far cheaper than
// rebuilding a body like the player's every frame.

import * as THREE from 'three';
import { BONES, solve } from '../dancer/dancer.ts';
import { type FootPose, type HandPose, POSES, type V3 } from '../dancer/poses.ts';

/** Where each joint is in a figure. Pairs are left, then right. */
export const J = { hip: 0, waist: 1, neck: 2, head: 3, face: 4, crown: 5, shoulder: 6, elbow: 8, wrist: 10, leg: 12, knee: 14, ankle: 16, toe: 18 } as const;
export const JOINTS = 20;

const DEG = Math.PI / 180;
const ARM = BONES.upper + BONES.fore;
const v = (a?: V3) => new THREE.Vector3(...(a ?? [0, 0, 0]));
const turn = (r: V3) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'YXZ'));

function build(name: string): THREE.Vector3[] {
  const pose = POSES[name];
  if (!pose) throw new Error(`Unknown pose "${name}"`);
  const out = Array.from({ length: JOINTS }, () => v());

  const feet = [pose.fl, pose.fr].map((f: FootPose) => {
    const q = turn([f.toe, f.yaw, 0]);
    const pivot = f.toe >= 0 ? 0.09 : -0.04;
    const ankle = v([0, BONES.ankle, -pivot]).applyQuaternion(q).add(v([f.x + Math.sin(f.yaw * DEG) * pivot, f.up, f.z + Math.cos(f.yaw * DEG) * pivot]));
    return { ankle, toe: v([0, -0.045, 0.13]).applyQuaternion(q).add(ankle), yaw: f.yaw * DEG };
  });

  const hip = v([pose.hip[0], BONES.hipY + pose.hip[1], pose.hip[2]]);
  const reach = (BONES.thigh + BONES.shin) * 0.994;
  feet.forEach(({ ankle }, i) => {
    const dx = ankle.x - (hip.x + (i ? 0.082 : -0.082));
    const dz = ankle.z - hip.z;
    hip.y = Math.min(hip.y, ankle.y + Math.sqrt(Math.max(0.02, reach * reach - dx * dx - dz * dz)) + 0.035);
  });
  const qh = turn(pose.hipR);
  const qc = qh.clone().multiply(turn(pose.chest));
  const waist = v([0, 0.1, 0]).applyQuaternion(qh).add(hip);
  const chest = v([0, 0.18, 0]).applyQuaternion(qc).add(waist);
  const neck = v([0, 0.33, 0]).applyQuaternion(qc).add(waist);
  const qn = qc.clone().slerp(new THREE.Quaternion(), 0.45).multiply(turn(pose.head));
  const head = v([0, 0.155, 0.012]).applyQuaternion(qn).add(neck);
  out[J.hip] = hip;
  out[J.waist] = waist;
  out[J.neck] = neck;
  out[J.head] = head;
  out[J.face] = v([0, 0, 0.2]).applyQuaternion(qn).add(head);
  out[J.crown] = v([0, 0.2, 0]).applyQuaternion(qn).add(head);

  [pose.hl, pose.hr].forEach((h: HandPose, i) => {
    const side = i ? 1 : -1;
    const lift = h.from === 'sh' ? Math.min(1, Math.max(0, h.at[1])) : 0;
    const shoulder = v([side * (0.142 - lift * 0.012), 0.275 + lift * 0.035, 0]).applyQuaternion(qc).add(waist);
    const at = v(h.at);
    if (h.from === 'sh') at.multiplyScalar(ARM).add(shoulder);
    else if (h.from === 'hip') at.applyQuaternion(qh).add(hip);
    else if (h.from === 'head') at.multiplyScalar(0.92).add(head);
    else if (h.from === 'chest') at.add(chest);
    out[J.shoulder + i] = shoulder;
    solve(shoulder, at, BONES.upper, BONES.fore, v(h.elbow), out[J.elbow + i], out[J.wrist + i]);
    const leg = v([side * 0.082, -0.035, 0]).applyQuaternion(qh).add(hip);
    const { ankle, toe, yaw } = feet[i];
    out[J.leg + i] = leg;
    solve(leg, ankle, BONES.thigh, BONES.shin, v([Math.sin(yaw) * 1.1, 0.25, Math.cos(yaw)]), out[J.knee + i], out[J.ankle + i]);
    out[J.toe + i] = toe;
  });
  return out;
}

const cache = new Map<string, THREE.Vector3[]>();
/** Joints of a pose, standing at the origin and facing +z. Shared: copy before changing. */
export function figure(name: string) {
  let f = cache.get(name);
  if (!f) cache.set(name, (f = build(name)));
  return f;
}
