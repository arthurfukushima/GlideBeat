// What the street fight does to the air and the ground: rings, slashes, dust, shards, afterimages and her aura.
// Listens to what src/fight/brawl.ts says is happening and draws it with the pictures of src/stage/fx.ts.
//
// Only targets may be bright for long. So light is gone within 0.3 s and whatever stays is dark or faint, rings never
// face the camera, where they could be taken for the ring that closes on a target, and everything is smaller
// and dimmer the less room there is around it.

import * as THREE from 'three';
import { J } from '../dancer/joints.ts';
import type { Blow, Foe, Happening, Spot } from '../fight/brawl.ts';
import { TINTS } from '../fight/shadows.ts';
import { flames, Ghosts } from './body.ts';
import type { Fx } from './fx.ts';
import type { Moved } from './particles.ts';

const v = () => new THREE.Vector3();
type V = THREE.Vector3;
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const c = (s: string) => new THREE.Color(s);
const PALE = c('#c9e6ff'), LIGHT = c('#53dcff'), GOLD = c('#ffc65a'), DUST = c('#46456c'), ASH = c('#1d1836'), INK = c('#07040f'), VIOLET = c('#7a4dff');
/** Longest that light may last, in seconds. */
const BRIEF = 0.3;
/** Metres of a leap that leaves afterimages, and of one with lines of air. */
const STEP = 0.7;
const FAR = 1.9;
/** Her aura without a combo, from 10, from 30, and in Fever. */
const AURA = [0, 0.1, 0.17, 0.24];

const a = v(), b = v(), d = v(), e = v(), q = v(), side = v();
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

interface Line { from: V; to: V; color: THREE.Color; wide: number; power: number; age: number; seconds: number }

export class Flair {
  private readonly fx: Fx;
  private readonly hero: { readonly joints: readonly V[] };
  private readonly ghosts = new Ghosts(8);
  private readonly lines: Line[] = [];
  private readonly hue = new THREE.Color();
  private readonly tint = new THREE.Color();
  private readonly was = v();
  private readonly speed = v();
  private fresh = true;
  private time = 0;
  private echo = 0;
  private wait = 0;
  private glow = 0;
  private smoke = 0;
  calm = false;
  /** Drawn straight to the screen, light upon light gets brighter than it should: then this is less than 1. */
  soft = 1;
  /** From 0 to 3, by her combo. 3 is Fever. */
  tier = 0;

  constructor(fx: Fx, hero: { readonly joints: readonly V[] }) {
    this.fx = fx;
    this.hero = hero;
  }

  start() {
    this.fx.clear();
    this.ghosts.clear();
    this.lines.length = 0;
    this.echo = this.glow = this.smoke = this.tier = 0;
    this.fresh = true;
  }

  /** Something too small to see, so that the first blow doesn't cost a slow frame. */
  warm() {
    this.fx.add('puff', a.set(0, 1, 0), { color: INK, seconds: 0.3, from: 0.001, to: 0.001 });
  }

  /** Her light: colder or warmer by how well it goes, and all colours in Fever. */
  private hers() {
    if (this.tier >= 3) return this.hue.setHSL((this.time * 0.55) % 1, 0.95, 0.62);
    return this.hue.copy(this.tier === 2 ? GOLD : LIGHT);
  }
  /** Fewer pieces for players who asked for less flashing. */
  private some(n: number) {
    return this.calm ? Math.ceil(n / 2) : n;
  }

  // ---------------------------------------------------------------- pieces

  private dust(at: V, size: number, speed: V, color = DUST, after = 0) {
    this.fx.add('puff', at, { color, seconds: rand(0.35, 0.6), from: size * 0.4, to: size * rand(1.2, 1.8), speed, drag: 3.4, spin: rand(-1.5, 1.5), after, power: 0.8 });
  }
  /** Dust that rolls away over the ground. `way` sends it to one side. */
  private ground(at: Spot, n: number, size: number, fast: number, way?: Spot, after = 0) {
    const turn = rand(0, TAU);
    for (let i = 0; i < this.some(n); i++) {
      const w = way ? Math.atan2(way.z, way.x) + rand(-0.9, 0.9) : turn + (i / this.some(n)) * TAU;
      const s = fast * rand(0.6, 1.1);
      this.dust(e.set(at.x + Math.cos(w) * 0.15, 0.07, at.z + Math.sin(w) * 0.15), size, d.set(Math.cos(w) * s, rand(0.15, 0.6) * Math.min(1, fast * 0.4), Math.sin(w) * s), DUST, after);
    }
  }
  private shards(at: V, n: number, color: THREE.Color, size: number, fast: number, along?: V) {
    for (let i = 0; i < this.some(n); i++) {
      d.set(rand(-1, 1), rand(-0.3, 1.2), rand(-1, 1)).multiplyScalar(fast);
      if (along) d.add(along);
      const big = size * rand(0.5, 1.2);
      this.fx.add('rock', e.set(rand(-0.22, 0.22), rand(-0.45, 0.45), rand(-0.22, 0.22)).add(at), { color, seconds: rand(0.4, 0.65), from: big, to: big * 0.5, speed: d, fall: 7, spin: rand(-10, 10) });
    }
  }
  private ring(at: V, across: V, color: THREE.Color, from: number, to: number, power: number, after = 0, seconds = 0.24) {
    this.fx.add('ring', at, { color, seconds: Math.min(BRIEF, seconds), from, to, across, power: power * (this.calm ? 0.5 : 1), after });
  }
  /** A line of light that shoots from one place to another. */
  private line(from: V, to: V, color: THREE.Color, wide: number, power: number, seconds = 0.16) {
    if (this.lines.length > 40) this.lines.shift();
    this.lines.push({ from: from.clone(), to: to.clone(), color: color.clone(), wide, power: power * (this.calm ? 0.5 : 1), age: 0, seconds });
  }

  // ---------------------------------------------------------------- what happens at one moment

  /** A blow meets an enemy. */
  blow(x: number, y: number, z: number, power: number, tint: 0 | 1 | 2, how: Blow) {
    const { fx, calm } = this;
    const { style, room, finale } = how;
    const p = Math.min(1.6, power);
    /** How large, and how bright. */
    const s = room * (0.55 + 0.5 * p);
    const l = room * (calm ? 0.5 : 1) * Math.min(1, 0.5 + 0.5 * p);
    const at = a.set(x, y, z).clone();
    const way = b.set(how.way.x, 0, how.way.z).clone();
    const color = this.tint.copy(this.tier >= 3 ? this.hers() : TINTS[tint]).lerp(PALE, 0.25).clone();
    side.set(-way.z, 0, way.x);
    const beside = side.clone();
    if (style === 'punch') {
      this.ring(q.copy(at).addScaledVector(way, 0.12), way, color, 0.12, 1.15 * s, 0.9 * l);
      // The blow goes right through and out behind.
      for (let i = 0; i < this.some(p > 0.6 ? 4 : 2); i++) {
        e.copy(way).multiplyScalar(rand(0.8, 1.5) * s).addScaledVector(beside, rand(-0.35, 0.35) * s).setY(rand(-0.25, 0.35) * s);
        this.line(q.copy(at).addScaledVector(way, 0.15), e.add(at), color, 0.1, l);
      }
    } else if (style === 'thrust') {
      // Rings of air, one after the other.
      for (let i = 0; i < (p > 0.6 ? 3 : 1); i++) this.ring(q.copy(at).addScaledVector(way, 0.1 + i * 0.42 * room), way, i ? PALE : color, 0.12, (0.95 - i * 0.22) * s, (0.9 - i * 0.2) * l, i * 0.035);
    } else if (style === 'slash') {
      const turn = Math.atan2(-way.z, way.x);
      const flat = e.set(beside.x * 0.35 * how.side, 1, beside.z * 0.35 * how.side).normalize().clone();
      fx.add('blade', q.copy(at).addScaledVector(way, -0.15), { color, seconds: 0.2, from: 1.1 * s, to: 1.9 * s, across: flat, turn: turn + how.side * 0.9, spin: -how.side * 9, power: 1.15 * l });
      this.line(e.copy(at).addScaledVector(beside, 0.9 * s * how.side), q.copy(at).addScaledVector(beside, -1.1 * s * how.side), PALE, 0.12, l, 0.14);
    } else if (style === 'launch') {
      fx.add('pillar', q.set(x, 1.5 * room + 0.1, z), { color, seconds: 0.24, from: 0.55 * s, to: 0.2 * s, tall: (3 * room) / (0.45 * s), power: 0.85 * l, front: -0.2 });
      for (let i = 0; i < this.some(4); i++) {
        q.set(x + rand(-0.3, 0.3) * s, y + rand(-0.4, 0), z + rand(-0.2, 0.2));
        this.line(q, e.copy(q).setY(q.y + rand(0.9, 1.7) * s), color, 0.08, l);
      }
      this.ground({ x, z }, 4, 0.45 * room, 1.6);
    } else if (style === 'slam') {
      q.set(x, 0.014, z);
      fx.add('cracks', q, { color, seconds: 1.1, from: 1.7 * s, to: 1.75 * s, across: UP, power: 0.75 * l });
      this.ring(q, UP, color, 0.3, 2.3 * s, 0.8 * l);
      this.ground({ x, z }, 6, 0.6 * room, 2.6);
      this.shards(q.set(x, 0.1, z), 5, DUST, 0.13 * room, 2.2);
    } else {
      // Low over the ground, and everything on it goes along.
      this.ground({ x, z }, 7, 0.55 * room, 2.8, how.way);
      this.ring(q.set(x, 0.02, z), UP, color, 0.3, 1.5 * s, 0.6 * l);
    }
    if (!finale) return;
    q.set(x, 0.02, z);
    this.ring(q, UP, color, 0.6, 5.5 * room, 0.95 * l, 0, BRIEF);
    this.ring(q, UP, PALE, 0.4, 3.4 * room, 0.7 * l, 0.06);
    for (let i = 0; i < this.some(8); i++) {
      const w = (i / this.some(8)) * TAU + 0.3;
      e.set(Math.cos(w), rand(0.1, 0.6), Math.sin(w)).multiplyScalar(rand(1.2, 2) * room);
      this.line(q.copy(at).addScaledVector(e, 0.2), e.add(at), i % 2 ? PALE : color, 0.14, l, 0.22);
    }
    this.ground({ x, z }, 8, 0.75 * room, 3.6);
    this.shards(at, 6, color, 0.12 * room, 2.6);
  }

  tell(n: Happening) {
    const { fx } = this;
    if (n.k === 'enter') {
      // A puddle of shadow that they climb out of. Whoever drops from above only leaves smoke up there.
      const high = n.how === 'drop' ? 2.6 : 0;
      if (!high) fx.add('void', q.set(n.at.x, 0.012, n.at.z), { color: VIOLET, seconds: 0.4, from: 0.5, to: 1.6, across: UP, power: 0.18 * n.room });
      for (let i = 0; i < this.some(4); i++) this.dust(q.set(n.at.x + rand(-0.25, 0.25), high + rand(0.1, 0.8), n.at.z + rand(-0.2, 0.2)), 0.6, d.set(rand(-0.3, 0.3), rand(0.3, 1.1), rand(-0.3, 0.3)), ASH, i * 0.04);
    } else if (n.k === 'leap') {
      const far = Math.hypot(n.to.x - n.from.x, n.to.z - n.from.z);
      if (far < STEP) return;
      const way = { x: (n.to.x - n.from.x) / far, z: (n.to.z - n.from.z) / far };
      this.ground(n.from, 4, 0.5 * n.room, 1.8, { x: -way.x, z: -way.z });
      this.ground(n.to, 4, 0.45 * n.room, 1.7, undefined, n.seconds);
      if (this.calm) return;
      this.echo = far > FAR ? 3 : 2;
      this.wait = 0;
      if (far < FAR) return;
      side.set(-way.z, 0, way.x);
      for (let i = 0; i < 5; i++) {
        const off = rand(0.25, 0.6) * (i % 2 ? 1 : -1), y = rand(0.3, 1.6), from = rand(0.1, 0.4);
        a.set(n.from.x + (n.to.x - n.from.x) * from, y, n.from.z + (n.to.z - n.from.z) * from).addScaledVector(side, off);
        b.set(n.to.x, y, n.to.z).addScaledVector(side, off);
        this.line(a, b, PALE, 0.05, 0.6 * n.room, n.seconds + 0.08);
      }
    } else if (n.k === 'slam') {
      this.ground(n.at, 5, 0.5 * n.room * Math.min(1.2, 0.5 + n.power * 0.7), 1.2 + n.power * 1.6);
      if (n.power > 0.85) fx.add('cracks', q.set(n.at.x, 0.013, n.at.z), { color: TINTS[n.tint], seconds: 0.9, from: 1.2 * n.room, to: 1.25 * n.room, across: UP, power: 0.5 * n.room });
    } else {
      const { foe } = n;
      this.tint.copy(TINTS[foe.tint]).multiplyScalar(0.55);
      const tint = this.tint.clone();
      q.set(foe.vx, foe.vy, foe.vz).multiplyScalar(0.35);
      this.shards(a.set(foe.x, foe.y + 0.95, foe.z), foe.impact?.blow.finale ? 12 : 7, tint, 0.13 * n.room, 1.1, q.clone());
      for (let i = 0; i < this.some(3); i++) this.dust(b.set(rand(-0.2, 0.2), rand(-0.4, 0.4), rand(-0.2, 0.2)).add(a), 0.7 * n.room, d.set(rand(-0.4, 0.4), rand(0.1, 0.8), rand(-0.4, 0.4)), ASH);
    }
  }

  /** Fever starts: a wave runs from her down the street. */
  fever() {
    if (this.calm) return;
    const j = this.hero.joints;
    const at = a.addVectors(j[J.ankle], j[J.ankle + 1]).multiplyScalar(0.5).setY(0.02).clone();
    for (let i = 0; i < 3; i++) this.ring(at, UP, this.hue.setHSL(i / 3, 0.9, 0.62), 0.6, 9 + i * 4, 0.75 - i * 0.15, i * 0.09, BRIEF);
    for (let i = 0; i < 16; i++) {
      const w = Math.PI + (i / 15) * Math.PI;
      this.dust(q.set(Math.cos(w) * 0.7, 0.08, Math.sin(w) * 0.7).add(at), 0.9, d.set(Math.cos(w) * 8, rand(0.2, 0.9), Math.sin(w) * 8));
    }
  }

  // ---------------------------------------------------------------- every frame

  /** The scene ran ahead of the world by this much. */
  move(moved: Moved) {
    e.set(moved.x, moved.y ?? 0, moved.z);
    this.ghosts.move(e);
    for (const l of this.lines) {
      l.from.add(e);
      l.to.add(e);
    }
  }

  /** After she has been drawn. `shaded` is how much of her is behind targets, from 0 to 1. */
  draw(dt: number, foes: readonly (Foe | null)[], shaded: number) {
    const { fx, speed, was } = this;
    const { joints } = this.hero;
    this.time += dt;
    const chest = a.lerpVectors(joints[J.waist], joints[J.neck], 0.4);
    if (!this.fresh && dt > 0) speed.lerp(q.subVectors(chest, was).divideScalar(dt).clampLength(0, 25), 1 - Math.exp(-dt * 12));
    was.copy(chest);
    this.fresh = false;

    this.wait -= dt;
    if (this.echo > 0 && this.wait <= 0) {
      this.echo--;
      this.wait = 0.03;
      this.ghosts.take(joints, true, 0.26);
    }
    this.ghosts.draw(fx, dt, () => this.hers(), 0.26 * this.soft * (1 - 0.6 * shaded));

    this.glow += (AURA[this.tier] * (this.calm ? 0.6 : 1) * this.soft * (1 - 0.8 * shaded) - this.glow) * (1 - Math.exp(-dt * 6));
    if (this.glow > 0.015) flames(fx, joints, q.copy(UP).multiplyScalar(0.6 + this.glow).addScaledVector(speed, -0.05), { color: this.hers(), power: this.glow, size: 1, time: this.time, seed: 0 });

    // Whoever flies trails dark smoke.
    this.smoke += dt * (this.calm ? 14 : 30);
    const puffs = Math.floor(this.smoke);
    this.smoke -= puffs;
    for (const f of foes) {
      if (f?.state !== 'flying' || f.age < 0.05 || f.solid < 0.25) continue;
      for (let i = 0; i < puffs; i++) this.dust(b.set(f.x + rand(-0.15, 0.15), f.y + 0.95 + rand(-0.25, 0.25), f.z + rand(-0.15, 0.15)), 0.42, d.set(f.vx * 0.15, 0.3, f.vz * 0.15), ASH);
    }

    for (const l of this.lines) {
      l.age += dt / l.seconds;
      if (l.age >= 1) continue;
      const u = Math.min(1, l.age * 1.6);
      fx.strip('streak', a.lerpVectors(l.from, l.to, u * 0.45), b.lerpVectors(l.from, l.to, 0.3 + 0.7 * u), l.wide, { color: l.color, age: l.age * 0.7, power: l.power, front: 0.1 });
    }
    // They last differently long, so the finished ones can be anywhere.
    for (let i = this.lines.length - 1; i >= 0; i--) if (this.lines[i].age >= 1) this.lines.splice(i, 1);
  }
}
