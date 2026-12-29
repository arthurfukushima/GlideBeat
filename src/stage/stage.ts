import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from '../core/store.ts';
import { Dancer } from '../dancer/dancer.ts';
import { J } from '../dancer/joints.ts';
import { look } from '../dancer/materials.ts';
import type { Clothes, DancerFile } from '../dancer/model.ts';
import { hairOf, type Outfit } from '../dancer/wardrobe.ts';
import type { Blow, Effects, Foe, Happening, Spot } from '../fight/brawl.ts';
import { Director, LOW } from '../fight/director.ts';
import type { Actor, Duel, Hit } from '../fight/duel.ts';
import type { Road } from '../fight/road.ts';
import { Shadows } from '../fight/shadows.ts';
import { BACK, FOV, HIGH, PITCH } from '../fight/shoulder.ts';
import type { SectionKind } from '../music/score.ts';
import type { Palette } from '../songs/types.ts';
import { Flair } from './flair.ts';
import { Fx } from './fx.ts';
import { Heavens } from './heavens.ts';
import { Lens } from './lens.ts';
import { Confetti, Impacts, Sparks } from './particles.ts';
import { Spar } from './spar.ts';
import { Spectacle } from './spectacle.ts';
import { BACKDROP, BEAM, FLARE, FLOOR, glow, lights, PANEL, TUBE } from './shaders.ts';
import { noiseTexture, Street } from './street.ts';
import { Trails } from './trail.ts';

type Level = 'high' | 'medium' | 'low';
/** The lens for dancing and the menus, which flatters her. The fight has a wider one. */
const LENS = 30;
/** How the dancer is framed: top half while dancing, over her shoulder in a fight, or full height behind menus. */
export type Shot = 'dance' | 'fight' | 'title' | 'select' | 'results' | 'style' | 'styleHair' | 'styleShoes' | 'styleGloves';
/** Metres that must stay visible, the height in the middle of the frame, and how steeply the camera looks down. */
const FRAMES: Record<Exclude<Shot, 'fight'>, { w: number; h: number; y: number; pitch?: number }> = {
  dance: { w: 1.85, h: 2.2, y: 0.92 }, title: { w: 1.75, h: 2.3, y: 0.72 }, select: { w: 2.1, h: 2.2, y: 0.02 }, results: { w: 1.85, h: 2.2, y: 0.1 },
  style: { w: 1.35, h: 3.1, y: 0.4 }, styleHair: { w: 0.8, h: 1.5, y: 1.1 }, styleShoes: { w: 0.7, h: 1.15, y: -0.14, pitch: 0.22 }, styleGloves: { w: 0.95, h: 1.5, y: 0.92 },
};

interface Beam { pivot: THREE.Object3D; flare: THREE.Mesh; phase: number; base: THREE.Vector2; amp: number }

const cA = new THREE.Color(), cB = new THREE.Color(), cL = new THREE.Color(), cG = new THREE.Color();
const cF = new THREE.Color(), cT = new THREE.Color();
const v = new THREE.Vector3();
const HIT = ['#4fe6ff', '#ff5fc4', '#ffc44d'];
/** High above the street, the scene stays this many metres above zero: below that, everything is a reflection. */
const RIDE = 5;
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
  readonly dancer: Dancer;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** Sees as far as the sky at the end of the street. */
  private readonly camera = new THREE.PerspectiveCamera(LENS, 1, 0.1, 160);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly beams: Beam[] = [];
  private readonly ring: THREE.Mesh;
  /** The dance stage, also behind the menus, and the street of the fight. */
  private readonly hall = new THREE.Group();
  private readonly street = new Street();
  private road: Road | null = null;
  private chase: Chase | null = null;
  /** The camera steps back to show all of her, from 0 to 1, once there is nothing left to touch. */
  private wide = 0;
  private over = false;
  /** Metres the scene ran ahead of whatever isn't moving along with it, in the last frame. */
  private readonly moved = { x: 0, y: 0, z: 0 };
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
  /** The boss battle: both fighters, their camera, what their powers look like and what is around them. */
  private readonly spar: Spar;
  private readonly director = new Director();
  private readonly fx: Fx;
  private readonly lens = new Lens();
  private readonly heavens: Heavens;
  private readonly spectacle: Spectacle;
  /** The same for the street fight. */
  private readonly flair: Flair;
  /** Frames left of drawing the pictures of a street fight behind the loading screen. */
  private warming = 0;
  private readonly wake = new Trails();
  private readonly wakeOf: THREE.Vector3[];
  private duel: Duel | null = null;
  /** What the scene is centred on, in metres of the fight, and how far the street is below it. */
  private readonly focus = { x: 0, y: 0, z: 0 };
  private down = 0;
  /** Keeps the targets on dark ground, or dims what is behind them, whatever the camera does. */
  private readonly veil = document.getElementById('veil');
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
  /** How far down the screen the targets begin, from 0 to 1. */
  split = 0.4;
  /** Whether a boss battle fills the screen behind the targets. */
  behind = false;
  /** How far down the screen the feet of the two in a boss battle may be. */
  private get line() {
    return this.behind ? LOW : this.split;
  }

  constructor(canvas: HTMLCanvasElement, dancer: DancerFile, hair: DancerFile, clothes: Clothes, outfit: Outfit) {
    this.dancer = new Dancer(dancer, hair, hairOf(outfit).style);
    this.dancer.wear(outfit, clothes);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#05040f');
    this.spar = new Spar(this.dancer);
    const noise = noiseTexture();
    this.fx = new Fx(noise);
    this.heavens = new Heavens(noise);
    this.spectacle = new Spectacle(this.fx, this.lens, this.spar, this.director, this.impacts);
    this.flair = new Flair(this.fx, this.dancer);
    this.wakeOf = [J.waist, J.wrist, J.wrist + 1, J.ankle, J.ankle + 1].map((i) => this.spar.giant.joints[i]);
    const { scene, hall } = this;
    scene.add(hall, this.spar.giant.group, this.street.group, this.heavens.group, this.fx.mesh, this.wake.mesh);
    this.wake.mesh.visible = this.fx.mesh.visible = false;
    this.wake.mesh.renderOrder = 6;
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
    this.director.resize(this.width, this.height, this.line);
    this.rebuild();
  }

  setShot(shot: Shot) {
    if (shot === this.shot) return;
    this.glide = shot.startsWith('style') && this.shot.startsWith('style');
    const sharpness = (shot === 'fight') !== (this.shot === 'fight');
    this.shot = shot;
    if (sharpness) this.rebuild();
  }

  private rebuild() {
    // The fight fills the screen and has to stay smooth, so it is drawn a little less sharp than the rest.
    const dpr = Math.min(devicePixelRatio || 1, (this.shot === 'fight' ? { high: 1.6, medium: 1.2, low: 1 } : { high: 2, medium: 1.4, low: 1 })[this.level]);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.measure(Math.tan(((this.shot !== 'fight' ? LENS : FOV) * Math.PI) / 360));
    this.composer?.dispose();
    this.bloom?.dispose();
    this.composer = null;
    this.bloom = null;
    // Only a boss battle has the lens that tames the light.
    this.fx.plain = this.level === 'low' || !this.duel;
    this.flair.soft = this.level === 'low' ? 0.3 : 1;
    if (this.level === 'low') return;
    const rt = new THREE.WebGLRenderTarget(this.width * dpr, this.height * dpr, { type: THREE.HalfFloatType, samples: this.level === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width / 2, this.height / 2), 0.42, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.duel ? this.lens.pass : new OutputPass());
  }

  /** Sizes of points on the screen, for a lens with this tangent of half its angle. */
  private measure(tan: number) {
    // Pixels for one metre, a metre away.
    const metre = (this.height * this.renderer.getPixelRatio()) / 2 / tan;
    this.sparks.scale.value = metre * 0.86;
    this.impacts.scale.value = metre;
  }

  /** Draws only the part of the picture that can be seen: from the top down to a share of the height. */
  private crop(shown: number) {
    const { renderer, composer, width, height } = this;
    const low = Math.floor(height * (1 - Math.min(1, shown)));
    renderer.setScissorTest(low > 0);
    renderer.setScissor(0, low, width, height - low);
    if (!composer) return;
    const dpr = renderer.getPixelRatio();
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
      rt.scissorTest = low > 0;
      rt.scissor.set(0, Math.floor(low * dpr), rt.width, rt.height);
    }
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
      if ((kind === 'drop' || kind === 'finale') && !this.duel) {
        this.confetti(70);
        this.sparks.fire(this.shot === 'fight' ? 0.5 : 1.6);
        this.punch = 1;
        this.flash = this.calm ? 0.1 : this.shot === 'fight' ? 0.25 : 0.5;
      }
    }
  }

  hit(strength: number) {
    this.punch = Math.max(this.punch, strength);
  }

  /** A blow lands on an enemy. */
  impact(x: number, y: number, z: number, power: number, tint: 0 | 1 | 2, blow: Blow) {
    this.flair.tier = this.tier;
    this.flair.blow(x, y, z, power, tint, blow);
    // A blow close to the camera flashes smaller, or it would light up half the screen.
    const p = this.camera.position;
    this.impacts.burst(x, y, z, power, HIT[tint], this.calm, Math.min(1, Math.hypot(x - p.x, y - p.y, z - p.z) / 5.5));
    // Fever: more scraps, in the next colour of the rainbow. No second flash, which would drown the targets.
    if (this.fever) this.impacts.burst(x, y, z, Math.min(1.7, power * 1.4), cF.setHSL((lights.uTime.value * 0.6) % 1, 1, 0.6), this.calm, 0);
  }

  tell(what: Happening) {
    this.flair.tell(what);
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
    this.veil?.classList.toggle('on', !!duel);
    this.heavens.group.visible = !!duel;
    if (!duel) {
      this.crop(1);
      this.spar.stop();
      this.air(false);
      this.fx.mesh.visible = this.wake.mesh.visible = false;
      this.dancer.group.visible = true;
      this.camera.clearViewOffset();
      this.street.group.visible = true;
      this.street.look(HIGH, BACK, PITCH, FOV, 0.45);
      return;
    }
    this.over = false;
    this.street.crossings = [];
    // Colours everywhere: the veil keeps the targets apart from them.
    this.street.look(HIGH, BACK, PITCH, FOV, 9);
    this.director.resize(this.width, this.height, this.line);
    this.director.calm = this.lens.calm = this.fx.calm = this.spectacle.calm = this.calm;
    this.director.reset();
    this.spar.start();
    this.spectacle.start();
    this.heavens.warming = 4;
    this.wake.warm();
    Object.assign(this.focus, { x: 0, y: 0, z: 0 });
    this.down = 0;
    this.lastHeight = duel.voyage.height;
  }

  /** Off the ground nobody has a shadow or a reflection. */
  private air(on: boolean) {
    this.spar.giant.air = on;
    this.dancer.reflection.visible = !on;
    for (const m of this.dancer.shadowMeshes) m.visible = !on;
  }
  private lastHeight = 0;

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
    this.flair.calm = this.fx.calm = this.calm;
    this.flair.start();
    this.dancer.tracked = !!road;
    this.fx.mesh.visible = false;
  }

  /** The last note is over, or she is down: the camera steps back. */
  release() {
    this.over = true;
    this.veil?.classList.remove('on');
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
      const fight = this.shot === 'fight';
      this.sparks.fire(fight ? 0.6 : 1.8);
      this.confetti(80);
      this.flash = this.calm ? 0.1 : fight ? 0.3 : 0.55;
      if (this.road) this.flair.fever();
    }
  }

  /** Gets everything ready that a dance or a fight will draw. */
  warm(fight: boolean) {
    this.confettiFx.warm();
    if (fight) this.warmFight();
    void this.compile();
  }

  private warmFight() {
    this.impacts.burst(0, 1, 0, 1, HIT[0]);
    this.trails.warm();
    this.flair.warm();
    this.warming = 6;
    this.foes = Shadows.sample();
    const { giant } = this.spar;
    giant.group.visible = true;
    const still: Actor = { x: 0.5, y: 0, z: 0, yaw: 0, tilt: 0, pose: 'loom', acts: 0, start: 0, blend: 0.1, snap: 0, swing: null, flash: 0, heat: 1, solid: 1, hurt: 0.5, air: false };
    giant.update(still, 0.5, 0, 0, 1, 1 / 60);
    this.heavens.group.visible = true;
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

  /** Everything has been drawn once: the stage is empty again. */
  warmed() {
    this.foes = [];
    this.spar.giant.group.visible = false;
    this.heavens.group.visible = false;
    this.spar.giant.reset();
  }

  confetti(n: number, rain = false) {
    // In a fight a lot of it would hide the targets.
    this.confettiFx.burst(this.shot === 'fight' ? Math.round(n * 0.25) : n, rain);
  }

  fireworks(seconds: number) {
    this.sparks.fire(seconds);
  }

  /** The chest of the dancer, or of the boss, in CSS pixels relative to the stage canvas. */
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
    look.uKey.value.set('#ffffff').lerp(cL, 0.06);
    this.dancer.viewer.copy(this.camera.position);
    const play = this.shot === 'fight';
    // Whatever doesn't run along with her falls behind.
    const { moved } = this;
    moved.x = moved.y = 0;
    const duel = play ? this.duel : null;
    moved.z = play && !duel ? this.advance(t, dt) : 0;
    this.dancer.walking = play && this.road ? this.pace - (this.chase?.falling ?? 0) : 0;
    look.uShaded.value += ((play && !this.over ? this.chase?.shaded ?? 0 : 0) - look.uShaded.value) * (1 - Math.exp(-dt * 14));
    if (duel) this.battle(duel, beat, dt, energy);
    else this.dancer.update(t, beat, dt, energy);
    if (play) this.trails.update(dt, lights.uTime.value, this.dancer.body, cT.copy(cL).lerp(cA, 0.5), this.rainbow, moved, duel ? 0.9 : this.rainbow);
    else this.trails.mesh.visible = false;
    this.shadows.draw(this.foes, dt);
    if (!duel) this.impacts.update(dt, moved);
    if (!duel && (this.road || this.warming-- > 0)) this.brawl(beat, dt);
    this.confettiFx.update(dt, moved);
    this.sparks.color.value.copy(cL).lerp(cB, 0.3);
    this.sparks.update(dt, lights.uTime.value, moved);
    this.frame(dt, beat);

    this.flash *= Math.exp(-dt * 5);
    if (this.bloom) this.bloom.strength = duel ? 0.2 + energy * 0.08 + this.punch * 0.06 : 0.36 + energy * 0.16 + this.flash * 0.9 + this.punch * 0.12;
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.watch(dt);
  }

  /** What a street fight leaves in the air and on the ground, once everybody is in place. */
  private brawl(beat: number, dt: number) {
    const { fx, flair, moved } = this;
    flair.tier = this.road ? this.tier : 0;
    fx.move(moved);
    flair.move(moved);
    fx.begin(dt, lights.uTime.value, beat);
    if (this.road) flair.draw(dt, this.foes, this.over ? 0 : this.chase?.shaded ?? 0);
    fx.end();
  }

  /** One frame of a boss battle. The fight stays in the middle of the scene, so everything else moves the other way. */
  private battle(duel: Duel, beat: number, dt: number, energy: number) {
    const { director, focus, moved, spar, spectacle, fx, lens, heavens, street } = this;
    const { voyage } = duel;
    const news = duel.news.splice(0);
    for (const n of news) director.hear(n);
    // With the last target gone, the fight has the whole screen.
    director.open = this.over ? 1 : 0;
    const eye = director.update(duel, dt);

    const ride = Math.min(RIDE, voyage.height);
    const { x, z } = director.focus;
    const rose = -ride - focus.y;
    this.down = voyage.height - ride;
    Object.assign(moved, { x: focus.x - x, y: -rose - (voyage.height - this.lastHeight), z: focus.z - z });
    this.lastHeight = voyage.height;
    Object.assign(focus, { x, y: -ride, z });
    // He is carried along, and the air pulls at his coat.
    spar.giant.shift(v.set(moved.x, -rose, moved.z), Math.max(-0.05, Math.min(0.05, -voyage.speed * dt * 0.07)));
    this.air(voyage.height > 0.02);
    spectacle.tier = this.tier;
    spectacle.move(duel, focus, -this.down, moved);
    fx.move(moved);
    this.impacts.update(dt, moved);

    this.point(eye);
    const yaw = Math.sin(eye.yaw), deep = Math.cos(eye.yaw);
    const grounded = voyage.shown === 'street';
    street.group.visible = grounded;
    street.clear = { x: yaw, z: deep };
    if (grounded) street.update(-z, duel.home.x - x, this.down);
    heavens.update(voyage, this.camera, eye.yaw, director.back, focus, this.down, dt, energy, this.calm);

    spar.draw(duel, focus, beat, dt, energy, this.contact);
    for (const n of news) spectacle.hear(n, duel);
    fx.begin(dt, lights.uTime.value, beat);
    spectacle.draw(duel, dt, energy, moved);
    fx.end();
    this.wake.update(dt, lights.uTime.value, this.wakeOf, cF.set('#a04dff'), 0, moved, duel.him.solid > 0.5 ? 0.9 : 0);

    const [hx, hy] = director.see((duel.her.x + duel.him.x) / 2, (duel.her.y + duel.him.y) / 2 + 1 + voyage.height, (duel.her.z + duel.him.z) / 2);
    lens.update(dt, lights.uTime.value, this.width / this.height, hx, 1 - hy);
    this.crop(director.line > this.split + 0.005 || this.over ? 1 : this.split + 0.1);
  }
  /** How well she is doing: 0 to 3, where 3 is Fever. */
  tier = 0;

  /** The camera of a boss battle, where the director wants it. */
  private point(eye: Director['eye']) {
    const { camera: cam, focus, width: w, height: h } = this;
    cam.aspect = w / h;
    cam.fov = (2 * Math.atan(eye.tan) * 180) / Math.PI;
    // The middle of the picture is above the targets, not in the middle of the screen.
    cam.setViewOffset(w, h, 0, (0.5 - eye.cy) * h, w, h);
    cam.position.set(eye.x - focus.x, eye.y - this.down, eye.z - focus.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(-eye.pitch, eye.yaw, eye.roll);
    cam.updateMatrixWorld();
    this.measure(eye.tan);
  }

  /** A blow of the boss battle meets a body, or an arm that stops it. */
  private readonly contact = (hit: Hit, hers: boolean, at: THREE.Vector3) => {
    this.spectacle.contact(hit, hers, at);
    if (hit.power >= 0.75 && hit.kind !== 'dodge') this.punch = Math.max(this.punch, 1);
  };

  private frame(dt: number, beat: number) {
    this.punch *= Math.exp(-dt * 7);
    const { shot } = this, fight = shot === 'fight';
    this.hall.visible = !fight;
    if (!this.duel || !fight) this.street.group.visible = fight;
    lights.uMid.value = fight ? 0.9 : -0.2;
    lights.uQuiet.value = fight ? 1 : 0;
    if (shot === 'fight') return this.follow(dt);
    const slow = 1 - Math.exp(-dt * 1.6);
    const free = shot !== 'dance', F = FRAMES[shot];
    this.camYaw += ((free ? 0 : this.wantYaw) - this.camYaw) * slow;
    this.camPitch += ((free ? F.pitch ?? 0.03 : this.wantPitch) - this.camPitch) * slow;
    const cam = this.camera;
    const aspect = this.width / this.height;
    const tan = Math.tan((LENS * Math.PI) / 360);
    const move = this.glide ? 1 - Math.exp(-dt * 7) : 1;
    this.view.dist += (Math.max(F.h / 2 / tan, F.w / 2 / (tan * aspect)) - this.view.dist) * move;
    this.view.y += (F.y - this.view.y) * move;
    const { y } = this.view;
    const dist = this.view.dist * (1 - this.punch * (this.calm ? 0.015 : 0.045));
    const yaw = this.camYaw + Math.sin(beat * 0.098) * 0.07;
    const pitch = this.camPitch + Math.sin(beat * 0.061) * 0.02;
    // Follow the dancer sideways so slides and lunges stay in frame.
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
    if (this.duel) return;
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
