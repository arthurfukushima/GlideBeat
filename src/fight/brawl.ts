// The fight: which enemy belongs to which note, where it stands and what it does.
//
// Has no graphics: src/fight/shadows.ts draws the enemies, and tests can play whole maps without a
// browser. Enemies on their way in are placed by song time, so pausing and rewinding just work.

import type { TriggerOptions } from '../dancer/dancer.ts';
import type { GameEvent, GameLogic, LiveNote } from '../game/logic.ts';
import type { Judge } from '../game/scoring.ts';
import { blowOf, chance, FINISHERS, planStrikes } from './strikes.ts';

/** Most enemies that can be on stage at once. */
export const BODIES = 18;
/** Seconds before its beat that an enemy appears. */
const LEAD = 1.5;
/** Seconds a beaten enemy flies, and one that got through takes to slip away. */
const FLIGHT = 0.72;
const ESCAPE = 0.6;
const GRAVITY = 9.5;
/** A blow needs this long to connect. */
const CONTACT = 0.045;

/** Where something stands, in metres: +x is screen right, +z towards the camera. */
export interface Spot { x: number; z: number }

export interface Foe {
  note: LiveNote;
  state: 'coming' | 'held' | 'flying' | 'leaving' | 'watching';
  x: number;
  y: number;
  z: number;
  /** Direction it faces, and how far it has tumbled over backwards. Radians. */
  yaw: number;
  tilt: number;
  size: number;
  /** Matches the note: 0 blue, 1 pink, 2 gold. */
  tint: 0 | 1 | 2;
  pose: string;
  /** Seconds to blend into the pose. `poses` counts the changes. */
  blend: number;
  poses: number;
  /** 0 = gone, 1 = solid. */
  solid: number;
  /** White flash and shudder when struck, 0 to 1. */
  flash: number;
  /** How brightly it glows, 0 to 1: rises as its turn comes near. */
  heat: number;
  /** Seconds since it was hit or got through. */
  age: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  impact: { height: number; power: number } | null;
}

/** The part of the player's character that the fight controls. */
export interface Hero {
  readonly position: Spot;
  trigger(move: string, o: TriggerOptions): void;
  faceTo(yaw: number): void;
  goTo(x: number, z: number): void;
  pulse(v: number): void;
}

/** What the stage shows when a blow lands. */
export interface Effects {
  impact(x: number, y: number, z: number, power: number, tint: 0 | 1 | 2): void;
  hurt(x: number, y: number, z: number): void;
  /** A blow that travels: from the hero to an enemy out of arm's reach, or back. */
  streak(from: Spot, to: Spot, tint: 0 | 1 | 2 | 'hurt'): void;
}

/** Decides where the fight takes place. */
export interface Ground {
  /** Seconds before its beat that an enemy stands ready, and the last step in metres that it keeps for the end. */
  readonly ready: number;
  readonly short: number;
  /** How far an enemy may turn away from the camera to face the hero, in radians. */
  readonly maxTurn: number;
  /** Where the enemy of a note has to be at a song time. */
  spot(l: LiveNote, t: number): Spot;
  /** Where it comes from. */
  entry(l: LiveNote): Spot;
  /** Where the hero stands to strike an enemy from `gap` metres away. */
  post(l: LiveNote, spot: Spot, gap: number, hero: Spot): Spot;
  /** Where the hero waits when no enemy is close. Null: wherever she is. */
  readonly home: Spot | null;
  /** Speed of a beaten enemy, in metres per second. */
  fling(l: LiveNote, foe: Spot, hero: Spot): { x: number; y: number; z: number };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const angle = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, to.z - from.z);

export interface BlowContext { t: number; spb: number; tier: number }

export class Brawl {
  readonly foes: (Foe | null)[] = Array.from({ length: BODIES }, () => null);
  /** Times an enemy found no free body, for tests. */
  crowded = 0;
  private readonly logic: GameLogic;
  private readonly hero: Hero;
  private readonly fx: Effects;
  private readonly ground: Ground;
  private readonly strikes: string[];
  private next = 0;
  /** Song time of the hero's last order, and of the last blow with both arms. */
  private busyAt = -99;
  private splitAt = -99;
  /** The enemy she is working on, and the distance her blows need. */
  private target: Foe | null = null;
  private gap = 0.6;

  constructor(logic: GameLogic, hero: Hero, fx: Effects, ground: Ground) {
    this.logic = logic;
    this.hero = hero;
    this.fx = fx;
    this.ground = ground;
    this.strikes = planStrikes(logic.notes.map((l) => l.n));
  }

  // ---------------------------------------------------------------- what happens to the notes

  on(e: GameEvent, c: BlowContext) {
    if (e.k === 'failed') {
      for (const f of this.foes) if (f?.state === 'coming' || f?.state === 'held') this.watch(f);
      return;
    }
    if (e.k !== 'hit' && e.k !== 'tick') return;
    const foe = this.foes.find((f) => f?.note === e.note) ?? this.enter(e.note, c.t);
    if (e.k === 'tick') this.tick(foe, e.ok, c);
    else if (e.judge === 'miss') this.missed(foe, e.part, c);
    else if (e.part === 'head') this.grab(foe, e.judge, c);
    else this.beat(foe, e.judge, e.part, c);
  }

  private beat(foe: Foe, judge: Judge, part: string, c: BlowContext) {
    const { index, n } = foe.note;
    const move = part === 'tail' ? FINISHERS[Math.floor(chance(index, 5) * FINISHERS.length)] + (index % 2 ? 'R' : 'L') : this.strikes[index];
    const used = part !== 'tail' && this.both(foe.note, judge, c) ? 'split' : this.strike(foe, move, judge, c, !!n.accent);
    const power = (judge === 'perfect' ? 1 : judge === 'great' ? 0.8 : 0.55) * (n.type === 'flick' ? 1.35 : part === 'tail' ? 1.2 : 1);
    const v = this.ground.fling(foe.note, foe, this.hero.position);
    foe.state = 'flying';
    foe.age = -CONTACT;
    foe.impact = { height: blowOf(used).height, power };
    [foe.vx, foe.vy, foe.vz] = [v.x, v.y, v.z];
    foe.spin = 5 + chance(index, 6) * 5;
  }

  /** A pair is beaten with one blow to both sides. True if that blow covers this note. */
  private both(l: LiveNote, judge: Judge, c: BlowContext) {
    if (!l.twin || l.twin.judge === 'miss') return false;
    if (this.splitAt !== l.n.t) {
      this.splitAt = l.n.t;
      this.busyAt = c.t;
      const mates = this.foes.filter((f) => f && (f.note === l || f.note === l.twin)) as Foe[];
      const mid = { x: mates.reduce((s, f) => s + f.x, 0) / mates.length, z: mates.reduce((s, f) => s + f.z, 0) / mates.length };
      this.target = null;
      this.hero.faceTo(0);
      this.hero.goTo(mid.x, mid.z - 0.02);
      // Too far apart for her arms: the blow leaves her fists and flies the rest of the way.
      for (const f of mates) if (Math.hypot(f.x - mid.x, f.z - mid.z) > 0.8) this.fx.streak(mid, f, f.tint);
      this.hero.trigger(l.n.accent || c.tier >= 2 ? 'splitKick' : 'split', { ...c, judge });
    } else this.hero.pulse(0.5);
    return true;
  }

  private strike(foe: Foe, move: string, judge: Judge | undefined, c: BlowContext, accent = false, hold = 0) {
    this.target = foe;
    this.gap = blowOf(move).reach + 0.1;
    const p = this.hero.position;
    const at = this.ground.post(foe.note, foe, this.gap, p);
    // With two thumbs the next enemy can be at the other end of the stage: the blow gets there before she does.
    if (Math.hypot(at.x - p.x, at.z - p.z) > 0.9) this.fx.streak(p, foe, foe.tint);
    this.hero.goTo(at.x, at.z);
    this.hero.faceTo(angle(at, foe));
    this.hero.trigger(move, { ...c, judge, accent, hold });
    this.busyAt = c.t;
    return move;
  }

  private grab(foe: Foe, judge: Judge, c: BlowContext) {
    foe.state = 'held';
    foe.flash = 1;
    this.set(foe, 'hurt', 0.07);
    if (!this.both(foe.note, judge, c)) this.strike(foe, this.strikes[foe.note.index], judge, c, false, foe.note.n.end - c.t);
    this.fx.impact(foe.x, 1.2, foe.z, 0.6, foe.tint);
  }

  private tick(foe: Foe, ok: boolean, c: BlowContext) {
    if (foe.state !== 'held') return;
    if (!ok) {
      this.set(foe, 'guard', 0.12);
      return;
    }
    foe.flash = 1;
    this.set(foe, foe.pose === 'hurt' ? 'hurtR' : 'hurt', 0.07);
    this.fx.impact(foe.x, 1 + chance(foe.poses, 7) * 0.4, foe.z, 0.4, foe.tint);
    // Back to this enemy after a blow at another one, or when the ribbon was picked up late.
    const { n, index, twin } = foe.note;
    const mate = twin?.holding ? this.foes.find((f) => f?.note === twin && f.state === 'held') : null;
    if (mate && Math.hypot(mate.x - foe.x, mate.z - foe.z) > 1.4) {
      // One in each hand, out of reach of each other: she stays in the middle and strikes from afar.
      const mid = { x: (foe.x + mate.x) / 2, z: (foe.z + mate.z) / 2 };
      this.target = null;
      this.hero.goTo(mid.x, mid.z);
      this.hero.faceTo(angle(mid, foe));
      this.fx.streak(mid, foe, foe.tint);
      if (c.t - this.busyAt > 0.2) this.hero.trigger(foe.poses % 2 ? 'jabR' : 'jabL', { ...c, judge: undefined });
      this.busyAt = c.t;
      return;
    }
    if (c.t - this.busyAt > 0.2 && n.end - c.t > 0.15) this.strike(foe, this.strikes[index], undefined, c, false, n.end - c.t);
  }

  private missed(foe: Foe, part: string, c: BlowContext) {
    const late = part === 'head' && foe.note.n.end - c.t > 0.2;
    foe.state = late ? 'held' : 'leaving';
    foe.age = 0;
    this.set(foe, foe.note.index % 2 ? 'crossR' : 'cross', 0.06);
    this.hero.faceTo(angle(this.hero.position, foe));
    this.hero.trigger(foe.note.index % 2 ? 'hurtR' : 'hurtL', { t: c.t, spb: c.spb, judge: 'great', tier: 0 });
    this.busyAt = c.t;
    const p = this.hero.position;
    const near = Math.min(0.3, 0.25 / (Math.hypot(p.x - foe.x, p.z - foe.z) || 1));
    if (near < 0.25) this.fx.streak(foe, p, 'hurt');
    this.fx.hurt(mix(p.x, foe.x, near), 1.2, mix(p.z, foe.z, near) + 0.1);
  }

  // ---------------------------------------------------------------- every frame

  update(t: number, dt: number) {
    const { notes } = this.logic;
    for (; this.next < notes.length && notes[this.next].n.t - t <= LEAD; this.next++) {
      const l = notes[this.next];
      if (l.state !== 'done' && !this.foes.some((f) => f?.note === l)) this.enter(l, t);
    }
    this.foes.forEach((f, i) => {
      if (!f) return;
      f.flash *= Math.exp(-dt * 9);
      if (f.state === 'coming') this.approach(f, t);
      else if (f.state === 'held') this.hold(f, t, dt);
      else if (f.state === 'flying') this.fly(f, dt);
      else if (f.state === 'leaving') this.leave(f, dt);
      if (f.solid <= 0 && (f.state === 'flying' || f.state === 'leaving')) this.foes[i] = null;
    });
    if (t - this.busyAt > 0.24) this.wait(t);
  }

  /** Between blows the hero turns to the next enemy in line. */
  private wait(t: number) {
    let next: Foe | null = null;
    for (const f of this.foes) {
      if (!f || (f.state !== 'coming' && f.state !== 'held')) continue;
      if (f.state === 'held' && f.note.holding) return;
      if (!next || f.note.n.t < next.note.n.t) next = f;
    }
    const { hero, ground } = this;
    if (next && next.note.n.t - t < (ground.home ? 0.62 : 0.9)) {
      const spot = ground.spot(next.note, t);
      const at = ground.home ?? ground.post(next.note, spot, 0.75, hero.position);
      hero.goTo(at.x, at.z);
      hero.faceTo(angle(at, spot));
      return;
    }
    if (ground.home) hero.goTo(ground.home.x, ground.home.z);
    if (!next || next.note.n.t - t > 1.1) hero.faceTo(0);
  }

  private enter(l: LiveNote, t: number): Foe {
    const { n } = l;
    const at = this.ground.entry(l);
    const foe: Foe = {
      note: l, state: 'coming', ...at, y: 0, yaw: 0, tilt: 0,
      size: n.type === 'flick' ? 1.05 : n.type === 'slider' ? 0.96 : 0.87,
      tint: n.type === 'flick' ? 2 : n.color,
      pose: 'guard', blend: 0.01, poses: 0, solid: 0, flash: 0, heat: 0, age: 0, vx: 0, vy: 0, vz: 0, spin: 0, impact: null,
    };
    let i = this.foes.indexOf(null);
    if (i < 0) {
      // Every body is in use: take the one that has been beaten the longest.
      this.crowded++;
      i = this.foes.reduce((a, f, k) => (f!.age > this.foes[a]!.age ? k : a), 0);
    }
    this.foes[i] = foe;
    this.approach(foe, t);
    return foe;
  }

  private set(f: Foe, pose: string, blend: number) {
    if (f.pose === pose) return;
    f.pose = pose;
    f.blend = blend;
    f.poses++;
  }

  private face(f: Foe) {
    // Turned a little to the camera, so that the glowing eyes stay visible.
    const p = this.hero.position;
    const max = this.ground.maxTurn;
    f.yaw = Math.max(-max, Math.min(max, angle(f, { x: p.x, z: p.z + 0.22 })));
  }

  private approach(f: Foe, t: number) {
    const left = f.note.n.t - t;
    const from = this.ground.entry(f.note);
    const spot = this.ground.spot(f.note, t);
    // Runs up to just out of reach, then steps in to swing.
    const { ready } = this.ground;
    const run = clamp01(1 - (left - ready) / (LEAD - ready));
    const step = smooth(clamp01(1 - left / ready));
    const d = Math.hypot(from.x - spot.x, from.z - spot.z) || 1;
    const short = Math.min(1, this.ground.short / d) * (1 - step);
    f.x = mix(from.x, mix(spot.x, from.x, short), run);
    f.z = mix(from.z, mix(spot.z, from.z, short), run);
    f.solid = clamp01((LEAD - left) / 0.3);
    f.heat = smooth(clamp01(1 - (left - 0.15) / 0.5));
    this.face(f);
    if (left > ready + 0.06) {
      const swift = 0.17;
      this.stride(f, left, swift);
    } else if (left > 0.17) this.set(f, 'guard', 0.12);
    // Its own punch would land when the note runs out: that is the moment the player has to beat.
    else if (left > -0.04) this.set(f, f.note.index % 2 ? 'windupR' : 'windup', 0.15);
    else this.set(f, f.note.index % 2 ? 'crossR' : 'cross', 0.12);
    if (f.note.state === 'done') this.escape(f);
  }

  private stride(f: Foe, t: number, swift: number) {
    this.set(f, Math.floor((t + f.note.index * 0.07) / swift) % 2 ? 'runA' : 'runAR', swift * 0.95);
  }

  private hold(f: Foe, t: number, dt: number) {
    const spot = this.ground.spot(f.note, t);
    const k = 1 - Math.exp(-dt * 40);
    // She keeps up with an enemy that is dragged along.
    if (this.target === f && f.note.holding) {
      const at = this.ground.post(f.note, spot, this.gap, this.hero.position);
      this.hero.goTo(at.x, at.z);
      this.hero.faceTo(angle(at, spot));
    }
    const p = this.hero.position;
    const d = Math.hypot(spot.x - p.x, spot.z - p.z) || 1;
    // Each blow drives it back a little.
    const back = 0.1 * f.flash;
    f.x += (spot.x + ((spot.x - p.x) / d) * back - f.x) * k;
    f.z += (spot.z + ((spot.z - p.z) / d) * back - f.z) * k;
    this.face(f);
    f.age += dt;
    // Nobody holds it: it makes off along the ribbon.
    if (!f.note.holding && f.age > 0.3) this.stride(f, t, 0.17);
    // The ribbon ran out without being touched: nothing else will be reported.
    if (f.note.state === 'done') this.escape(f);
  }

  private escape(f: Foe) {
    f.state = 'leaving';
    f.age = 0;
  }

  private fly(f: Foe, dt: number) {
    const before = f.age;
    f.age += dt;
    if (f.age < 0) return;
    f.heat = 0;
    if (before < 0) {
      f.flash = 1;
      this.set(f, 'flung', 0.09);
      if (f.impact) this.fx.impact(f.x, f.impact.height, f.z, f.impact.power, f.tint);
    }
    f.vy -= GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    if (f.y < 0) {
      // Slammed down: bounces once.
      f.y = 0;
      f.vy = Math.abs(f.vy) * 0.62;
    }
    f.tilt += f.spin * dt;
    f.solid = 1 - clamp01((f.age - FLIGHT * 0.45) / (FLIGHT * 0.55));
  }

  private leave(f: Foe, dt: number) {
    f.age += dt;
    f.heat = 0;
    if (f.age > 0.16) {
      this.set(f, 'guard', 0.16);
      const p = this.hero.position;
      const d = Math.hypot(f.x - p.x, f.z - p.z) || 1;
      f.x += ((f.x - p.x) / d) * 1.7 * dt;
      f.z += ((f.z - p.z) / d) * 1.7 * dt - 0.9 * dt;
      f.y = 0.16 * Math.max(0, Math.sin(clamp01((f.age - 0.16) / 0.3) * Math.PI));
    }
    f.solid = 1 - clamp01((f.age - 0.22) / (ESCAPE - 0.22));
  }

  /** The hero is down: whoever is left stops to gloat. */
  private watch(f: Foe) {
    f.state = 'watching';
    this.set(f, 'powerFists', 0.3);
  }
}
