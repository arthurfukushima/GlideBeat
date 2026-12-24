import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from '../core/store.ts';
import { Dancer, J } from '../dancer/dancer.ts';
import { look } from '../dancer/materials.ts';
import type { Effects, Foe, Spot } from '../fight/brawl.ts';
import type { Actor, Duel, Hit } from '../fight/duel.ts';
import * as ringside from '../fight/ringside.ts';
import type { Road } from '../fight/road.ts';
import { Shadows } from '../fight/shadows.ts';
import { BACK, FOV, HIGH, PITCH } from '../fight/shoulder.ts';
import type { SectionKind } from '../music/score.ts';
import type { Palette } from '../songs/types.ts';
import { Confetti, Impacts, Sparks } from './particles.ts';
import { Spar } from './spar.ts';
import { BACKDROP, BEAM, FLARE, FLOOR, glow, lights, PANEL, TUBE } from './shaders.ts';
import { Street } from './street.ts';
import { Trails } from './trail.ts';

type Level = 'high' | 'medium' | 'low';
/** The lens for the menus, which flatters her. The fight has a wider one. */
const LENS = 30;
/** How the character is framed: over her shoulder while playing, or full height behind menus. */
export type Shot = 'play' | 'title' | 'select' | 'results' | 'style' | 'styleHead';

interface Beam { pivot: THREE.Object3D; flare: THREE.Mesh; phase: number; base: THREE.Vector2; amp: number }

const cA = new THREE.Color(), cB = new THREE.Color(), cL = new THREE.Color(), cG = new THREE.Color();
const cF = new THREE.Color(), cT = new THREE.Color();
const v = new THREE.Vector3();
const HIT = ['#4fe6ff', '#ff5fc4', '#ffc44d'];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** What the camera has to know about the fight. */
interface Chase {
  /** Metres per second at which it is catching up with her, and metres the street has moved to its right. */
  readonly falling: number;
  readonly aside: number;
  /** How much of her is behind targets, from 0 to 1. */
  readonly shaded: number;
}

export class Stage implements Effects {
  readonly dancer = new Dancer();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(LENS, 1, 0.1, 130);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly beams: Beam[] = [];
  private readonly ring: THREE.Mesh;
  /** The dance stage behind the menus, and the street of the fight. */
  private readonly hall = new THREE.Group();
  private readonly street = new Street();
  private road: Road | null = null;
  private chase: Chase | null = null;
  /** The camera steps back to show all of her, from 0 to 1, once there is nothing left to touch. */
  private wide = 0;
  private over = false;
  /** Metres the scene ran ahead of whatever isn't moving along with it, in the last frame. */
  private readonly moved = { x: 0, z: 0 };
  private aside = 0;
  /** Metres down the street, what to add to the road's own count, and the speed. */
  private travel = 0;
  private shift = 0;
  private pace = 0;
  private lastT = 0;
  private readonly confettiFx = new Confetti();
  private readonly sparks = new Sparks();
  private readonly impacts = new Impacts();
  private readonly shadows = new Shadows();
  /** The boss battle, and the camera at its side. */
  private readonly spar: Spar;
  private readonly eye = new ringside.Ringside();
  private duel: Duel | null = null;
  private readonly focus = { x: 0, z: 0 };
  private readonly trails = new Trails();
  /** Enemies to draw. */
  foes: readonly (Foe | null)[] = [];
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
  private camPitch = 0.05;
  private camX = 0;
  private shot: Shot = 'title';
  private readonly view = { dist: 5, y: 0.7 };
  /** The camera glides between shots of the style screen and cuts between all others. */
  private glide = false;
  private readonly freq = new Uint8Array(256);
  calm = false;
  /** How far down the screen the targets begin, from 0 to 1. */
  split = 0.4;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#05040f');
    this.spar = new Spar(this.dancer);
    const { scene, hall } = this;
    scene.add(hall, this.spar.giant.group, this.street.group);
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, order = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = order;
      hall.add(m);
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

    // Spotlights: four from the ceiling, four from the floor behind the fighter.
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
      hall.add(pivot);
      const flare = mesh(flareGeo, glow(FLARE, { additive: true, uniforms: { uTint: { value: i * 0.13 } } }), 5);
      flare.position.set(x, y, z + 0.05);
      this.beams.push({ pivot, flare, phase: i * 1.7, base: new THREE.Vector2(rx, rz), amp: i < 4 ? 0.2 : 0.16 });
    });

    scene.add(this.dancer.group, this.dancer.reflection, ...this.dancer.shadowMeshes, this.confettiFx.mesh, this.sparks.points, this.shadows.group, this.impacts.points, this.trails.mesh);
    this.trails.mesh.renderOrder = 6;
    this.sparks.points.renderOrder = 6;
    this.impacts.points.renderOrder = 7;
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
    this.eye.resize(this.width, this.height, this.split);
    this.rebuild();
  }

  setShot(shot: Shot) {
    if (shot === this.shot) return;
    this.glide = shot.startsWith('style') && this.shot.startsWith('style');
    const sharpness = (shot === 'play') !== (this.shot === 'play');
    this.shot = shot;
    if (sharpness) this.rebuild();
  }

  private rebuild() {
    // The fight fills the screen and has to stay smooth, so it is drawn a little less sharp than the menus.
    const dpr = Math.min(devicePixelRatio || 1, (this.shot === 'play' ? { high: 1.6, medium: 1.2, low: 1 } : { high: 2, medium: 1.4, low: 1 })[this.level]);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    // Pixels for one metre, a metre away.
    const metre = (this.height * dpr) / 2 / Math.tan(((this.shot !== 'play' ? LENS : this.duel ? ringside.FOV : FOV) * Math.PI) / 360);
    this.sparks.scale.value = metre * 0.86;
    this.impacts.scale.value = metre;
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
      if (kind === 'drop' || kind === 'finale') {
        this.confetti(70);
        this.sparks.fire(this.shot === 'play' ? 0.5 : 1.6);
        this.punch = 1;
        this.flash = this.calm ? 0.1 : 0.25;
      }
    }
  }

  hit(strength: number) {
    this.punch = Math.max(this.punch, strength);
  }

  /** A blow lands on an enemy. */
  impact(x: number, y: number, z: number, power: number, tint: 0 | 1 | 2) {
    // A blow close to the camera flashes smaller, or it would light up half the screen.
    const p = this.camera.position;
    this.impacts.burst(x, y, z, power, HIT[tint], this.calm, Math.min(1, Math.hypot(x - p.x, y - p.y, z - p.z) / 5.5));
    // Fever: more scraps, in the next colour of the rainbow. No second flash, which would drown the targets.
    if (this.fever) this.impacts.burst(x, y, z, Math.min(1.7, power * 1.4), cF.setHSL((lights.uTime.value * 0.6) % 1, 1, 0.6), this.calm, 0);
  }

  /** An enemy's blow lands on the hero. */
  hurt(x: number, y: number, z: number) {
    this.impacts.burst(x, y, z, 1, '#ff2b4e', this.calm);
    this.punch = Math.max(this.punch, 0.7);
  }

  /** A blow that flies from one fighter to another. */
  streak(from: Spot, to: Spot, tint: 0 | 1 | 2 | 'hurt') {
    this.impacts.streak(from.x, from.z, to.x, to.z, 1.15, tint === 'hurt' ? '#ff2b4e' : HIT[tint]);
  }

  /** Two fighters and no enemies on the way: the street stands still. Null when it is over. */
  face(duel: Duel | null) {
    if (!duel && !this.duel) return;
    this.duel = duel;
    this.street.suit(duel ? 'boss' : 'play');
    this.rebuild();
    if (!duel) {
      this.spar.stop();
      this.street.look(HIGH, BACK, PITCH, FOV, 0.45);
      return;
    }
    this.over = false;
    this.street.crossings = [];
    this.eye.resize(this.width, this.height, this.split);
    this.eye.reset();
    this.spar.start();
    this.focus.x = this.focus.z = 0;
  }

  /** What was measured whenever a blow of the boss battle landed, for tests and tuning. */
  get touches() {
    return this.spar.touches;
  }

  /** The road of a new song, or null for the stage of the menus. */
  drive(road: Road | null, chase: Chase | null = null) {
    this.road = road;
    this.chase = chase;
    this.wide = this.aside = 0;
    this.over = false;
    this.street.crossings = road?.crossings ?? [];
    this.shift = 0;
    this.pace = 0;
    this.lastT = Infinity;
  }

  /** The last note is over, or she is down: the camera steps back. */
  release() {
    this.over = true;
  }

  /** Moves the camera, the hero and the fight down the street. Returns the metres of this frame. */
  private advance(t: number, dt: number) {
    if (!this.road) return 0;
    const before = this.travel;
    if (t !== this.lastT) {
      const at = this.road.at(t);
      // The song starts, or jumps back after a pause: carry on from here, so that the street never jumps.
      if (t < this.lastT || at + this.shift - before > 0.6) this.shift = this.lastT === Infinity ? 0 : before - at;
      this.travel = at + this.shift;
      this.pace = this.road.speed(t);
      if (this.lastT === Infinity) return this.settle(t, 0);
    } else {
      // The song has stopped under her: she comes to a halt.
      this.pace *= Math.exp(-dt * 4);
      this.travel += this.pace * dt;
    }
    return this.settle(t, this.travel - before);
  }

  private settle(t: number, moved: number) {
    this.lastT = t;
    const aside = this.chase?.aside ?? 0;
    this.moved.x = aside - this.aside;
    this.aside = aside;
    this.street.update(this.travel, aside);
    return moved;
  }

  setFever(on: boolean) {
    this.fever = on;
    if (on) {
      this.sparks.fire(0.6);
      this.confetti(80);
      this.flash = this.calm ? 0.1 : 0.3;
    }
  }

  warm() {
    this.confettiFx.warm();
    this.impacts.burst(0, 1, 0, 1, HIT[0]);
    this.trails.warm();
    this.foes = Shadows.sample();
    const { giant } = this.spar;
    giant.group.visible = true;
    const still: Actor = { x: 0.5, y: 0, z: 0, yaw: 0, tilt: 0, pose: 'loom', acts: 0, start: 0, blend: 0.1, snap: 0, swing: null, flash: 0, heat: 1, solid: 1, hurt: 0.5 };
    giant.update(still, 0.5, 0, 1, 1 / 60);
    this.renderer.compile(this.scene, this.camera);
  }

  /** Everything has been drawn once: the stage is empty again. */
  warmed() {
    this.foes = [];
    this.spar.giant.group.visible = false;
    this.spar.giant.reset();
  }

  confetti(n: number, rain = false) {
    // During play a lot of it would hide the targets.
    this.confettiFx.burst(this.shot === 'play' ? Math.round(n * 0.25) : n, rain);
  }

  fireworks(seconds: number) {
    this.sparks.fire(seconds);
  }

  /** The chest of the fighter, or of the boss, in CSS pixels relative to the stage canvas. */
  heartOnScreen(boss = false): [number, number] {
    if (boss && this.duel) v.copy(this.spar.giant.joints[J.waist]).lerp(this.spar.giant.joints[J.neck], 0.5).project(this.camera);
    else v.copy(this.dancer.heart).project(this.camera);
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
    look.uKey.value.set('#ffffff').lerp(cL, 0.16);
    look.uAmbient.value.copy(cL).lerp(cG, 0.25).multiplyScalar(0.72).addScalar(0.16);
    const play = this.shot === 'play';
    // Whatever doesn't run along with her falls behind.
    const { moved } = this;
    moved.x = 0;
    const duel = play ? this.duel : null;
    moved.z = play && !duel ? this.advance(t, dt) : 0;
    if (duel) this.settleOn(duel, dt);
    this.dancer.walking = play && this.road ? Math.max(0, this.pace - (this.chase?.falling ?? 0)) : 0;
    look.uShaded.value += ((play && !this.over ? this.chase?.shaded ?? 0 : 0) - look.uShaded.value) * (1 - Math.exp(-dt * 14));
    if (duel) this.spar.draw(duel, this.focus.x, this.focus.z, beat, dt, energy, this.contact);
    else this.dancer.update(t, beat, dt, energy);
    if (play) this.trails.update(dt, lights.uTime.value, this.dancer.body, cT.copy(cL).lerp(cA, 0.5), this.rainbow, moved);
    else this.trails.mesh.visible = false;
    this.shadows.draw(this.foes, dt);
    this.impacts.update(dt, moved);
    this.confettiFx.update(dt, moved);
    this.sparks.color.value.copy(cL).lerp(cB, 0.3);
    this.sparks.update(dt, lights.uTime.value, moved);
    this.frame(dt, beat);

    this.flash *= Math.exp(-dt * 5);
    if (this.bloom) this.bloom.strength = 0.36 + energy * 0.16 + this.flash * 0.9 + this.punch * 0.12;
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.watch(dt);
  }

  /** The camera stays in the middle of the scene, so the street and everything in the air move the other way. */
  private settleOn(duel: Duel, dt: number) {
    const { eye, focus, moved, spar } = this;
    // With the last target gone, the fight has the whole screen.
    eye.open = this.over ? 1 : 0;
    const { x, z } = eye.update(duel.her, duel.him, dt);
    moved.x = focus.x - x;
    moved.z = focus.z - z;
    focus.x = x;
    focus.z = z;
    spar.giant.shift(v.set(moved.x, 0, moved.z));
    this.street.update(-z, -x);
  }

  /** A blow of the boss battle meets a body, or an arm that stops it. */
  private readonly contact = (hit: Hit, hers: boolean, at: THREE.Vector3) => {
    const { x, y, z } = at;
    const { impacts, calm } = this;
    if (hit.kind === 'dodge') return;
    if (hit.kind === 'hurt') this.hurt(x, y, z);
    else if (hit.kind === 'hit') this.impact(x, y, z, 0.5 + hit.power * 0.8, 0);
    else {
      impacts.burst(x, y, z, 0.35 + 0.35 * hit.power, hers ? '#ff9ad8' : '#bff3ff', calm, 0.8);
      if (!calm) impacts.ring(x, y, z, 0.5 + 0.5 * hit.power, hers ? '#ff9ad8' : '#8fe9ff');
    }
    if (hit.power >= 0.75) this.punch = Math.max(this.punch, 1);
  };

  private frame(dt: number, beat: number) {
    this.punch *= Math.exp(-dt * 7);
    const play = this.shot === 'play';
    this.hall.visible = !play;
    this.street.group.visible = play;
    lights.uMid.value = play ? 0.9 : -0.2;
    lights.uQuiet.value = play ? 1 : 0;
    if (play) return this.follow(dt);
    const slow = 1 - Math.exp(-dt * 1.6);
    this.camPitch += (0.03 - this.camPitch) * slow;
    const cam = this.camera;
    const aspect = this.width / this.height;
    // Metres that must stay visible, and where the fighter sits in the frame (0 = bottom, 1 = top).
    const F = { title: { w: 1.75, h: 2.3, y: 0.72 }, select: { w: 2.1, h: 2.2, y: 0.02 }, results: { w: 1.85, h: 2.2, y: 0.1 }, style: { w: 1.35, h: 3.1, y: 0.4 }, styleHead: { w: 0.62, h: 1.16, y: 1.2 } }[this.shot as Exclude<Shot, 'play'>];
    const tan = Math.tan((LENS * Math.PI) / 360);
    const move = this.glide ? 1 - Math.exp(-dt * 7) : 1;
    this.view.dist += (Math.max(F.h / 2 / tan, F.w / 2 / (tan * aspect)) - this.view.dist) * move;
    this.view.y += (F.y - this.view.y) * move;
    const { y } = this.view;
    const dist = this.view.dist * (1 - this.punch * (this.calm ? 0.015 : 0.045));
    const yaw = Math.sin(beat * 0.098) * 0.07;
    const pitch = this.camPitch + Math.sin(beat * 0.061) * 0.02;
    // Follow the fighter sideways so lunges stay in frame.
    this.camX += (this.dancer.heart.x * 0.55 - this.camX) * (1 - Math.exp(-dt * 5));
    cam.fov = LENS;
    cam.aspect = aspect;
    cam.position.set(this.camX + Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist + 0.08, Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.position.y = Math.max(0.12, cam.position.y);
    cam.lookAt(this.camX, y, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    for (const b of this.beams) b.flare.lookAt(cam.position);
  }

  /** Over her shoulder. All of its movement is in the street and in her, so an enemy stays exactly where it is touched. */
  private follow(dt: number) {
    const cam = this.camera;
    if (this.duel) return this.watchDuel();
    if (this.over) this.wide += (1 - this.wide) * (1 - Math.exp(-dt * 3.2));
    const k = this.wide;
    const { x, z } = this.dancer.position;
    cam.fov = FOV;
    cam.aspect = this.width / this.height;
    cam.position.set(mix(0, x, k), mix(HIGH, 1.5, k), mix(BACK, z + 3.7, k));
    cam.rotation.set(-mix(PITCH, 0.12, k), 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private watchDuel() {
    const { camera: cam, eye } = this;
    const { back, pitch } = eye.shot;
    cam.fov = ringside.FOV;
    cam.aspect = this.width / this.height;
    // Heavy blows jolt the camera a little. Never the targets, which are not part of the scene.
    const jolt = this.calm ? 0 : this.punch * 0.022;
    const time = lights.uTime.value;
    cam.position.set(Math.sin(time * 71) * jolt, ringside.HIGH + Math.sin(time * 93 + 1) * jolt, back);
    cam.rotation.set(-pitch, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.street.look(ringside.HIGH, back, pitch, ringside.FOV, eye.line - 0.01);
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
