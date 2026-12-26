import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from '../core/store.ts';
import { Dancer } from '../dancer/dancer.ts';
import { look } from '../dancer/materials.ts';
import type { Clothes, DancerFile } from '../dancer/model.ts';
import { hairOf, type Outfit } from '../dancer/wardrobe.ts';
import type { SectionKind } from '../music/score.ts';
import type { Palette } from '../songs/types.ts';
import { Confetti, Sparks } from './particles.ts';
import { BACKDROP, BEAM, FLARE, FLOOR, glow, lights, PANEL, TUBE } from './shaders.ts';

type Level = 'high' | 'medium' | 'low';
/** How the dancer is framed: top half while playing, or full height behind menus. */
export type Shot = 'play' | 'title' | 'select' | 'results' | 'style' | 'styleHair' | 'styleShoes' | 'styleGloves';
/** Metres that must stay visible, the height in the middle of the frame, and how steeply the camera looks down. */
const FRAMES: Record<Shot, { w: number; h: number; y: number; pitch?: number }> = {
  play: { w: 1.85, h: 2.2, y: 0.92 }, title: { w: 1.75, h: 2.3, y: 0.72 }, select: { w: 2.1, h: 2.2, y: 0.02 }, results: { w: 1.85, h: 2.2, y: 0.1 },
  style: { w: 1.35, h: 3.1, y: 0.4 }, styleHair: { w: 0.8, h: 1.5, y: 1.1 }, styleShoes: { w: 0.7, h: 1.15, y: -0.14, pitch: 0.22 }, styleGloves: { w: 0.95, h: 1.5, y: 0.92 },
};

interface Beam { pivot: THREE.Object3D; flare: THREE.Mesh; phase: number; base: THREE.Vector2; amp: number }

const cA = new THREE.Color(), cB = new THREE.Color(), cL = new THREE.Color(), cG = new THREE.Color();
const v = new THREE.Vector3();

export class Stage {
  readonly dancer: Dancer;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly beams: Beam[] = [];
  private readonly ring: THREE.Mesh;
  private readonly confettiFx = new Confetti();
  private readonly sparks = new Sparks();
  private readonly target = { a: new THREE.Color('#58e6ff'), b: new THREE.Color('#ff7ccd'), light: new THREE.Color('#8f9bff'), bg: new THREE.Color('#0b1440'), energy: 0.3 };
  private kind: SectionKind = 'intro';
  private width = 1;
  private height = 1;
  private level: Level = 'high';
  private quality: Quality = 'auto';
  private frames = 0;
  private slow = 0;
  private punch = 0;
  private flash = 0;
  private rainbow = 0;
  private fever = false;
  private camYaw = 0;
  private camPitch = 0.05;
  private wantYaw = 0;
  private wantPitch = 0.05;
  private camX = 0;
  private shot: Shot = 'title';
  private readonly view = { dist: 5, y: 0.7 };
  /** The camera glides between shots of the style screen and cuts between all others. */
  private glide = false;
  private readonly freq = new Uint8Array(256);
  calm = false;

  constructor(canvas: HTMLCanvasElement, dancer: DancerFile, hair: DancerFile, clothes: Clothes, outfit: Outfit) {
    this.dancer = new Dancer(dancer, hair, hairOf(outfit).style);
    this.dancer.wear(outfit, clothes);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#05040f');
    const { scene } = this;
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, order = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = order;
      scene.add(m);
      return m;
    };

    mesh(new THREE.PlaneGeometry(15, 8.8), glow(BACKDROP)).position.set(0, 1.9, -3.7);

    const floor = mesh(new THREE.PlaneGeometry(12, 9).rotateX(-Math.PI / 2), glow(FLOOR, { transparent: true }), 1);
    floor.position.set(0, 0, -0.4);

    // LED dot panels and speaker stacks either side.
    for (const s of [-1, 1]) {
      const p = mesh(new THREE.PlaneGeometry(0.92, 1.85), glow(PANEL, { uniforms: { uSide: { value: s } } }));
      p.position.set(s * 1.5, 1.32, -2.35);
      p.rotation.y = -s * 0.32;
      const dark = new THREE.MeshBasicMaterial({ color: '#080717' });
      const box = mesh(new THREE.BoxGeometry(0.62, 0.95, 0.5), dark);
      box.position.set(s * 2.3, 0.47, -1.9);
      for (const [y, r] of [[0.28, 0.17], [0.68, 0.12]]) {
        const cone = mesh(new THREE.TorusGeometry(r, 0.012, 8, 32), glow(TUBE, { uniforms: { uTint: { value: s > 0 ? 1 : 0 } } }));
        cone.position.set(s * 2.3, y, -1.64);
      }
      // Tall neon arcs.
      const arc = mesh(new THREE.TorusGeometry(1.75, 0.016, 8, 48, 1.5), glow(TUBE, { uniforms: { uTint: { value: 0 } } }));
      arc.position.set(s * 0.45, 1.35, -2.0);
      arc.rotation.z = s > 0 ? -0.75 : Math.PI - 0.75;
    }

    this.ring = mesh(new THREE.TorusGeometry(1.02, 0.022, 10, 90), glow(TUBE, { uniforms: { uTint: { value: 0 } } }));
    this.ring.position.set(0, 2.5, -0.9);
    this.ring.rotation.x = Math.PI / 2 - 0.12;

    // Spotlights: four from the ceiling, four from the floor behind the dancer.
    const cone = new THREE.CylinderGeometry(0.035, 0.52, 4.2, 28, 1, true).translate(0, -2.1, 0);
    const flareGeo = new THREE.PlaneGeometry(0.75, 0.75);
    const spots: [number, number, number, number, number, number][] = [
      [-1.75, 2.75, -1.6, 0.62, 0.02, 0], [1.75, 2.75, -1.6, -0.62, 0.02, 1], [-0.8, 2.95, -2.3, 0.25, 0.1, 1], [0.8, 2.95, -2.3, -0.25, 0.1, 0],
      [-2.0, 0.12, -2.2, Math.PI - 0.45, 0.1, 0], [2.0, 0.12, -2.2, Math.PI + 0.45, 0.1, 1], [-1.05, 0.08, -2.8, Math.PI - 0.22, 0.1, 1], [1.05, 0.08, -2.8, Math.PI + 0.22, 0.1, 0],
    ];
    spots.forEach(([x, y, z, rz, rx, tint], i) => {
      const pivot = new THREE.Object3D();
      pivot.position.set(x, y, z);
      const m = new THREE.Mesh(cone, glow(BEAM, { additive: true, double: true, uniforms: { uTint: { value: tint }, uPhase: { value: i } } }));
      m.renderOrder = 4;
      pivot.add(m);
      scene.add(pivot);
      const flare = mesh(flareGeo, glow(FLARE, { additive: true, uniforms: { uTint: { value: i * 0.13 } } }), 5);
      flare.position.set(x, y, z + 0.05);
      this.beams.push({ pivot, flare, phase: i * 1.7, base: new THREE.Vector2(rx, rz), amp: i < 4 ? 0.2 : 0.16 });
    });

    scene.add(this.dancer.group, this.dancer.reflection, ...this.dancer.shadowMeshes, this.confettiFx.mesh, this.sparks.points);
    this.sparks.points.renderOrder = 6;
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.level = q === 'auto' ? 'high' : q;
    this.frames = this.slow = 0;
    this.rebuild();
  }

  get currentLevel() {
    return this.level;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.rebuild();
  }

  setShot(shot: Shot) {
    if (shot === this.shot) return;
    this.glide = shot.startsWith('style') && this.shot.startsWith('style');
    this.shot = shot;
  }

  private rebuild() {
    const dpr = Math.min(devicePixelRatio || 1, { high: 2, medium: 1.4, low: 1 }[this.level]);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.sparks.scale.value = this.height * dpr * 1.6;
    this.composer?.dispose();
    this.bloom?.dispose();
    this.composer = null;
    this.bloom = null;
    if (this.level === 'low') return;
    const rt = new THREE.WebGLRenderTarget(this.width * dpr, this.height * dpr, { type: THREE.HalfFloatType, samples: this.level === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width / 2, this.height / 2), 0.42, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setPalette(p: Palette, kind: SectionKind, energy: number) {
    this.target.a.set(p.a);
    this.target.b.set(p.b);
    this.target.light.set(p.light);
    this.target.bg.set(p.bg);
    this.target.energy = energy;
    if (kind !== this.kind) {
      this.kind = kind;
      this.wantYaw = { intro: 0, verse: -0.16, build: 0.14, drop: 0, bridge: 0.22, finale: -0.08 }[kind];
      this.wantPitch = { intro: 0.05, verse: 0.06, build: 0.0, drop: -0.02, bridge: 0.12, finale: -0.02 }[kind];
      if (kind === 'drop' || kind === 'finale') {
        this.confettiFx.burst(70);
        this.sparks.fire(1.6);
        this.punch = 1;
        this.flash = this.calm ? 0.1 : 0.5;
      }
    }
  }

  hit(strength: number) {
    this.punch = Math.max(this.punch, strength);
  }

  setFever(on: boolean) {
    this.fever = on;
    if (on) {
      this.sparks.fire(1.8);
      this.confettiFx.burst(80);
      this.flash = this.calm ? 0.1 : 0.55;
    }
  }

  warm() {
    this.confettiFx.warm();
    void this.compile();
  }

  /** Gets clothes from a file ready while she still wears others. Otherwise their first picture would take a few hundred milliseconds. */
  async take(file: DancerFile) {
    this.dancer.model.take(file);
    await this.compile();
  }

  /** The graphics card does this beside its other work, unless something has to be drawn that is not ready. */
  private compile() {
    // Shaders depend on what they draw to: the screen, or the picture that the glow is added to.
    this.renderer.setRenderTarget(this.composer?.readBuffer ?? null);
    const done = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    return done;
  }

  confetti(n: number, rain = false) {
    this.confettiFx.burst(n, rain);
  }

  fireworks(seconds: number) {
    this.sparks.fire(seconds);
  }

  /** Dancer's chest in CSS pixels, relative to the stage canvas. */
  heartOnScreen(): [number, number] {
    v.copy(this.dancer.heart).project(this.camera);
    return [(v.x * 0.5 + 0.5) * this.width, (-v.y * 0.5 + 0.5) * this.height];
  }

  render(t: number, beat: number, dt: number, analyser: AnalyserNode | null) {
    const k = 1 - Math.exp(-dt * 3.2);
    lights.uTime.value += dt;
    look.uTime.value = lights.uTime.value;
    lights.uBeat.value = beat;
    lights.uCalm.value = this.calm ? 1 : 0;
    this.rainbow += ((this.fever ? 1 : 0) - this.rainbow) * k;
    lights.uRainbow.value = this.rainbow * 0.85;
    lights.uEnergy.value += (Math.min(1, this.target.energy + (this.fever ? 0.25 : 0)) - lights.uEnergy.value) * k;
    const energy = lights.uEnergy.value;
    cA.copy(lights.uA.value.lerp(this.target.a, k));
    cB.copy(lights.uB.value.lerp(this.target.b, k));
    cL.copy(lights.uLight.value.lerp(this.target.light, k));
    cG.copy(lights.uBg.value.lerp(this.target.bg, k));

    if (analyser) {
      analyser.getByteFrequencyData(this.freq);
      const avg = (a: number, b: number) => {
        let s = 0;
        for (let i = a; i < b; i++) s += this.freq[i];
        return s / (b - a) / 255;
      };
      const f = 1 - Math.exp(-dt * 16);
      const b = lights.uBands.value;
      b.x += (Math.max(0, avg(0, 3) - 0.35) * 1.5 - b.x) * f;
      b.y += (Math.max(0, avg(5, 30) - 0.2) * 1.7 - b.y) * f;
      b.z += (Math.max(0, avg(50, 150) - 0.12) * 2.2 - b.z) * f;
    }

    for (const b of this.beams) {
      const sway = this.calm ? 0.5 : 1;
      b.pivot.rotation.z = b.base.y + Math.sin(beat * 0.39 + b.phase) * b.amp * sway * (0.6 + energy);
      b.pivot.rotation.x = b.base.x + Math.cos(beat * 0.27 + b.phase * 2) * b.amp * 0.6 * sway;
    }
    this.ring.rotation.x = Math.PI / 2 - 0.12 + Math.sin(beat * 0.196) * 0.05;

    // Character lighting follows the stage.
    this.dancer.setLook(cA, cB, this.rainbow);
    look.uKey.value.set('#ffffff').lerp(cL, 0.06);
    this.dancer.viewer.copy(this.camera.position);
    this.dancer.update(t, beat, dt, energy);
    this.confettiFx.update(dt);
    this.sparks.color.value.copy(cL).lerp(cB, 0.3);
    this.sparks.update(dt, lights.uTime.value);
    this.frame(dt, beat);

    this.flash *= Math.exp(-dt * 5);
    if (this.bloom) this.bloom.strength = 0.36 + energy * 0.16 + this.flash * 0.9 + this.punch * 0.12;
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.watch(dt);
  }

  private frame(dt: number, beat: number) {
    const slow = 1 - Math.exp(-dt * 1.6);
    const free = this.shot !== 'play', F = FRAMES[this.shot];
    this.camYaw += ((free ? 0 : this.wantYaw) - this.camYaw) * slow;
    this.camPitch += ((free ? F.pitch ?? 0.03 : this.wantPitch) - this.camPitch) * slow;
    this.punch *= Math.exp(-dt * 7);
    const cam = this.camera;
    const aspect = this.width / this.height;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const move = this.glide ? 1 - Math.exp(-dt * 7) : 1;
    this.view.dist += (Math.max(F.h / 2 / tan, F.w / 2 / (tan * aspect)) - this.view.dist) * move;
    this.view.y += (F.y - this.view.y) * move;
    const { y } = this.view;
    const dist = this.view.dist * (1 - this.punch * (this.calm ? 0.015 : 0.045));
    const yaw = this.camYaw + Math.sin(beat * 0.098) * 0.07;
    const pitch = this.camPitch + Math.sin(beat * 0.061) * 0.02;
    // Follow the dancer sideways so slides and lunges stay in frame.
    this.camX += (this.dancer.heart.x * 0.55 - this.camX) * (1 - Math.exp(-dt * 5));
    cam.aspect = aspect;
    cam.position.set(this.camX + Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist + 0.08, Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.position.y = Math.max(0.12, cam.position.y);
    cam.lookAt(this.camX, y, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    for (const b of this.beams) b.flare.lookAt(cam.position);
  }

  /** In automatic quality, step down when frames stay slow. */
  private watch(dt: number) {
    if (this.quality !== 'auto' || document.hidden || dt > 0.25) return;
    this.frames++;
    if (dt > 0.0225) this.slow++;
    if (this.frames < 100) return;
    if (this.slow > 55 && this.level !== 'low') {
      this.level = this.level === 'high' ? 'medium' : 'low';
      this.rebuild();
    }
    this.frames = this.slow = 0;
  }
}
