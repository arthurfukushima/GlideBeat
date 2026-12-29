// Turns a pose into the joints of a body. Enemies blend between joints, which is far cheaper than
// rebuilding a body like the player's every frame.

import * as THREE from 'three';
import { type Bones, BONES, J, JOINTS, kneeOf, solve } from '../dancer/joints.ts';
import { type FootPose, type HandPose, POSES, type V3 } from '../dancer/poses.ts';

export { J, JOINTS };

const DEG = Math.PI / 180;
const v = (a?: V3) => new THREE.Vector3(...(a ?? [0, 0, 0]));
/** Seen from the joint it hangs on. `side` is -1 for the left one of a pair. */
const at = ([x, y, z]: readonly [number, number, number], side = 1) => new THREE.Vector3(x * side, y, z);
const turn = (r: V3) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'YXZ'));

function build(name: string, B: Bones): THREE.Vector3[] {
  const pose = POSES[name];
  if (!pose) throw new Error(`Unknown pose "${name}"`);
  const out = Array.from({ length: JOINTS }, () => v());

  const feet = [pose.fl, pose.fr].map((f: FootPose) => {
    const q = turn([f.toe, f.yaw, 0]);
    const pivot = f.toe >= 0 ? 0.09 : -0.04;
    const ankle = v([0, B.ankle, -pivot]).applyQuaternion(q).add(v([f.x + Math.sin(f.yaw * DEG) * pivot, f.up, f.z + Math.cos(f.yaw * DEG) * pivot]));
    return { ankle, toe: at(B.toe).applyQuaternion(q).add(ankle), yaw: f.yaw * DEG };
  });

  const hip = v([pose.hip[0], B.hipY + pose.hip[1], pose.hip[2]]);
  const reach = (B.thigh + B.shin) * 0.994;
  feet.forEach(({ ankle }, i) => {
    const dx = ankle.x - (hip.x + (i ? 1 : -1) * B.leg[0]);
    const dz = ankle.z - hip.z;
    hip.y = Math.min(hip.y, ankle.y + Math.sqrt(Math.max(0.02, reach * reach - dx * dx - dz * dz)) - B.leg[1]);
  });
  const qh = turn(pose.hipR);
  const qc = qh.clone().multiply(turn(pose.chest));
  const waist = at(B.waist).applyQuaternion(qh).add(hip);
  const chest = v([0, 0.18, 0]).applyQuaternion(qc).add(waist);
  const neck = at(B.neck).applyQuaternion(qc).add(waist);
  const qn = qc.clone().slerp(new THREE.Quaternion(), 0.45).multiply(turn(pose.head));
  const head = at(B.head).applyQuaternion(qn).add(neck);
  out[J.hip] = hip;
  out[J.waist] = waist;
  out[J.neck] = neck;
  out[J.head] = head;
  out[J.face] = v([0, 0, 0.2]).applyQuaternion(qn).add(head);
  out[J.crown] = v([0, 0.2, 0]).applyQuaternion(qn).add(head);

  [pose.hl, pose.hr].forEach((h: HandPose, i) => {
    const side = i ? 1 : -1;
    const lift = h.from === 'sh' ? Math.min(1, Math.max(0, h.at[1])) : 0;
    const shoulder = at(B.shoulder, side).add(v([side * lift * -0.012, lift * 0.035, 0])).applyQuaternion(qc).add(waist);
    const hand = v(h.at);
    if (h.from === 'sh') hand.multiplyScalar(B.upper + B.fore).add(shoulder);
    else if (h.from === 'hip') hand.applyQuaternion(qh).add(hip);
    else if (h.from === 'head') hand.multiplyScalar(0.92).add(head);
    else if (h.from === 'chest') hand.add(chest);
    out[J.shoulder + i] = shoulder;
    solve(shoulder, hand, B.upper, B.fore, v(h.elbow), out[J.elbow + i], out[J.wrist + i]);
    const leg = at(B.leg, side).applyQuaternion(qh).add(hip);
    const { ankle, toe, yaw } = feet[i];
    out[J.leg + i] = leg;
    solve(leg, ankle, B.thigh, B.shin, kneeOf(v().subVectors(ankle, leg), yaw, v()), out[J.knee + i], out[J.ankle + i]);
    out[J.toe + i] = toe;
  });
  return out;
}

const cache = new Map<Bones, Map<string, THREE.Vector3[]>>();
/** Joints of a pose, standing at the origin and facing +z. Shared: copy before changing. */
export function figure(name: string, bones = BONES) {
  let known = cache.get(bones);
  if (!known) cache.set(bones, (known = new Map()));
  let f = known.get(name);
  if (!f) known.set(name, (f = build(name, bones)));
  return f;
}
