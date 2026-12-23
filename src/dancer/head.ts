import * as THREE from 'three';

export const HEAD_R = 0.155;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Turns a sphere point into the head shape: soft cheeks, small chin. */
function shape(v: THREE.Vector3) {
  const low = smooth(0.02, -0.15, v.y);
  v.x *= 1.02 - 0.34 * low;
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

/** One-piece hair shell with pointed bangs and longer strands beside the face. */
export function hairGeometry() {
  const cols = 132;
  const rows = 18;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const root = new THREE.Color('#7a35e0');
  const tip = new THREE.Color('#c05cff');
  const c = new THREE.Color();
  for (let j = 0; j <= cols; j++) {
    const a = (j / cols) * Math.PI * 2 - Math.PI; // 0 = front
    const f = Math.abs(a);
    // Hairline measured from the crown: short over the forehead, long at the sides and back.
    let edge = 1.13 + 0.16 * smooth(0.25, 0.8, f) + 0.95 * smooth(0.86, 1.1, f) - 0.55 * smooth(1.32, 1.6, f) + 0.55 * smooth(1.7, 2.6, f);
    const spikes = f < 0.9 ? 0.27 : f < 1.5 ? 0.2 : 0.1;
    const saw = Math.abs((((a * 2.35 + 0.18 + 40) % 1) + 1) % 1 - 0.5) * 2;
    edge += spikes * (saw - 0.5);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows;
      const th = u * edge;
      const puff = 1.105 + 0.05 * Math.sin(Math.min(1, u * 1.1) * Math.PI) - 0.085 * smooth(0.82, 1, u) + 0.012 * Math.cos(a * 14) * smooth(0.3, 0.8, u);
      v.setFromSphericalCoords(HEAD_R * puff, th, a);
      shape(v);
      if (f < 1.2) v.z += 0.012 * smooth(0.45, 0.8, u);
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
