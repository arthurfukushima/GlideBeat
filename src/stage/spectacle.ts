// What the powers of the two in a boss battle look like: auras and wings, spells and beams, and everything
// that a blow does to the air and the ground around it. Listens to what the duel says is happening and draws
// it with the pictures of src/stage/fx.ts.

import * as THREE from 'three';
import { J, JOINTS } from '../dancer/joints.ts';
import { HER, HIM } from '../fight/contact.ts';
import type { Director } from '../fight/director.ts';
import type { Duel, Hit, Missile, News, Place } from '../fight/duel.ts';
import type { Arena } from '../fight/saga.ts';
import type { Fx } from './fx.ts';
import type { Lens } from './lens.ts';
import type { Impacts, Moved } from './particles.ts';
import { aim, type Spar } from './spar.ts';

const v = () => new THREE.Vector3();
type V = THREE.Vector3;
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const c = (s: string) => new THREE.Color(s);

/** Hers and his. */
const LIGHT = c('#53dcff'), PALE = c('#c9f6ff'), GOLD = c('#ffc65a');
const DUSK = c('#9a4dff'), EMBER = c('#ff2f6a'), BLOOD = c('#ff2b4e'), ASH = c('#3a3160');
const DUST = c('#4b4a78'), CLOUD = c('#8f9bd6'), WHITE = c('#ffffff'), BLUSH = c('#ffc2cf');

/** Bones that leave an afterimage: from, to, width. */
const BONES: [number, number, number][] = [
  [J.hip, J.neck, 0.34], [J.shoulder, J.elbow, 0.12], [J.shoulder + 1, J.elbow + 1, 0.12], [J.elbow, J.wrist, 0.1], [J.elbow + 1, J.wrist + 1, 0.1],
  [J.leg, J.knee, 0.18], [J.leg + 1, J.knee + 1, 0.18], [J.knee, J.ankle, 0.13], [J.knee + 1, J.ankle + 1, 0.13],
];
/** Where flames rise from a body: joint, width, height. */
const FLAMES: [number, number, number][] = [
  [J.ankle, 0.42, 0.7], [J.ankle + 1, 0.42, 0.7], [J.knee, 0.42, 0.75], [J.knee + 1, 0.42, 0.75], [J.hip, 0.7, 0.95], [J.waist, 0.72, 1.0],
  [J.elbow, 0.36, 0.7], [J.elbow + 1, 0.36, 0.7], [J.wrist, 0.32, 0.6], [J.wrist + 1, 0.32, 0.6], [J.neck, 0.8, 1.05], [J.head, 0.62, 0.95],
];
const GHOSTS = 6;
interface Ghost { j: V[]; age: number; life: number; hers: boolean; on: boolean }

const a = v(), b = v(), d = v(), e = v(), side = v(), back = v(), rise = v(), q = v();
const tint = new THREE.Color();
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export class Spectacle {
  private readonly fx: Fx;
  private readonly lens: Lens;
  private readonly spar: Spar;
  private readonly director: Director;
  private readonly impacts: Impacts;
  calm = false;
  /** From 0 to 3, by how long she hasn't missed. 3 is Fever. */
  tier = 0;
  private readonly glow = { hers: 0.3, his: 0.3 };
  /** How far the wings have opened. */
  private readonly wings = { hers: 0, his: 0 };
  private readonly ghosts: Ghost[] = Array.from({ length: GHOSTS }, () => ({ j: Array.from({ length: JOINTS }, v), age: 1, life: 0.3, hers: true, on: false }));
  private ghost = 0;
  /** Afterimages still to be taken, and how long until the next. */
  private readonly echo = { hers: 0, his: 0, wait: 0 };
  private readonly was = { hers: v(), his: v(), fresh: true };
  private readonly speed = { hers: v(), his: v() };
  private time = 0;
  private pulse = 0;
  private rain = 0;
  private streaks = 0;
  /** What the scene is centred on, and whether there is ground under them. */
  private readonly centre = v();
  private ground = true;
  private readonly hue = new THREE.Color();

  constructor(fx: Fx, lens: Lens, spar: Spar, director: Director, impacts: Impacts) {
    this.fx = fx;
    this.lens = lens;
    this.spar = spar;
    this.director = director;
    this.impacts = impacts;
  }

  start() {
    this.fx.clear();
    this.bolts.length = this.jabs.length = 0;
    this.lens.reset();
    this.wings.hers = this.wings.his = 0;
    this.echo.hers = this.echo.his = 0;
    this.was.fresh = true;
    for (const g of this.ghosts) g.on = false;
  }

  private at(p: Place, out: V, up = 0) {
    return out.set(p.x, p.y + up, p.z).sub(this.centre);
  }
  private joints(hers: boolean) {
    return hers ? this.spar.dancer.joints : this.spar.giant.joints;
  }
  private chest(hers: boolean, out: V) {
    const j = this.joints(hers);
    return out.lerpVectors(j[J.waist], j[J.neck], 0.4);
  }
  /** Her light: colder or warmer by how well it goes, and all colours in Fever. */
  private hers() {
    if (this.tier >= 3) return this.hue.setHSL((this.time * 0.55) % 1, 0.95, 0.62);
    return this.hue.copy(LIGHT).lerp(GOLD, this.tier === 2 ? 0.75 : this.tier === 1 ? 0.18 : 0);
  }

  // ---------------------------------------------------------------- what happens at one moment

  hear(n: News, duel: Duel) {
    const { fx, lens, director } = this;
    if (n.k === 'dash') {
      this.echo[n.hers ? 'hers' : 'his'] = 3;
      this.at(n.from, a, 0.95);
      this.at(n.to, b, 0.95);
      d.subVectors(b, a);
      const color = n.hers ? this.hers() : DUSK;
      fx.add('ring', a, { color, seconds: 0.26, from: 0.3, to: 1.5, across: d.clone(), power: 0.7 });
      if (this.ground) for (let i = 0; i < 4; i++) this.dust(this.at(n.from, e, 0.05), 0.5, d.clone().multiplyScalar(-0.7).add(q.set(rand(-1, 1), rand(0.2, 0.9), rand(-1, 1))), DUST);
    } else if (n.k === 'fling') {
      const who = n.hers ? duel.her : duel.him;
      this.echo[n.hers ? 'hers' : 'his'] = 4;
      // Rings of air that a body leaves behind when it is thrown.
      const [from, to] = [this.at(who, a, 1), this.at(duel.ends[n.hers ? 0 : 1], b, 1)];
      d.subVectors(to, from);
      for (let i = 0; i < 3; i++) {
        q.lerpVectors(from, to, i * 0.3);
        fx.add('ring', q, { color: PALE, seconds: 0.36, from: 0.5, to: 1.5 + n.metres * 0.7, across: d.clone(), after: i * 0.05, power: 0.75 - i * 0.12 });
      }
      if (this.ground) for (let i = 0; i < 7; i++) this.dust(q.lerpVectors(from, to, i / 7).setY(this.floor + 0.08), 0.65, e.set(rand(-0.6, 0.6), rand(0.3, 1.1), rand(-0.6, 0.6)), DUST, i * 0.03);
    } else if (n.k === 'leg') this.leave(n.to);
    else if (n.k === 'arrive') this.arrive(n.to);
    else if (n.k === 'ko') {
      lens.impact(PALE);
      director.jolt(1.2);
      this.chest(false, a);
      const p = director.see(a.x + this.centre.x, a.y + this.centre.y, a.z + this.centre.z);
      lens.wave(p[0], 1 - p[1], 1.6);
      fx.add('rays', a, { color: PALE, seconds: 0.5, from: 1.5, to: 6, front: 0.6, power: this.calm ? 0.5 : 1.1 });
      for (let i = 0; i < 3; i++) fx.add('ring', a, { color: i ? this.hers() : WHITE, seconds: 0.6, from: 0.3, to: 3 + i * 2.2, after: i * 0.07, across: q.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).clone() });
      this.echo.his = 6;
    } else if (n.k === 'gone') this.vanish();
    else if (n.k === 'rise') this.summon();
  }

  /** The height of the street in the scene. */
  private floor = 0;

  private dust(at: V, size: number, speed: V, color: THREE.Color, after = 0) {
    this.fx.add('puff', at, { color, seconds: rand(0.45, 0.8), from: size * 0.4, to: size * rand(1.3, 2), speed: speed.clone(), drag: 3, spin: rand(-1.5, 1.5), after, front: 0.1 });
  }
  private splinter(at: V, size: number, speed: V, color: THREE.Color) {
    this.fx.add('rock', at, { color, seconds: rand(0.7, 1.2), from: size, to: size * 0.8, speed: speed.clone(), fall: 9, spin: rand(-9, 9) });
  }

  /** The blow that takes both of them somewhere else. */
  private leave(to: Arena) {
    const { fx, lens, director, calm } = this;
    const m = q.addVectors(this.chest(true, a), this.chest(false, b)).multiplyScalar(0.5).clone();
    director.jolt(1);
    const p = director.see(m.x + this.centre.x, m.y + this.centre.y, m.z + this.centre.z);
    lens.wave(p[0], 1 - p[1], 1.3);
    lens.rush(1, PALE);
    this.echo.hers = this.echo.his = 5;
    if (to === 'sky') {
      const foot = m.clone().setY(this.floor + 0.015);
      fx.add('cracks', foot, { color: this.hers(), seconds: 3, from: 4.6, to: 4.8, across: UP });
      fx.add('ring', foot, { color: PALE, seconds: 0.55, from: 0.5, to: 7, across: UP });
      fx.add('pillar', foot.clone().setY(this.floor + 5.5), { color: this.hers(), seconds: 0.7, from: 2, to: 3.4, tall: 5, front: -0.6 });
      for (let i = 0; i < 12; i++) {
        const w = (i / 12) * TAU;
        this.dust(e.set(Math.cos(w) * 0.6, 0.1, Math.sin(w) * 0.6).add(foot), 1, d.set(Math.cos(w) * 5, rand(0.4, 1.6), Math.sin(w) * 5), DUST);
        if (i < 8) this.splinter(e.set(rand(-1, 1), 0.1, rand(-1, 1)).add(foot), rand(0.08, 0.24), d.set(rand(-1.6, 1.6), rand(4, 9), rand(-1.6, 1.6)), PALE);
      }
    } else if (to === 'void') {
      if (!calm) lens.impact(WHITE);
      for (let i = 0; i < 22; i++) {
        // The sky comes down in splinters.
        e.set(rand(-6, 6), rand(1, 6), rand(-6, 6)).add(m);
        fx.add('rock', e, { color: WHITE, seconds: rand(1, 1.8), from: rand(0.08, 0.4), to: rand(0.08, 0.3), speed: d.set(rand(-2, 2), rand(-1, 1), rand(-2, 2)), fall: 5, spin: rand(-8, 8), after: rand(0.15, 0.6) });
      }
      for (let i = 0; i < 3; i++) fx.add('ring', m, { color: WHITE, seconds: 0.7, from: 1, to: 7 + i * 3, after: i * 0.12, front: -1 });
    } else {
      fx.add('ring', m, { color: PALE, seconds: 0.5, from: 0.4, to: 5, across: UP });
      for (let i = 0; i < 8; i++) this.dust(e.set(rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.7, 0.7)).add(m), 1.1, d.set(rand(-1, 1), rand(4, 9), rand(-1, 1)), CLOUD);
    }
  }

  private arrive(to: Arena) {
    const { fx, lens, director } = this;
    const m = q.addVectors(this.chest(true, a), this.chest(false, b)).multiplyScalar(0.5).clone();
    if (to !== 'street') {
      fx.add('ring', m, { color: PALE, seconds: 0.8, from: 1, to: 11, across: UP, power: 0.8 });
      fx.add('rays', m, { color: PALE, seconds: 0.5, from: 3, to: 8, front: -1, power: 0.6 });
      for (let i = 0; i < 9; i++) {
        const w = (i / 9) * TAU;
        this.dust(e.set(Math.cos(w) * 1.4, -1.4, Math.sin(w) * 1.4).add(m), 1.6, d.set(Math.cos(w) * 4, rand(-0.5, 0.5), Math.sin(w) * 4), CLOUD);
      }
      return;
    }
    // Two craters in the asphalt.
    director.jolt(1.25);
    lens.impact(PALE);
    const p = director.see(m.x + this.centre.x, this.centre.y + this.floor, m.z + this.centre.z);
    lens.wave(p[0], 1 - p[1], 1.5);
    for (const hers of [true, false]) {
      const j = this.joints(hers);
      const foot = e.addVectors(j[J.ankle], j[J.ankle + 1]).multiplyScalar(0.5).setY(this.floor + 0.015).clone();
      fx.add('cracks', foot, { color: hers ? this.hers() : EMBER, seconds: 6, from: hers ? 3 : 4.4, to: hers ? 3.1 : 4.5, across: UP });
      fx.add('ring', foot, { color: hers ? PALE : EMBER, seconds: 0.5, from: 0.4, to: hers ? 5 : 7, across: UP });
      for (let i = 0; i < 9; i++) {
        const w = (i / 9) * TAU + (hers ? 0 : 0.3);
        this.dust(a.set(Math.cos(w) * 0.4, 0.12, Math.sin(w) * 0.4).add(foot), hers ? 0.9 : 1.3, d.set(Math.cos(w) * 4.5, rand(0.4, 2), Math.sin(w) * 4.5), DUST);
        if (i < 7) this.splinter(a.set(Math.cos(w) * 0.5, 0.1, Math.sin(w) * 0.5).add(foot), rand(0.07, 0.24), d.set(Math.cos(w) * rand(1, 3), rand(2.5, 6), Math.sin(w) * rand(1, 3)), hers ? PALE : EMBER);
      }
    }
  }

  /** He comes out of a hole in the street. */
  private summon() {
    const { fx, director, lens } = this;
    const j = this.joints(false);
    const foot = q.addVectors(j[J.ankle], j[J.ankle + 1]).multiplyScalar(0.5).setY(this.floor + 0.015).clone();
    director.jolt(0.9);
    const p = director.see(foot.x + this.centre.x, foot.y + 0.8 + this.centre.y, foot.z + this.centre.z);
    lens.wave(p[0], 1 - p[1], 1);
    fx.add('cracks', foot, { color: EMBER, seconds: 5, from: 3.6, to: 3.7, across: UP });
    fx.add('rune', foot.clone().setY(foot.y + 0.02), { color: EMBER, seconds: 1.5, from: 1, to: 3.4, across: UP, power: 0.9 });
    fx.add('pillar', foot.clone().setY(this.floor + 3.4), { color: EMBER, seconds: 0.9, from: 1.2, to: 2, tall: 4.2, front: -0.5 });
    fx.add('ring', foot, { color: EMBER, seconds: 0.6, from: 0.4, to: 6, across: UP });
    for (let i = 0; i < 16; i++) {
      const w = (i / 16) * TAU;
      a.set(Math.cos(w) * 0.5, 0.1, Math.sin(w) * 0.5).add(foot);
      this.dust(a, 1.1, d.set(Math.cos(w) * 2.2, rand(1, 4.5), Math.sin(w) * 2.2), ASH, i * 0.03);
      if (i % 2) this.splinter(a, rand(0.06, 0.2), d.set(Math.cos(w), rand(3, 7), Math.sin(w)), EMBER);
      this.bolt(foot, a.set(rand(-0.9, 0.9), rand(0.8, 2.6), rand(-0.5, 0.5)).add(foot), DUSK);
    }
  }

  /** Nothing is left of him but embers. */
  private vanish() {
    const { fx, lens, director } = this;
    const j = this.joints(false);
    this.chest(false, a);
    const p = director.see(a.x + this.centre.x, a.y + this.centre.y, a.z + this.centre.z);
    lens.wave(p[0], 1 - p[1], 1.2);
    fx.add('flare', a, { color: PALE, seconds: 0.7, from: 1, to: 6, front: 0.4, power: this.calm ? 0.5 : 1 });
    fx.add('ring', a, { color: this.hers(), seconds: 0.8, from: 0.5, to: 7, front: 0.2 });
    for (const [from, to] of BONES) for (let i = 0; i < 4; i++) {
      e.lerpVectors(j[from], j[to], i / 3);
      const speed = d.set(rand(-1, 1), rand(0.4, 2.4), rand(-1, 1));
      if (i % 2) fx.add('glyph', e, { color: i % 4 === 1 ? EMBER : DUSK, seconds: rand(0.8, 1.9), from: rand(0.05, 0.13), to: 0.02, speed, drag: 0.8, spin: rand(-3, 3) });
      else this.dust(e, 0.5, speed, ASH);
    }
  }

  /** A blow meets a body, a shield or thin air. `at` is where, in the scene. */
  contact(hit: Hit, hers: boolean, at: V) {
    const { fx, lens, director, impacts, calm } = this;
    const { power: p, spell, kind } = hit;
    const p0 = this.chest(hers, a), p1 = this.chest(!hers, b);
    const way = d.subVectors(p1, p0).normalize().clone();
    const heavy = p >= 0.75;
    const [x, y] = director.see(at.x + this.centre.x, at.y + this.centre.y, at.z + this.centre.z);
    const mine = hers ? this.hers().clone() : EMBER.clone();
    if (kind === 'dodge') {
      // Only air, and an image of where she just was.
      fx.add('ring', at, { color: PALE, seconds: 0.3, from: 0.3, to: 1.7, across: way, power: 0.7 });
      for (let i = 0; i < 4; i++) fx.add('streak', q.copy(at).add(e.set(rand(-0.3, 0.3), rand(-0.35, 0.35), rand(-0.3, 0.3))), { color: PALE, seconds: 0.18, from: 0.05, to: 0.05, speed: way.clone().multiplyScalar(9), power: 0.6 });
      this.echo.hers = 3;
      return;
    }
    if (kind === 'block') {
      // A shield of light, struck where the blow meets it. Hers against his, and his against hers.
      const color = hers ? DUSK : this.hers().clone();
      const from = q.copy(at).addScaledVector(way, -0.07);
      const size = (0.9 + 0.75 * p) * (hers ? 1.15 : 1);
      fx.add('shield', from, { color, seconds: 0.34 + 0.12 * p, from: size * 0.85, to: size, across: way, front: 0.12, power: 1.15 });
      fx.add('star', from, { color: mine, seconds: 0.14, from: 0.35 + 0.4 * p, to: 0.55 + 0.6 * p, front: 0.3 });
      impacts.burst(at.x, at.y, at.z, 0.45 + 0.4 * p, color, calm, 0);
      if (heavy) {
        fx.add('ring', from, { color, seconds: 0.36, from: 0.4, to: 2.4, across: way });
        lens.wave(x, 1 - y, 0.7 * p);
        director.jolt(0.55);
        if (this.ground) for (let i = 0; i < 5; i++) this.dust(e.copy(p1).setY(this.floor + 0.08), 0.6, e.clone().set(way.x * 2.4 + rand(-1, 1), rand(0.2, 0.9), way.z * 2.4 + rand(-1, 1)), DUST);
      }
      if (spell && spell !== 'beam') {
        this.explode(at, 0.55 + 0.5 * p, mine, hers ? DUSK : EMBER);
        // Glances off, into the night.
        const off = way.clone().multiplyScalar(-2.5).add(e.set(rand(-1, 1) * 5, rand(3, 7), rand(-4, 1)));
        fx.add(hers ? 'ball' : 'void', at, { color: mine, seconds: 0.5, from: 0.34 + 0.2 * p, to: 0.1, speed: off });
      }
      return;
    }
    const color = kind === 'hurt' ? BLOOD : mine;
    impacts.burst(at.x, at.y, at.z, 0.6 + p * 0.8, color, calm, 0);
    if (this.tier >= 3 && hers) impacts.burst(at.x, at.y, at.z, p, tint.setHSL(Math.random(), 1, 0.6), calm, 0);
    if (spell && spell !== 'beam') this.explode(at, 0.75 + 0.75 * p, color, hers ? LIGHT : EMBER);
    fx.add('star', at, { color, seconds: 0.17, from: 0.5 + 0.7 * p, to: 0.8 + p, front: 0.4, power: calm ? 0.6 : 1 });
    fx.add('ring', at, { color, seconds: 0.3 + 0.1 * p, from: 0.2, to: 0.9 + 1.7 * p, across: way });
    if (kind === 'hurt') {
      director.jolt(0.8);
      lens.wave(x, 1 - y, 0.9);
      fx.add('rays', at, { color: BLOOD, seconds: 0.26, from: 0.9, to: 2.6, front: 0.5 });
      return;
    }
    if (!heavy) {
      director.jolt(0.25);
      return;
    }
    director.jolt(hit.ko ? 1.3 : 0.55 + 0.3 * p);
    lens.wave(x, 1 - y, 0.6 + 0.5 * p);
    fx.add('rays', at, { color, seconds: 0.24, from: 0.9, to: 2.4 + p, front: 0.5, power: calm ? 0.4 : 0.9 });
    fx.add('ring', q.copy(at).addScaledVector(way, 0.5), { color: PALE, seconds: 0.4, from: 0.4, to: 3.2, across: way, after: 0.05, power: 0.7 });
    for (let i = 0; i < 3; i++) this.bolt(at, e.copy(at).add(q.set(rand(-1, 1), rand(-0.8, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 1.3))), color);
    if (p >= 1) lens.impact(color, 6);
    if (this.ground && p >= 1) {
      const foot = this.chest(false, e).setY(this.floor + 0.014);
      fx.add('cracks', foot, { color, seconds: 2.6, from: 2, to: 2.1, across: UP, power: 0.8 });
    }
  }

  /** A crooked line of light that lasts an instant. */
  private readonly bolts: { from: V; to: V; color: THREE.Color; age: number; seed: number }[] = [];
  private bolt(from: V, to: V, color: THREE.Color) {
    if (this.bolts.length > 14) this.bolts.shift();
    this.bolts.push({ from: from.clone(), to: to.clone(), color: color.clone(), age: 0, seed: Math.random() });
  }

  private explode(at: V, size: number, color: THREE.Color, second: THREE.Color) {
    const { fx, calm } = this;
    fx.add('flare', at, { color, seconds: 0.24, from: size, to: size * 2.4, front: 0.4, power: calm ? 0.45 : 0.95 });
    fx.add('ball', at, { color, seconds: 0.26, from: size * 0.5, to: size * 1.5, front: 0.2, power: calm ? 0.5 : 0.9 });
    fx.add('ring', at, { color: second, seconds: 0.4, from: size * 0.4, to: size * 2.7, turn: rand(0, 6) });
    for (let i = 0; i < 5; i++) {
      const s = q.set(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(size * 2.2);
      fx.add('puff', e.copy(at).addScaledVector(s, 0.08), { color: second, seconds: rand(0.4, 0.75), from: size * 0.35, to: size * rand(0.8, 1.3), speed: s, drag: 3.2, spin: rand(-2, 2), power: 0.75 });
    }
  }

  // ---------------------------------------------------------------- every frame

  /** First of all: the scene is centred on another place, `moved` metres ahead of the world, with the street at `floor`. */
  move(duel: Duel, centre: { x: number; y: number; z: number }, floor: number, moved: Moved) {
    this.centre.copy(centre);
    this.floor = floor;
    this.ground = duel.voyage.arena === 'street' && !duel.voyage.flying;
    e.set(moved.x, moved.y ?? 0, moved.z);
    for (const o of [...this.bolts, ...this.jabs]) {
      o.from.add(e);
      o.to.add(e);
    }
    for (const g of this.ghosts) if (g.on) for (const p of g.j) p.add(e);
  }

  /** After both of them have been drawn. */
  draw(duel: Duel, dt: number, energy: number, moved: Moved) {
    this.time += dt;
    this.pulse = Math.max(0, this.pulse - dt);
    for (const hers of [true, false]) {
      const k = hers ? 'hers' : 'his';
      const now = this.chest(hers, a);
      if (!this.was.fresh && dt > 0) {
        q.subVectors(now, this.was[k]).sub(e.set(moved.x, moved.y ?? 0, moved.z)).divideScalar(dt).clampLength(0, 30);
        this.speed[k].lerp(q, 1 - Math.exp(-dt * 12));
      }
      this.was[k].copy(now);
    }
    this.was.fresh = false;
    this.afterimages(dt);
    this.aura(duel, true, dt, energy);
    if (duel.him.solid > 0.35) this.aura(duel, false, dt, energy);
    this.spread(duel, dt);
    this.spells(duel, dt);
    this.beam(duel, dt);
    this.fists(duel, dt);
    this.rush(duel, dt);
    this.sparks(dt);
    // The longer a beam lasts, the darker the world around it.
    const locked = duel.ray && duel.ray.until === null;
    this.lens.gloom((locked ? 0.42 * Math.min(1.3, duel.ray!.power) : 0) + (duel.curtain !== null && duel.curtain < 1 ? 0.4 : 0));
  }

  private aura(duel: Duel, hers: boolean, dt: number, energy: number) {
    const { fx, time } = this;
    const who = hers ? duel.her : duel.him;
    const k = hers ? 'hers' : 'his';
    // Hers grows with every hit in a row, his with every wound.
    const want = hers ? [0.34, 0.5, 0.72, 1][this.tier] : 0.42 + 0.4 * who.hurt + 0.3 * who.heat;
    this.glow[k] += (want - this.glow[k]) * (1 - Math.exp(-dt * 5));
    const p = this.glow[k] * who.solid * (0.85 + 0.3 * energy);
    const j = this.joints(hers);
    const size = hers ? 1 : 1.2;
    const color = hers ? this.hers() : tint.copy(DUSK).lerp(EMBER, clamp01(0.25 + 0.6 * who.hurt + 0.4 * who.heat));
    // Flames bend away from where the body is going.
    rise.copy(UP).multiplyScalar(size * (0.55 + 0.75 * p)).addScaledVector(this.speed[k], -0.055);
    this.chest(hers, a);
    fx.spot('flare', a, size * (2.1 + 0.8 * p), { color, power: 0.13 + 0.16 * p, front: -0.5 });
    FLAMES.forEach(([at, wide, high], i) => {
      a.copy(j[at]).addScaledVector(UP, -0.14 * size);
      b.copy(a).addScaledVector(rise, high * (0.85 + 0.25 * Math.sin(time * 9 + i * 1.7)));
      fx.strip('flame', a, b, wide * size, { color, power: 0.2 + 0.36 * p, seed: i * 0.13 + (hers ? 0 : 0.5), front: -0.24 });
    });
    // Sparks of it jump over at times.
    if (p > 0.55 && Math.random() < dt * (hers ? 5 : 7) * p) {
      const at = j[Math.floor(rand(0, JOINTS))];
      this.bolt(at, q.copy(at).add(e.set(rand(-0.5, 0.5), rand(-0.2, 0.6), rand(-0.3, 0.3))), color);
    }
  }

  /** The way a fighter's right, back and up point, into `side` and `back`. */
  private frame(hers: boolean) {
    const j = this.joints(hers);
    side.subVectors(j[J.shoulder + 1], j[J.shoulder]).normalize();
    e.subVectors(j[J.neck], j[J.waist]).normalize();
    back.crossVectors(e, side).normalize();
    a.lerpVectors(j[J.waist], j[J.neck], 0.78).addScaledVector(back, hers ? 0.1 : 0.15);
    return e;
  }

  /** Wings of light for her, and of torn shadow for him, whenever there is no ground under them. */
  private spread(duel: Duel, dt: number) {
    const { fx, wings, time } = this;
    const flies = duel.voyage.flying;
    const won = duel.curtain !== null && duel.curtain > 0.35;
    const open = { hers: (flies || this.tier >= 3 || won) && !(duel.over && duel.curtain === null) ? 1 : 0, his: flies && duel.him.solid > 0.7 ? 1 : 0 };
    for (const hers of [true, false]) {
      const k = hers ? 'hers' : 'his';
      wings[k] += (open[k] - wings[k]) * (1 - Math.exp(-dt * (open[k] ? 7 : 5)));
      const w = wings[k];
      if (w < 0.03) continue;
      const up = this.frame(hers).clone();
      const root = a.clone();
      const speed = this.speed[k];
      const color = hers ? this.hers().clone() : tint.copy(DUSK).lerp(EMBER, 0.35 + 0.5 * duel.him.hurt).clone();
      const flap = Math.sin(time * (hers ? 5.2 : 3.6)) * 0.13 + Math.max(-0.5, Math.min(0.5, -speed.y * 0.045));
      for (const s of [-1, 1]) {
        if (hers) {
          // An arm that goes out and up, and feathers that hang from it like a fan.
          for (let i = 0; i < 9; i++) {
            const u = i / 8;
            const angle = (1.05 - u * 1.75 + flap * (1.2 - u)) * w - (1 - w) * 1.1;
            const long = (1.25 - 0.62 * u) * (0.35 + 0.65 * w);
            q.set(0, 0, 0).addScaledVector(side, s * Math.cos(angle)).addScaledVector(up, Math.sin(angle)).addScaledVector(back, 0.34 + 0.22 * u);
            b.copy(root).addScaledVector(side, s * 0.05).addScaledVector(q, 0.1 + 0.16 * (1 - u));
            d.copy(b).addScaledVector(q, long).addScaledVector(speed, -0.03);
            fx.strip('feather', b, d, 0.3 - 0.08 * u, { color, power: (0.42 + 0.2 * u) * w * (this.tier >= 3 ? 1.1 : 0.85), seed: i * 0.17 + s, front: -0.12 });
          }
        } else {
          for (let i = 0; i < 6; i++) {
            const u = i / 5;
            const angle = (1.2 - u * 1.9 + flap * (1.3 - u)) * w - (1 - w) * 1.2;
            const long = (1.95 - 0.95 * u + 0.15 * Math.sin(i * 2.4)) * (0.3 + 0.7 * w);
            q.set(0, 0, 0).addScaledVector(side, s * Math.cos(angle)).addScaledVector(up, Math.sin(angle)).addScaledVector(back, 0.42 + 0.2 * u);
            b.copy(root).addScaledVector(side, s * 0.08);
            d.copy(b).addScaledVector(q, long).addScaledVector(speed, -0.035);
            fx.strip('membrane', b, d, 0.72 - 0.16 * u, { color, power: 0.75, seed: i * 0.23 + (s > 0 ? 0.5 : 0), front: -0.2 });
          }
        }
      }
    }
  }

  private afterimages(dt: number) {
    const { echo, ghosts, fx } = this;
    echo.wait -= dt;
    if (echo.wait <= 0 && (echo.hers > 0 || echo.his > 0)) {
      echo.wait = 0.034;
      for (const hers of [true, false]) {
        const k = hers ? 'hers' : 'his';
        if (echo[k] <= 0) continue;
        echo[k]--;
        const g = ghosts[this.ghost++ % GHOSTS];
        this.joints(hers).forEach((p, i) => g.j[i].copy(p));
        Object.assign(g, { on: true, age: 0, life: 0.3, hers });
      }
    }
    for (const g of ghosts) {
      if (!g.on) continue;
      g.age += dt / g.life;
      if (g.age >= 1) {
        g.on = false;
        continue;
      }
      const size = g.hers ? 1 : 1.3;
      const color = g.hers ? this.hers() : DUSK;
      for (const [from, to, wide] of BONES) {
        const w = wide * size;
        // The bone plus its round ends.
        d.subVectors(g.j[to], g.j[from]).normalize().multiplyScalar(w * 0.4);
        fx.strip('ghost', a.copy(g.j[from]).sub(d), b.copy(g.j[to]).add(d), w, { color, power: 0.5, age: g.age, front: -0.1 });
      }
      fx.spot('ghost', g.j[J.head], 0.27 * size, { color, power: 0.5, age: g.age, front: -0.1 });
    }
  }

  /** Spells in somebody's hands, and on their way. */
  private spells(duel: Duel, dt: number) {
    for (const m of duel.missiles) {
      const f = this.spar.flights.get(m.id);
      if (!f) continue;
      const at = a.copy(f.at).sub(this.centre).clone();
      if (m.u === null) this.gather(m, at, f.dir, dt);
      else this.missile(m, at, f.dir, dt);
    }
  }

  private gather(m: Missile, at: V, dir: V, dt: number) {
    const { fx, time } = this;
    const color = m.hers ? this.hers().clone() : tint.copy(DUSK).lerp(EMBER, 0.4).clone();
    const big = (m.spell === 'beam' ? 1.5 : m.heavy ? 1.25 : 0.8) * (m.hers ? 1 : 1.2);
    const k = m.charge;
    const flicker = 1 + 0.14 * Math.sin(time * 47);
    // A circle of signs in front of the hands, and light that streams into them.
    if (m.spell !== 'bolt') fx.disc('rune', q.copy(at).addScaledVector(dir, 0.2), dir, big * 1.25, { color, power: 0.9 * k, age: k, seed: m.id });
    fx.spot(m.hers ? 'ball' : 'void', at, big * 0.55 * k * flicker, { color, power: 1.1, seed: m.id * 0.37, front: 0.12 });
    fx.spot('flare', at, big * 1.3 * k, { color, power: 0.5, front: 0.15 });
    if (Math.random() < dt * 60) {
      e.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      const r = big * rand(0.7, 1.4);
      const seconds = 0.2;
      fx.add('flare', q.copy(at).addScaledVector(e, r), { color, seconds, from: 0.1, to: 0.05, speed: e.clone().multiplyScalar(-r / seconds), stays: true });
    }
    if (k > 0.5 && Math.random() < dt * 14) this.bolt(at, q.copy(at).add(e.set(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5))), color);
  }

  private missile(m: Missile, at: V, dir: V, dt: number) {
    const { fx, time } = this;
    const gone = m.u! > 1 ? clamp01((3 - m.u!) / 1.4) : 1;
    const color = m.hers ? this.hers().clone() : tint.copy(DUSK).lerp(EMBER, m.heavy ? 0.65 : 0.35).clone();
    const tail = (long: number) => b.copy(at).addScaledVector(dir, -long);
    if (m.spell === 'bolt') {
      fx.strip('streak', tail(1.5), at, 0.3, { color, power: 1.2, front: 0.1 });
      fx.spot('ball', at, 0.3, { color, power: 1.2, front: 0.15 });
      fx.spot('flare', at, 0.8, { color, power: 0.7, front: 0.1 });
    } else if (m.spell === 'orb') {
      const s = (m.heavy ? 1.15 : 0.62) * (1 + 0.08 * Math.sin(time * 40));
      fx.strip('streak', tail(m.heavy ? 2.4 : 1.7), at, s * 0.9, { color, power: 0.75, front: -0.05 });
      fx.spot(m.hers ? 'ball' : 'void', at, s, { color, power: 1.15, seed: m.id * 0.37, front: 0.1 });
      fx.spot('flare', at, s * 1.8, { color, power: 0.45, front: -0.1 });
      if (Math.random() < dt * 70) fx.add('puff', at, { color, seconds: 0.35, from: s * 0.45, to: s * 0.8, speed: e.set(rand(-0.5, 0.5), rand(-0.3, 0.6), rand(-0.5, 0.5)), power: 0.55, front: -0.1 });
      if (m.heavy) this.bolt(at, q.copy(at).add(e.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.7)), color);
    } else if (m.spell === 'scythe') {
      const turn = Math.atan2(-dir.z, dir.x);
      const flat = q.set(0.18, 1, -0.22).normalize();
      fx.disc('blade', at, flat, 1.5, { color: EMBER, power: 1.3 * gone, turn, seed: m.id });
      // Seen from the side it is little more than a line, so it gets one that shines.
      e.set(-dir.z, 0, dir.x).multiplyScalar(0.62);
      fx.strip('ghost', b.copy(at).sub(e), d.copy(at).add(e), 0.035, { color: BLUSH, power: 2.4 * gone, front: 0.05 });
      fx.strip('streak', tail(1.3), at, 0.4, { color: EMBER, power: 0.8 * gone });
    } else if (m.spell === 'lance') {
      fx.strip('streak', tail(2.2), b.clone().copy(at).addScaledVector(dir, 0.35), 0.24, { color: EMBER, power: 1.5 * gone, front: 0.05 });
      fx.strip('zap', tail(1.8), at, 0.5, { color: DUSK, power: 1 * gone, seed: m.id });
      fx.spot('flare', at, 0.7, { color: EMBER, power: 0.8 * gone });
    } else if (m.spell === 'quake') {
      // The ground bursts open under it. In the air it is a wall of shadow at the height of her feet.
      const base = at.clone().setY(at.y - 0.1);
      fx.spot('wave', q.copy(base).addScaledVector(UP, 0.24), 1.15, { color: EMBER, power: 1.1 * gone, seed: m.id }, 0.42);
      fx.spot('flare', q.copy(base).addScaledVector(UP, 0.1), 1.3, { color: EMBER, power: 0.55 * gone, front: -0.1 });
      if (Math.random() < dt * 55 && m.u! < 1.8) {
        if (this.ground) {
          fx.add('cracks', q.copy(base).setY(this.floor + 0.012), { color: EMBER, seconds: 1.6, from: 1.1, to: 1.2, across: UP, power: 0.9 });
          this.dust(q, 0.5, e.set(rand(-0.7, 0.7), rand(0.6, 1.8), rand(-0.7, 0.7)), DUST);
        }
        this.splinter(q.copy(base), rand(0.05, 0.14), e.set(rand(-0.8, 0.8), rand(1, 2.6), rand(-0.8, 0.8)), EMBER);
      }
    }
  }

  /** A beam from the hands of one to the arms of the other. */
  private beam(duel: Duel, dt: number) {
    const { ray } = duel;
    const { fx, time, calm } = this;
    if (!ray) return;
    const { hers } = ray;
    const j = this.joints(hers), t = this.joints(!hers);
    const from = a.addVectors(j[J.wrist], j[J.wrist + 1]).multiplyScalar(0.5).clone();
    const last = ray.note < 0;
    const to = last ? this.chest(false, b).clone() : aim(['arm0', 'arm1'], hers ? HIM : HER, t, b).clone();
    const way = d.subVectors(to, from).normalize().clone();
    from.addScaledVector(way, 0.12);
    to.addScaledVector(way, last ? 9 : -0.1);
    const end = q.lerpVectors(from, to, ray.reach).clone();
    const p = ray.power;
    const dead = ray.until !== null ? clamp01((duel.now - ray.until) / 0.28) : 0;
    const color = hers ? this.hers().clone() : tint.copy(EMBER).lerp(DUSK, 0.3).clone();
    const second = hers ? PALE : DUSK;
    const wide = (0.2 + 0.16 * p) * (1 + 0.1 * Math.sin(time * 53)) * (last ? 2.2 : 1);
    fx.strip('beam', from, end, wide * 2.3, { color: second, power: 0.4 + 0.2 * p, age: dead, seed: 0.3, front: -0.12 });
    fx.strip('beam', from, end, wide * 1.25, { color, power: 0.85 + 0.4 * p, age: dead, seed: 0.7, front: 0.05 });
    if (dead < 1 && !calm) fx.strip('zap', from, end, wide * 2.6, { color, power: 0.9 * (1 - dead), seed: Math.floor(time * 20) * 0.13 });
    // Where it comes from.
    const k = (1 - dead) * Math.min(1.4, p + 0.2);
    fx.disc('rune', q.copy(from).addScaledVector(way, 0.16), way, (last ? 2.6 : 1.5) * (0.8 + 0.3 * p), { color, power: 0.9 * k, age: 1, seed: 3 });
    fx.spot('flare', from, wide * 3.4, { color, power: 0.6 * k, front: 0.2 });
    fx.spot(hers ? 'ball' : 'void', from, wide * 1.5, { color, power: 0.8 * k, front: 0.15, seed: 0.4 });
    if (ray.reach < 0.98 || dead > 0.5) return;
    // Where it is stopped: it splits and flies apart around the arms that hold it back.
    if (!last) {
      fx.spot('star', end, wide * (2.6 + 0.6 * Math.sin(time * 61)), { color, power: 0.9 * k, front: 0.35, turn: time * 7, seed: Math.floor(time * 24) });
      fx.disc('shield', end, way, 1.7, { color: hers ? DUSK : this.hers().clone(), power: 0.9 * k, age: (time * 3.4) % 1, seed: Math.floor(time * 3.4), front: 0.1 });
      for (let i = 0; i < (calm ? 2 : 5); i++) {
        const w = rand(0, TAU);
        side.set(-way.z, 0, way.x).normalize();
        e.set(0, 0, 0).addScaledVector(side, Math.cos(w)).addScaledVector(UP, Math.sin(w)).multiplyScalar(rand(0.7, 1.2)).addScaledVector(way, rand(-0.1, 0.9));
        fx.strip('streak', end, q.copy(end).addScaledVector(e, rand(0.7, 1.7)), rand(0.08, 0.2), { color: i % 2 ? color : second, power: 0.85 * k });
      }
    }
    if (this.pulse <= 0) {
      this.pulse = 0.1;
      fx.add('ring', end, { color, seconds: 0.36, from: 0.4, to: last ? 5 : 2.4, across: way, power: 0.8, stays: true });
      if (last) fx.add('ring', q.copy(from).addScaledVector(way, rand(1, 5)), { color: PALE, seconds: 0.4, from: 0.8, to: 3.4, across: way, stays: true });
      this.impacts.burst(end.x, end.y, end.z, 0.5, color, calm, 0);
      this.director.jolt(last ? 0.75 : 0.3);
      if (this.ground) this.dust(e.copy(this.chest(!hers, b)).setY(this.floor + 0.08), 0.7, q.set(way.x * 3 + rand(-1, 1), rand(0.2, 1), way.z * 3 + rand(-1, 1)), DUST);
    }
  }

  /** So fast that there seem to be a hundred fists. */
  private fists(duel: Duel, dt: number) {
    const f = duel.flurry;
    if (!f) return;
    this.rain += dt * (this.calm ? 16 : 34);
    const { fx } = this;
    const j = this.joints(f.hers);
    this.chest(!f.hers, b);
    const color = f.hers ? this.hers().clone() : EMBER;
    while (this.rain > 1) {
      this.rain--;
      const from = a.copy(j[J.shoulder + (Math.random() < 0.5 ? 0 : 1)]).add(e.set(rand(-0.2, 0.2), rand(-0.35, 0.2), rand(-0.2, 0.2))).clone();
      const to = q.copy(b).add(e.set(rand(-0.2, 0.2), rand(-0.42, 0.42), rand(-0.2, 0.2))).clone();
      this.jabs.push({ from, to, age: 0, color: color.clone(), wide: 0.17, seconds: 0.09 });
      if (Math.random() < 0.4) fx.add('star', to, { color, seconds: 0.1, from: 0.2, to: 0.42, front: 0.3 });
    }
    // And faster still: right through the other one, leaving nothing but an image at the far end.
    this.slash += dt * (this.calm ? 3 : 7.5);
    if (this.slash < 1) return;
    this.slash = 0;
    const w = rand(-0.7, 0.7) + (this.flip ? Math.PI : 0);
    this.flip = !this.flip;
    this.chest(f.hers, a);
    side.subVectors(b, a).setY(0).normalize();
    d.set(0, Math.sin(w) * 1.25, 0).addScaledVector(side, Math.cos(w) * 1.35).add(q.set(side.z, 0, -side.x).multiplyScalar(rand(-0.4, 0.4)));
    const [from, to] = [b.clone().sub(d), b.clone().add(d)];
    this.jabs.push({ from, to, age: 0, color: color.clone(), wide: 0.3, seconds: 0.17 });
    fx.add('ring', b, { color, seconds: 0.22, from: 0.3, to: 1.3, across: d.clone(), power: 0.7 });
    const g = this.ghosts[this.ghost++ % GHOSTS];
    e.subVectors(to, a);
    j.forEach((p, i) => g.j[i].copy(p).add(e));
    Object.assign(g, { on: true, age: 0, life: 0.2, hers: f.hers });
  }
  private slash = 0;
  private flip = false;
  private readonly jabs: { from: V; to: V; age: number; color: THREE.Color; wide: number; seconds: number }[] = [];

  private sparks(dt: number) {
    const { fx, bolts, jabs } = this;
    for (const o of bolts) {
      o.age += dt / 0.16;
      if (o.age < 1) fx.strip('zap', o.from, o.to, 0.34, { color: o.color, age: o.age, power: this.calm ? 0.5 : 1.1, seed: o.seed, front: 0.25 });
    }
    while (bolts[0]?.age >= 1) bolts.shift();
    for (const o of jabs) {
      o.age += dt / o.seconds;
      if (o.age >= 1) continue;
      const u = clamp01(o.age * 1.6);
      fx.strip('streak', a.lerpVectors(o.from, o.to, u * 0.45), b.lerpVectors(o.from, o.to, 0.3 + 0.7 * u), o.wide, { color: o.color, age: o.age * 0.7, power: 1, front: 0.15 });
      fx.spot('ghost', b, 0.12, { color: o.color, power: 0.9, age: o.age * 0.6, front: 0.2 });
    }
    while (jabs.length && jabs[0].age >= 1) jabs.shift();
  }

  /** Lines of air while they shoot up or come down. */
  private rush(duel: Duel, dt: number) {
    const { speed } = duel.voyage;
    const fast = Math.abs(speed);
    if (fast < 6) return;
    const { fx, lens } = this;
    lens.rush(Math.min(0.7, fast / 50), PALE);
    this.director.jolt(Math.min(0.5, fast / 90));
    this.streaks += dt * Math.min(70, fast * 2.4) * (this.calm ? 0.4 : 1);
    q.addVectors(this.chest(true, a), this.chest(false, b)).multiplyScalar(0.5);
    const m = q.clone();
    while (this.streaks > 1) {
      this.streaks--;
      const w = rand(0, TAU), r = rand(0.9, 4.5);
      const at = e.set(Math.cos(w) * r, rand(-3, 3) + Math.sign(speed) * 2.5, Math.sin(w) * r).add(m);
      fx.add('pillar', at, { color: Math.random() < 0.3 ? this.hers() : PALE, seconds: 0.2, from: 0.05, to: 0.03, tall: rand(26, 55), speed: d.set(0, -Math.sign(speed) * 14, 0), power: 0.5, stays: true });
    }
    // Clouds of light in front of whoever comes down.
    if (speed < -14) for (const hers of [true, false]) {
      const j = this.joints(hers);
      a.addVectors(j[J.ankle], j[J.ankle + 1]).multiplyScalar(0.5).addScaledVector(UP, -0.1);
      fx.spot('flare', a, hers ? 1.3 : 1.7, { color: hers ? this.hers() : EMBER, power: 0.8, front: 0.1 });
      fx.strip('pillar', a, b.copy(a).addScaledVector(UP, 4), hers ? 0.9 : 1.3, { color: hers ? this.hers() : EMBER, power: 0.55, front: -0.2 });
    }
  }
}
