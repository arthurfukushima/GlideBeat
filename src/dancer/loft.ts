import * as THREE from 'three';

/**
 * A tube through a list of elliptical rings that can be reshaped every frame.
 * Arms, legs, torso, jacket and hair are all lofts, so joints bend without seams.
 */
export class Loft {
  readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly rings: number;
  private readonly segs: number;
  private readonly arc: [number, number] | null;
  private r = 0;

  /**
   * `arc` leaves the tube open between two angles (radians, 0 = +x side, PI/2 = front).
   * `stripe` paints one line along the tube at a fraction of the way round.
   */
  constructor(rings: number, segs: number, o: { arc?: [number, number]; colors?: THREE.ColorRepresentation[]; stripe?: { at: number; color: THREE.ColorRepresentation } } = {}) {
    this.rings = rings;
    this.segs = segs;
    this.arc = o.arc ?? null;
    const cols = this.arc ? segs + 1 : segs;
    this.pos = new Float32Array(rings * cols * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * cols + j;
        const b = i * cols + ((j + 1) % cols);
        index.push(a, a + cols, b, b, a + cols, b + cols);
      }
    }
    this.geo.setIndex(index);
    if (o.colors) {
      const c = new Float32Array(rings * cols * 3);
      for (let i = 0; i < rings; i++) {
        const col = new THREE.Color(o.colors[Math.min(i, o.colors.length - 1)]);
        const line = o.stripe ? new THREE.Color(o.stripe.color) : null;
        for (let j = 0; j < cols; j++) (line && j === Math.round(o.stripe!.at * segs) % segs ? line : col).toArray(c, (i * cols + j) * 3);
      }
      this.geo.setAttribute('ringColor', new THREE.BufferAttribute(c, 3));
    }
  }

  begin() {
    this.r = 0;
  }

  /** Adds a ring at `p` with unit axes `x` (side) and `z` (front). */
  ring(p: THREE.Vector3, x: THREE.Vector3, z: THREE.Vector3, rx: number, rz: number) {
    const cols = this.arc ? this.segs + 1 : this.segs;
    let k = this.r++ * cols * 3;
    for (let j = 0; j < cols; j++) {
      const a = this.arc ? this.arc[0] + ((this.arc[1] - this.arc[0]) * j) / this.segs : (j / this.segs) * Math.PI * 2;
      const c = Math.cos(a) * rx;
      const s = Math.sin(a) * rz;
      this.pos[k++] = p.x + x.x * c + z.x * s;
      this.pos[k++] = p.y + x.y * c + z.y * s;
      this.pos[k++] = p.z + x.z * c + z.z * s;
    }
  }

  end() {
    if (this.r !== this.rings) throw new Error(`Loft expected ${this.rings} rings, got ${this.r}`);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

const tan = new THREE.Vector3();
const ax = new THREE.Vector3();
const az = new THREE.Vector3();

/** Round tube along a polyline. `side` hints the ring orientation. */
export function tube(loft: Loft, pts: THREE.Vector3[], radii: number[], side: THREE.Vector3) {
  loft.begin();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    tan.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    ax.copy(side).addScaledVector(tan, -side.dot(tan));
    if (ax.lengthSq() < 1e-5) ax.set(tan.y, tan.z, tan.x).addScaledVector(tan, -(tan.y * tan.x + tan.z * tan.y + tan.x * tan.z));
    ax.normalize();
    az.crossVectors(ax, tan);
    loft.ring(pts[i], ax, az, radii[i], radii[i]);
  }
  loft.end();
}
