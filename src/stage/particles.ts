import * as THREE from 'three';

/** How far the scene ran ahead of whatever doesn't move along with it, in metres. */
export interface Moved { x: number; z: number; y?: number }
const STILL: Moved = { x: 0, z: 0 };

const COLORS = ['#ff5fa8', '#5ff0ff', '#ffd45e', '#9d7bff', '#7dff9b', '#ff9a5e'];

/** Tumbling paper confetti, drawn with one instanced mesh. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly n: number;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly r: Float32Array;
  private readonly life: Float32Array;
  private next = 0;
  private alive = 0;
  private readonly o = new THREE.Object3D();

  constructor(n = 220) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.r = new Float32Array(n * 2);
    this.life = new Float32Array(n);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.045, 0.028), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
  }

  /** `rain` drops from above; otherwise two cannons fire from the sides. */
  burst(count: number, rain = false) {
    for (let k = 0; k < count; k++) {
      const i = this.next++ % this.n;
      const side = k % 2 ? 1 : -1;
      if (rain) {
        this.p.set([(Math.random() - 0.5) * 3, 2.4 + Math.random() * 1.6, (Math.random() - 0.4) * 1.8], i * 3);
        this.v.set([(Math.random() - 0.5) * 0.4, -0.4, (Math.random() - 0.5) * 0.3], i * 3);
      } else {
        this.p.set([side * 1.25, 0.05, 0.1 + Math.random() * 0.4], i * 3);
        this.v.set([-side * (0.4 + Math.random() * 1.5), 3.4 + Math.random() * 2.6, (Math.random() - 0.5) * 1.2], i * 3);
      }
      this.r.set([Math.random() * 6, 4 + Math.random() * 8], i * 2);
      this.life[i] = 3.5 + Math.random() * 1.5;
    }
    this.alive = 6;
    this.mesh.visible = true;
  }

  /** Draws the (empty) mesh for a moment so its shader is ready before the first burst. */
  warm() {
    this.alive = Math.max(this.alive, 0.4);
    this.mesh.visible = true;
  }

  update(dt: number, moved = STILL) {
    if (this.alive <= 0) return;
    this.alive -= dt;
    this.mesh.visible = this.alive > 0;
    const { p, v, r, life, o } = this;
    for (let i = 0; i < this.n; i++) {
      life[i] -= dt;
      const k = i * 3;
      const drag = Math.exp(-dt * 1.9);
      v[k] *= drag;
      v[k + 1] = v[k + 1] * drag - 1.9 * dt;
      v[k + 2] *= drag;
      p[k] += (v[k] + Math.sin(r[i * 2] * 0.7 + i) * 0.22) * dt + moved.x;
      p[k + 1] += v[k + 1] * dt + (moved.y ?? 0);
      p[k + 2] += v[k + 2] * dt + moved.z;
      r[i * 2] += r[i * 2 + 1] * dt;
      o.position.set(p[k], p[k + 1], p[k + 2]);
      o.rotation.set(r[i * 2], r[i * 2] * 0.7 + i, i);
      o.scale.setScalar(life[i] > 0 && p[k + 1] > 0 ? Math.min(1, life[i] * 2) : 0);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Cold-spark fountains at the front corners, plus slow floating dust. */
export class Sparks {
  readonly points: THREE.Points;
  private readonly n = 260;
  private readonly dust = 60;
  private readonly pos = new Float32Array(260 * 3);
  private readonly vel = new Float32Array(260 * 3);
  private readonly fade = new Float32Array(260);
  private next = 0;
  private jet = 0;
  readonly color = { value: new THREE.Color('#ffd9a0') };
  readonly scale = { value: 400 };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('fade', new THREE.BufferAttribute(this.fade, 1));
    for (let i = this.n - this.dust; i < this.n; i++) {
      this.pos.set([(Math.random() - 0.5) * 3.6, Math.random() * 2.6, (Math.random() - 0.6) * 2.6], i * 3);
      this.fade[i] = 0.12 + Math.random() * 0.2;
    }
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uColor: this.color, uScale: this.scale },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float fade; varying float vF; uniform float uScale;
        void main(){ vF = fade; vec4 m = modelViewMatrix * vec4(position,1.0); gl_PointSize = uScale * (0.012 + 0.02 * fade) / -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `varying float vF; uniform vec3 uColor;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.4) * vF * smoothstep(1.0, 0.0, d), 1.0);
        #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
  }

  fire(seconds: number) {
    this.jet = Math.max(this.jet, seconds);
  }

  update(dt: number, time: number, moved = STILL) {
    const live = this.n - this.dust;
    if (this.jet > 0) {
      this.jet -= dt;
      for (let k = 0; k < Math.ceil(dt * 260); k++) {
        const i = this.next++ % live;
        const s = k % 2 ? 1 : -1;
        this.pos.set([s * 1.12, 0.02, 0.15], i * 3);
        this.vel.set([(Math.random() - 0.5) * 0.7, 2.6 + Math.random() * 1.7, (Math.random() - 0.5) * 0.7], i * 3);
        this.fade[i] = 1;
      }
    }
    for (let i = 0; i < live; i++) {
      if (this.fade[i] <= 0) continue;
      this.fade[i] = Math.max(0, this.fade[i] - dt * 1.35);
      const k = i * 3;
      this.vel[k + 1] -= 4.4 * dt;
      for (let a = 0; a < 3; a++) this.pos[k + a] += this.vel[k + a] * dt;
      this.pos[k] += moved.x;
      this.pos[k + 1] += moved.y ?? 0;
      this.pos[k + 2] += moved.z;
    }
    for (let i = live; i < this.n; i++) {
      const k = i * 3;
      this.pos[k] += Math.sin(time * 0.3 + i) * 0.03 * dt;
      this.pos[k + 1] += 0.05 * dt;
      if (this.pos[k + 1] > 2.7) this.pos[k + 1] = 0;
      this.pos[k] += moved.x;
      this.pos[k + 2] += moved.z;
      // Dust that has gone by turns up again further ahead.
      if (this.pos[k + 2] > 1) this.pos[k + 2] -= 7;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.fade.needsUpdate = true;
  }
}

/** Star bursts, shock rings and flying scraps where blows land. */
export class Impacts {
  readonly points: THREE.Points;
  private readonly n = 260;
  private readonly pos = new Float32Array(260 * 3);
  private readonly vel = new Float32Array(260 * 3);
  private readonly tint = new Float32Array(260 * 3);
  /** Kind (0 scrap, 1 star, 2 ring), age from 0 to 1, size in metres, turn. */
  private readonly look = new Float32Array(260 * 4);
  private readonly speed = new Float32Array(260);
  private next = 0;
  private readonly c = new THREE.Color();
  readonly scale = { value: 400 };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 4));
    for (let i = 0; i < this.n; i++) this.look[i * 4 + 1] = 1;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: this.scale },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 tint; attribute vec4 look; varying vec3 vC; varying vec4 vL; uniform float uScale;
        void main(){ vC = tint; vL = look; vec4 m = modelViewMatrix * vec4(position, 1.0);
          float grow = look.x > 1.5 ? 0.3 + 0.7 * sqrt(look.y) : look.x > 0.5 ? 0.75 + 0.25 * sqrt(look.y) : 1.0 - look.y;
          gl_PointSize = look.y >= 1.0 ? 0.0 : uScale * look.z * grow / -m.z;
          gl_Position = look.y >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * m; }`,
      fragmentShader: `varying vec3 vC; varying vec4 vL;
        void main(){
          vec2 q = gl_PointCoord * 2.0 - 1.0; float d = length(q); float fade = 1.0 - vL.y; float s;
          if (vL.x > 1.5) s = smoothstep(0.16 * fade + 0.02, 0.0, abs(d - 0.8)) * fade;
          else if (vL.x > 0.5) {
            float a = atan(q.y, q.x) + vL.w;
            float edge = 0.3 + 0.62 * pow(abs(cos(a * 2.5)), 7.0) + 0.2 * pow(abs(sin(a * 4.5)), 9.0);
            s = smoothstep(edge, edge * 0.45, d) * fade * 1.5;
          } else s = smoothstep(1.0, 0.1, d) * 1.2;
          gl_FragColor = vec4(mix(vC, vec3(1.0), clamp(s * 0.75 - 0.2, 0.0, 1.0)) * s, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
  }

  private put(kind: number, at: [number, number, number], v: [number, number, number], size: number, seconds: number) {
    const i = this.next++ % this.n;
    this.pos.set(at, i * 3);
    this.vel.set(v, i * 3);
    this.c.toArray(this.tint, i * 3);
    this.look.set([kind, 0, size, Math.random() * 6], i * 4);
    this.speed[i] = 1 / seconds;
  }

  /** `star` is the size of the flash in the middle, from 0 to 1. */
  burst(x: number, y: number, z: number, power: number, color: THREE.ColorRepresentation, calm = false, star = 1) {
    this.c.set(color);
    const at: [number, number, number] = [x, y, z];
    if (star) this.put(1, at, [0, 0, 0], (calm ? 0.5 : 0.72) * Math.min(1.35, power) * star, 0.16);
    for (let i = 0; i < (calm ? 4 : 11) * power; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.2 + Math.random() * 3.2 * power;
      this.put(0, at, [Math.cos(a) * s, Math.sin(a) * s + 0.8, (Math.random() - 0.3) * s], 0.05 + Math.random() * 0.05, 0.3 + Math.random() * 0.3);
    }
  }

  /** A ring that opens up where a blow is stopped. */
  ring(x: number, y: number, z: number, size: number, color: THREE.ColorRepresentation) {
    this.c.set(color);
    this.put(2, [x, y, z], [0, 0, 0], size, 0.22);
  }

  /** A line of light from one place to another. */
  streak(x: number, z: number, tx: number, tz: number, y: number, color: THREE.ColorRepresentation) {
    this.c.set(color);
    const n = Math.min(14, Math.ceil(Math.hypot(tx - x, tz - z) * 8));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      this.put(0, [x + (tx - x) * u, y, z + (tz - z) * u], [(tx - x) * 1.6, 1.1, (tz - z) * 1.6], 0.1 + 0.14 * u, 0.13 + 0.12 * u);
    }
  }

  update(dt: number, moved = STILL) {
    for (let i = 0; i < this.n; i++) {
      const l = i * 4 + 1;
      if (this.look[l] >= 1) continue;
      this.look[l] = Math.min(1, this.look[l] + dt * this.speed[i]);
      this.pos[i * 3] += moved.x;
      this.pos[i * 3 + 1] += moved.y ?? 0;
      this.pos[i * 3 + 2] += moved.z;
      if (this.look[l - 1] > 0) continue;
      const k = i * 3;
      const drag = Math.exp(-dt * 3.5);
      for (let a = 0; a < 3; a++) {
        this.vel[k + a] *= drag;
        this.pos[k + a] += this.vel[k + a] * dt;
      }
      this.vel[k + 1] -= 5 * dt;
    }
    for (const name of ['position', 'tint', 'look']) this.points.geometry.attributes[name].needsUpdate = true;
  }
}
