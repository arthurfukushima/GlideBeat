import * as THREE from 'three';
import type { HairColor, HairStyle } from './wardrobe.ts';

export const HEAD_R = 0.155;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Turns a sphere point into the head shape: high cheeks, slim jaw. */
function shape(v: THREE.Vector3) {
  const low = smooth(0.02, -0.15, v.y);
  v.x *= 1.0 - 0.37 * low;
  v.z *= 0.98 - 0.12 * low;
  if (v.z > 0) v.z += 0.012 * low;
  v.y *= 1.04;
  return v;
}

function deform(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    shape(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export const skullGeometry = () => deform(new THREE.SphereGeometry(HEAD_R, 40, 28));

/** Front patch of the head that carries the drawn face. */
export function faceGeometry() {
  const half = 0.98;
  // SphereGeometry starts at -x and turns through +z at phi = PI/2.
  return deform(new THREE.SphereGeometry(HEAD_R * 1.006, 32, 28, Math.PI / 2 - half, half * 2, 0.86, 1.6));
}

const HANG = 1.62;

/** One-piece hair shell with pointed bangs. The style sets how long it is all the way round.
 *  Under a cap the top is pressed flat. */
export function hairGeometry(style: HairStyle, color: HairColor, underCap = false) {
  const cols = 132;
  const rows = 18;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const root = new THREE.Color(color.root);
  const tip = new THREE.Color(color.mid);
  const { front, lock, ear, back } = style.edge;
  const c = new THREE.Color();
  for (let j = 0; j <= cols; j++) {
    const a = (j / cols) * Math.PI * 2 - Math.PI; // 0 = front
    const f = Math.abs(a);
    // Hairline measured from the crown: short over the forehead, long at the sides and back.
    let edge = front + 0.16 * smooth(0.25, 0.8, f) + lock * smooth(0.86, 1.1, f) - ear * smooth(1.32, 1.6, f) + back * smooth(1.7, 2.6, f);
    const spikes = f < 0.9 ? 0.27 : f < 1.5 ? 0.2 : 0.1;
    const saw = Math.abs((((a * 2.35 + 0.18 + 40) % 1) + 1) % 1 - 0.5) * 2;
    edge += spikes * style.spike * (saw - 0.5);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows;
      const th = u * edge;
      const puff = 1.105 + 0.05 * Math.sin(Math.min(1, u * 1.1) * Math.PI) - 0.085 * smooth(0.82, 1, u) + 0.012 * Math.cos(a * 14) * smooth(0.3, 0.8, u);
      const press = underCap ? 1 - smooth(1.05, 1.5, th) : 0;
      // Hanging hair leaves the head at its widest point and falls straight.
      const fall = style.hang ? Math.max(0, th - HANG) : 0;
      v.setFromSphericalCoords(HEAD_R * (mix(puff, 1.04, press) + 0.05 * smooth(0, 0.4, fall)), th - fall, a);
      shape(v);
      v.y -= fall * HEAD_R * 1.25;
      if (f < 1.2) v.z += 0.012 * smooth(0.45, 0.8, u) * (1 - press);
      pos.push(v.x, v.y, v.z);
      c.lerpColors(root, tip, u * u);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < cols; j++) {
    for (let i = 0; i < rows; i++) {
      const p = j * (rows + 1) + i;
      const q = p + rows + 1;
      idx.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ringColor', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Crown of a cap, a little bigger than the hair, tipped back so the fringe shows. */
export function capGeometry() {
  const g = deform(new THREE.SphereGeometry(HEAD_R * 1.15, 40, 14, 0, Math.PI * 2, 0, 1.42));
  return g.rotateX(-0.2).scale(1, 1.06, 1.03).translate(0, 0.002, -0.002);
}

export function brimGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 0.07, 32, 1).scale(0.132, 0.12, 0.15);
  const p = g.attributes.position;
  // Curve the sides down.
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - p.getX(i) ** 2 * 2);
  g.computeVertexNormals();
  return g.rotateX(0.2).translate(0, 0.086, 0.135);
}

/** One cat ear standing on the headphone band. `s` scales it, for the glowing inside. */
export function earGeometry(side: number, s = 1) {
  return new THREE.ConeGeometry(0.05 * s, 0.082 * s, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.42).translate(0, 0.036 * s, s < 1 ? 0.011 : 0).rotateZ(side * -0.5).translate(side * 0.098, 0.158, -0.012);
}

const LENS = { x: 0.06, y: -0.004, z: 0.148, turn: 0.32 };
/** Glasses parts for one side: lens, rim and the arm back to the ear. */
export function glassesGeometry(side: number, round: boolean) {
  const place = (g: THREE.BufferGeometry) => g.rotateY(side * LENS.turn).translate(side * LENS.x, LENS.y, LENS.z + 0.008);
  const [w, h] = round ? [1, 1] : [1.12, 0.78];
  return {
    lens: place(new THREE.CylinderGeometry(0.043, 0.043, 0.006, 28).rotateX(Math.PI / 2).scale(w, h, 1)),
    rim: place(new THREE.TorusGeometry(0.044, 0.0042, 8, 32).scale(w, h, 1)),
    arm: new THREE.CylinderGeometry(0.0038, 0.0038, 0.16, 6).rotateX(Math.PI / 2).rotateY(side * -0.33).translate(side * 0.134, LENS.y + 0.006, 0.066),
  };
}

export const bridgeGeometry = () => new THREE.CylinderGeometry(0.0038, 0.0038, 0.036, 6).rotateZ(Math.PI / 2).translate(0, LENS.y + 0.008, LENS.z + 0.018);
