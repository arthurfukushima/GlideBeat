import * as THREE from 'three';
import type { DancerModel } from './model.ts';

/** The pouch at her left as a box, seen from its bone, in metres: art/dancer/shorts.py builds it there. The one at her right is its mirror image.
 *  `at`: its middle. `out`: the way off her hip, as x and y. `half`: half its size that way, up and to the front. */
export const POUCH = { at: [0.0242, -0.0426, 0], out: [0.9708, 0.2402], half: [0.0133, 0.05, 0.0439] } as const;
/** Points of its inner side that rest on her: how far below its upper edge, and to the front. */
const LIES = [0.055, 0.076, 0.097].flatMap((down) => [-0.04, 0, 0.04].map((z) => [down, z] as const));
/** A thigh in her shorts is an oval: half as wide and as deep as this. They press in a little. */
const WIDE = 0.0735, DEEP = 0.097;
/** The furthest they tilt, in radians. Beyond that they would stick out like a tray, so they sink in instead. */
const MOST = 0.85;
/** Places along an arm that keep off the pouches: metres past her wrist, and how thick it is there. */
const ARM = [[0.06, 0.04], [0, 0.036], [-0.08, 0.042]] as const;
/** The same in gloves with their cuffs. */
const GLOVED = [[0.06, 0.05], [0, 0.045], [-0.04, 0.05], [-0.08, 0.044]] as const;
/** How far beside a pouch an arm begins to move away. */
const NEAR = 0.05;

const p = new THREE.Vector3(), along = new THREE.Vector3(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** The pouches at her sides. They hang from the belt by their upper edges. A raised thigh pushes them out, and hands on her hips lie on them. */
export class Pouches {
  private readonly sides: { side: number; bone: THREE.Bone; thigh: THREE.Bone; at: THREE.Vector3 }[];
  private readonly hips: THREE.Bone;
  private readonly arm: readonly (readonly [number, number])[];

  constructor(model: DancerModel, gloves = false) {
    this.hips = model.bone('hips');
    this.arm = gloves ? GLOVED : ARM;
    this.sides = (['L', 'R'] as const).map((s, i) => ({ side: i ? 1 : -1, bone: model.bone(`pouch${s}`), thigh: model.bone(`thigh${s}`), at: model.rest.get(`pouch${s}`)!.clone().sub(model.rest.get('hips')!) }));
  }

  /** Once her hips and legs are where they belong. */
  update() {
    const { position, quaternion } = this.hips, [ox, oy] = POUCH.out;
    for (const { side, bone, thigh, at } of this.sides) {
      bone.position.copy(at).applyQuaternion(quaternion).add(position);
      q.copy(thigh.quaternion).invert();
      let tilt = 0;
      for (let k = 0; k < 4; k++) {
        let more = 0;
        for (const [down, z] of LIES) {
          const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)], x = down * (oy * cos + ox * sin), y = down * (oy * sin - ox * cos);
          p.set(side * x, y, z).applyQuaternion(quaternion).add(bone.position).sub(thigh.position).applyQuaternion(q);
          more = Math.max(more, ((1 - Math.hypot(p.x / WIDE, p.z / DEEP, Math.max(0, p.y) / WIDE)) * WIDE) / down);
        }
        tilt = Math.min(1.4, tilt + more);
      }
      bone.quaternion.setFromAxisAngle(Z, side * MOST * Math.tanh(tilt / MOST)).premultiply(quaternion);
    }
  }

  /** How far a hand has to move for it and its arm to lie on a pouch instead of in it, or nothing if they do. The same as Cloth.outside() for a skirt. */
  outside(elbow: THREE.Vector3, wrist: THREE.Vector3, out: THREE.Vector3) {
    const [ox, oy] = POUCH.out, { half, at } = POUCH;
    let most = 0;
    along.subVectors(wrist, elbow).normalize();
    for (const { side, bone } of this.sides) for (const [far, thick] of this.arm) {
      p.copy(wrist).addScaledVector(along, far).sub(bone.position).applyQuaternion(q.copy(bone.quaternion).invert());
      const x = p.x * side - at[0], y = p.y - at[1], off = x * ox + y * oy;
      const near = Math.min(smooth((half[1] + NEAR - Math.abs(y * ox - x * oy)) / NEAR), smooth((half[2] + NEAR - Math.abs(p.z - at[2])) / NEAR)), more = near * (half[0] + thick - off);
      // Far inside is the other side of her.
      if (more <= most || off < -0.1) continue;
      most = more;
      out.set(side * ox, oy, 0).applyQuaternion(bone.quaternion);
    }
    out.multiplyScalar(most);
    return most > 0;
  }
}
