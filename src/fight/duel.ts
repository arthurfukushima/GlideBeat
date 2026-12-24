// The boss battle: two fighters who stand their ground and trade blows, one for every note.
//
// Has no graphics. It says where both of them are, which pose they are in and which fist has to touch
// which part of the other; src/stage/spar.ts draws that. All times are song times, so a blow and the
// block that stops it can't drift apart.

import type { GameEvent, GameLogic, LiveNote } from '../game/logic.ts';
import { bossHp, type Judge } from '../game/scoring.ts';
import type { V3 } from '../dancer/poses.ts';
import type { BlowContext, Spot } from './brawl.ts';
import { type Beat, planBout } from './bout.ts';
import { HER, HIM, type Limb, type Part, poseOf } from './contact.ts';
import { type Answer, type Blow, COVER, DODGES, type Dodge, HERS, HIS, meetingOf, type Outcome, STANCE } from './exchanges.ts';

export interface Actor {
  /** Metres: +x is screen right, +z towards the camera, y up from the street. */
  x: number;
  y: number;
  z: number;
  /** Radians: the way they face, and how far they have tipped over backwards. */
  yaw: number;
  tilt: number;
  pose: string;
  /** Counts the poses. Each is blended into from `start`, for `blend` seconds, unless `swing` says how far along it is. */
  acts: number;
  start: number;
  blend: number;
  snap: number;
  swing: number | null;
  /** 0 to 1: white flash when struck, glow before a blow, how solid, how badly hurt. */
  flash: number;
  heat: number;
  solid: number;
  hurt: number;
}

/** A blow on its way: these limbs have to meet one of these parts. */
export interface Grip {
  hers: boolean;
  limbs: Limb[];
  from?: V3;
  parts: Part[];
  /** How far the limbs are led to that spot, from 0 to 1. */
  k: number;
  /** She got out of the way: nothing may touch. */
  dodged: boolean;
  /** Set when it lands, until the drawing has shown it. */
  hit: Hit | null;
}
export interface Hit { kind: 'hit' | 'block' | 'hurt' | 'dodge'; power: number; blow: string; t: number }

interface Clash {
  /** The note it answers, and when that was tapped. */
  note: number;
  tap: number;
  hers: boolean;
  name: string;
  blow: Blow;
  outcome: Outcome;
  answer: Answer;
  /** Launched and landing, in song time. */
  since: number;
  at: number;
  push: number;
  dodge: Dodge | null;
  counter: string | null;
  /** Held up behind both arms, or knocked out by this one. */
  cover: boolean;
  ko: boolean;
}

interface Launch { note: number; tap: number; hers: boolean; name: string; outcome: Outcome; at: number; beat: Beat | null; ko: boolean; weak: boolean }

/** Seconds: his fist starts before the beat, and lands this long after it when nobody stops it. */
const SWING = 0.07;
const LATE = 0.05;
/** Longest and shortest wind-up. */
const WIND = 0.5;
const QUICK = 0.16;
/** Blows of a ribbon are launched ahead, to land right on their tick. */
const AHEAD = 0.075;
/** Seconds a heavy blow freezes both of them. */
const STOP = 0.05;
/** Direction from her to him: mostly across the screen, a bit away from the camera. Radians. */
export const HEADING = (33 * Math.PI) / 180;
/** Most they turn around each other in one blow, and how far from the middle of the street they may stand. */
const TURN = 0.2;
export const ROOM = 1.32;
/** Metres apart when nothing happens. */
const APART = 1.12;
const GRAVITY = 9.5;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const TAU = Math.PI * 2;

/** One of the two, with everything about them that takes time. */
class Fighter {
  readonly actor: Actor;
  readonly hers: boolean;
  private readonly glide = { x0: 0, z0: 0, x1: 0, z1: 0, t0: -9, t1: -9, out: true };
  private readonly hop = { t0: -9, peak: -9, t1: -9, h: 0 };
  private readonly whirl = { t0: -9, t1: -9, turns: 0 };
  private readonly flip = { t0: -9, t1: -9, turns: 0 };
  /** When they go back to their guard. */
  free = -9;
  private bob = -1;

  constructor(hers: boolean, x: number, z: number) {
    this.hers = hers;
    this.actor = { x, y: 0, z, yaw: 0, tilt: 0, pose: this.name(STANCE[hers ? 'hers' : 'his'][0]), acts: 0, start: -9, blend: 0.01, snap: 0, swing: null, flash: 0, heat: 0, solid: 1, hurt: 0 };
    this.stay();
  }
  private name(pose: string) {
    return poseOf(this.hers ? HER : HIM, pose);
  }
  is(pose: string) {
    return this.actor.pose === this.name(pose);
  }

  act(pose: string, start: number, blend: number, snap = 0.3) {
    const { actor } = this;
    actor.pose = this.name(pose);
    actor.start = start;
    actor.blend = Math.max(0.02, blend);
    actor.snap = snap;
    actor.swing = null;
    actor.acts++;
    this.bob = -1;
  }

  /** Slides to a place. `out` slows down towards the end, like someone who is pushed. */
  go(x: number, z: number, t0: number, t1: number, out = true) {
    Object.assign(this.glide, { x0: this.actor.x, z0: this.actor.z, x1: x, z1: z, t0, t1: Math.max(t1, t0 + 0.02), out });
  }
  stay() {
    const { x, z } = this.actor;
    Object.assign(this.glide, { x0: x, z0: z, x1: x, z1: z, t0: -9, t1: -8 });
  }
  /** Where they will be. */
  get end(): Spot {
    return { x: this.glide.x1, z: this.glide.z1 };
  }
  /** Where they will be at a time. */
  at(t: number): Spot {
    const { x0, z0, x1, z1, t0, t1, out } = this.glide;
    const u = clamp01((t - t0) / (t1 - t0));
    const e = out ? 1 - (1 - u) ** 2.4 : u;
    return { x: mix(x0, x1, e), z: mix(z0, z1, e) };
  }
  get sliding() {
    return this.glide.t1 > this.glide.t0 + 0.021 && (this.glide.x0 !== this.glide.x1 || this.glide.z0 !== this.glide.z1);
  }

  leap(t0: number, peak: number, h: number, hang = 0.04) {
    if (h <= 0) return;
    Object.assign(this.hop, { t0, peak, h, t1: peak + hang + Math.sqrt((2 * h) / GRAVITY) });
  }
  turnRound(t0: number, t1: number, turns: number) {
    Object.assign(this.whirl, { t0, t1, turns });
  }
  somersault(t0: number, t1: number, turns: number) {
    Object.assign(this.flip, { t0, t1, turns });
  }
  /** Back on their feet, whatever they were doing. */
  settle() {
    this.stay();
    for (const o of [this.hop, this.whirl, this.flip]) o.t0 = o.t1 = -9;
    this.actor.y = this.actor.tilt = 0;
    this.free = -9;
  }

  /** The guard, sinking and rising with the beat. */
  idle(t: number, beat: number, spb: number, blend = 0.22) {
    const b = Math.floor(beat);
    if (b === this.bob) return;
    const first = this.bob < 0;
    const pose = STANCE[this.hers ? 'hers' : 'his'][((b % 2) + 2) % 2];
    if (!first && this.is(pose)) return;
    this.act(pose, t, first ? blend : Math.min(0.32, spb * 0.75), 0.15);
    this.bob = b;
  }

  update(t: number, dt: number, other: Actor) {
    const a = this.actor;
    ({ x: a.x, z: a.z } = this.at(t));
    const { hop, whirl, flip } = this;
    if (t <= hop.t0 || t >= hop.t1) a.y = 0;
    else if (t < hop.peak) a.y = hop.h * (1 - (1 - (t - hop.t0) / (hop.peak - hop.t0)) ** 2);
    else a.y = hop.h * (1 - clamp01((t - hop.t1 + Math.sqrt((2 * hop.h) / GRAVITY)) / Math.sqrt((2 * hop.h) / GRAVITY)) ** 2);
    const w = clamp01((t - whirl.t0) / (whirl.t1 - whirl.t0));
    a.yaw = Math.atan2(other.x - a.x, other.z - a.z) + (w < 1 ? smooth(w) * TAU * whirl.turns : 0);
    const f = clamp01((t - flip.t0) / (flip.t1 - flip.t0));
    if (flip.t1 > 0) a.tilt = f < 1 ? -smooth(f) * TAU * flip.turns : 0;
    a.flash *= Math.exp(-dt * 14);
  }
}

export class Duel {
  readonly her: Actor;
  readonly him: Actor;
  /** The blow that is landing, for the drawing. */
  grip: Grip | null = null;
  /** The clock of the fight: song time, or its own time once the song is over. */
  now = -9;
  /** The song is over, won or lost. */
  over = false;
  beaten = false;
  /** Everything that has landed, for tests and tuning. */
  readonly landed: { t: number; note: number; blow: string; hers: boolean; outcome: Outcome; tap: number }[] = [];

  readonly beats: Beat[];
  private readonly logic: GameLogic;
  private readonly lady: Fighter;
  private readonly giant: Fighter;
  /** The beat of every note, and of its end. Beats that are over. */
  private readonly main = new Map<number, number>();
  private readonly tails = new Map<number, number>();
  private readonly done: boolean[];
  private i = 0;
  private clash: Clash | null = null;
  /** A blow that waits for the one before it to be seen landing, and frames since that one did. */
  private queued: Launch | null = null;
  private seen = 0;
  private noteOf = -1;
  private tapAt = 0;
  /** His next blow: how far he is, and when it was let go. */
  private wind: { beat: Beat; stage: 'load' | 'swing'; s0: number; t0: number; from: number } | null = null;
  private lastAt = -9;
  private release = -9;
  private spb = 0.5;
  private tier = 0;
  private counter: { at: number; name: string; ko: boolean } | null = null;
  private slow = 1;
  private ended: 'won' | 'lost' | 'down' | null = null;
  private endT = 0;
  private celebrated = false;

  constructor(logic: GameLogic, bpm: number, mirror = false) {
    this.logic = logic;
    const { beats, hers } = planBout(logic.notes.map((l) => l.n), bpm, mirror);
    this.beats = beats;
    logic.notes.forEach((l, i) => (l.hue = hers[i] ? 0 : 1));
    beats.forEach((b, i) => {
      if (b.kind === 'tail') this.tails.set(b.note, i);
      else if (b.kind !== 'tick') {
        this.main.set(b.note, i);
        if (b.twin !== null) this.main.set(b.twin, i);
      }
    });
    this.done = beats.map(() => false);
    const [x, z] = [(Math.cos(HEADING) * APART) / 2, (Math.sin(HEADING) * APART) / 2];
    this.lady = new Fighter(true, -x, z);
    this.giant = new Fighter(false, x, -z);
    this.her = this.lady.actor;
    this.him = this.giant.actor;
    this.lady.update(0, 0, this.him);
    this.giant.update(0, 0, this.her);
    this.giant.act('powerFists', -9, 0.01);
    this.giant.free = -1.1;
  }

  /** Health of the boss, from 1 to 0. */
  get hp() {
    return bossHp(this.logic.board, this.logic.judgements);
  }

  /** A blow is on its way. */
  get coming() {
    return !!this.newest;
  }
  private get newest(): Clash | Launch | null {
    return this.queued ?? this.clash;
  }

  // ---------------------------------------------------------------- what happens to the notes

  on(e: GameEvent, c: BlowContext) {
    this.spb = c.spb;
    this.tier = c.tier;
    if (e.k === 'failed') return this.fail(c.t);
    if (this.over) return;
    if (e.k === 'arm') {
      // The swipe is still to come: she gets ready, and his blow hangs in the air.
      if (!this.newest) this.lady.act('guardLow', c.t, 0.08);
      return;
    }
    if (e.k !== 'hit') return;
    this.tapAt = c.t;
    const i = (e.part === 'tail' ? this.tails : this.main).get(e.note.index);
    if (i === undefined) return;
    const beat = this.beats[i];
    this.noteOf = e.note.index;
    const last = this.logic.finished && this.hp <= 0;
    if (e.judge !== 'miss') this.him.hurt = 1 - this.hp;
    if (e.part === 'tail') return this.tail(beat, i, e.judge, c, last);
    if (this.done[i]) return this.second(e.judge, c, last);
    this.done[i] = true;
    this.answer(beat, e.judge, c, last);
  }

  private answer(b: Beat, judge: Judge, c: BlowContext, ko: boolean) {
    const { t } = c;
    if (judge === 'miss') {
      // Her chance is gone and he takes his, or his blow gets through.
      if (b.hers) this.launch(false, this.him.x < 0 ? 'cross' : 'jab', 'lands', t, t + LATE + 0.05, b);
      else this.launch(false, b.blow, 'lands', t, t + LATE, b);
      return;
    }
    if (b.hers) {
      const name = this.upgrade(b, judge);
      this.launch(true, name, judge === 'good' ? 'blocked' : 'lands', t, t + HERS[name].time, b, ko);
    } else if (b.kind === 'flick' && judge !== 'good') this.launch(false, b.blow, 'dodged', t, t + 0.09, b, ko);
    else this.launch(false, b.blow, 'blocked', t, t + HIS[b.blow].time, b, ko, judge === 'good');
  }

  /** The other thumb of a pair. The blow is already on its way: only a mistake changes anything. */
  private second(judge: Judge, c: BlowContext, ko: boolean) {
    const c0 = this.newest;
    if (judge === 'miss' && !(c0 && !c0.hers && c0.outcome === 'lands')) this.launch(false, 'jab', 'lands', c.t, c.t + LATE + 0.05, null);
    else if (ko && c0) c0.ko = true;
    else this.her.flash = Math.max(this.her.flash, 0.3);
  }

  private tail(b: Beat, i: number, judge: Judge, c: BlowContext, ko: boolean) {
    const c0 = this.newest;
    const early = this.done[i] && c0 && c0.at >= c.t - 0.05 && c0.hers === b.hers;
    this.done[i] = true;
    if (judge === 'miss') return this.launch(false, 'jab', 'lands', c.t, c.t + LATE + 0.03, b);
    if (early) {
      c0.ko = ko;
      return;
    }
    this.answer(b, judge, c, ko);
  }

  /** In Fever she takes off whenever there is time to. */
  private upgrade(b: Beat, judge: Judge) {
    if (this.tier < 3 || judge === 'good' || b.twin !== null || Math.min(b.before, b.after) < 0.3) return b.blow;
    const list = b.after > 0.5 ? ['whirlKick', 'flyingKnee', 'flyingPunch', 'flyingKick', 'spinKick'] : ['flyingKnee', 'flyingPunch', 'risingBlow'];
    return list[(b.note * 7 + b.turn) % list.length];
  }

  // ---------------------------------------------------------------- blows

  /** Sends a blow on its way, to land at `at`. Whoever is struck, blocks or dodges is there on time. */
  private launch(hers: boolean, name: string, outcome: Outcome, t: number, at: number, b: Beat | null, ko = false, weak = false) {
    if (this.queued) {
      // Three at once: the first is cut short.
      if (this.clash) this.land(Math.min(t, this.clash.at));
      this.next(t);
    }
    if (this.clash || this.grip?.hit) {
      // Every blow is seen landing before the next one starts.
      this.queued = { note: this.noteOf, tap: this.tapAt, hers, name, outcome, at, beat: b, ko, weak };
      return;
    }
    const blow = (hers ? HERS : HIS)[name];
    const cover = !hers && outcome === 'blocked' && !!b?.cover && b.kind !== 'flick';
    const answer = outcome === 'blocked' ? (cover ? COVER : blow.blocked) : blow.lands;
    const [me, you] = hers ? [this.lady, this.giant] : [this.giant, this.lady];
    // Into range, turning back a little towards the way the camera sees them best.
    const target = outcome === 'dodged' ? you.at(t) : you.at(at);
    const { gap } = meetingOf(hers, name, outcome, cover);
    const from = me.actor;
    let angle = Math.atan2(-(from.z - target.z), from.x - target.x);
    const want = hers ? Math.PI + HEADING : HEADING;
    const off = Math.atan2(Math.sin(want - angle), Math.cos(want - angle));
    angle += Math.max(-TURN, Math.min(TURN, off));
    const spot = this.keep({ x: target.x + Math.cos(angle) * gap, z: target.z - Math.sin(angle) * gap }, hers);
    me.go(spot.x, spot.z, t, at, false);

    const { wind } = this;
    if (!hers && wind?.stage === 'swing' && this.him.swing !== null && wind.beat === b && b.blow === name) {
      // Already swinging: the rest of the way takes until the contact.
      Object.assign(wind, { s0: this.him.swing, t0: t, from: at });
    } else {
      me.act(blow.pose, t, at - t, hers ? 0.4 : 0.1);
      this.wind = null;
    }
    if (blow.lift) me.leap(t, at, blow.lift);
    const dodge = outcome === 'dodged' && b?.dodge ? DODGES[b.dodge] : null;
    if (outcome === 'blocked') you.act(answer.pose, t, Math.min(0.06, at - t), 0.3);
    else if (dodge) {
      you.act(dodge.pose, t, at - t - 0.01, 0.1);
      const spotOf = this.beside(you, me, dodge.back, dodge.aside);
      you.go(spotOf.x, spotOf.z, t, at + 0.1);
      if (dodge.lift) you.leap(t, at + 0.02, dodge.lift, 0.06);
      if (dodge.flip) you.somersault(t, at + 0.34, dodge.flip);
    }
    me.free = you.free = at + 9;
    const usual = b && (hers ? outcome === 'lands' : outcome === 'blocked') ? b.push : answer.push;
    this.clash = {
      note: this.noteOf, tap: this.tapAt, hers, name, blow, outcome, answer, since: t, at, dodge, cover, ko,
      push: usual * (weak ? 2.2 : 1),
      counter: b?.counter ?? (ko && !hers ? 'uppercut' : null),
    };
    this.grip = { hers, limbs: blow.limbs, from: blow.from, parts: answer.parts, k: 0, dodged: outcome === 'dodged', hit: null };
    this.release = at + 9;
    if (!hers) this.him.heat = 1;
  }

  private next(t: number) {
    const q = this.queued!;
    this.queued = null;
    if (this.grip) this.grip.hit = null;
    const [note, tap] = [this.noteOf, this.tapAt];
    this.noteOf = q.note;
    this.tapAt = q.tap;
    this.launch(q.hers, q.name, q.outcome, t, Math.max(q.at, t + 0.03), q.beat, q.ko, q.weak);
    this.noteOf = note;
    this.tapAt = tap;
  }

  /** The moment of contact. */
  private land(t: number) {
    const c = this.clash!;
    this.clash = null;
    const [me, you] = c.hers ? [this.lady, this.giant] : [this.giant, this.lady];
    const heavy = c.blow.power >= 0.75;
    const stop = heavy ? STOP : 0.02;
    this.lastAt = t;
    this.release = t + stop;
    this.landed.push({ t, note: c.note, blow: c.name, hers: c.hers, outcome: c.outcome, tap: c.tap });
    if (this.landed.length > 2000) this.landed.shift();
    if (this.grip) {
      this.grip.k = 1;
      this.seen = 0;
      this.grip.hit = { kind: c.outcome === 'dodged' ? 'dodge' : c.outcome === 'blocked' ? 'block' : c.hers ? 'hit' : 'hurt', power: c.blow.power, blow: c.name, t };
    }
    me.free = t + stop + (heavy ? 0.22 : 0.15);
    if (c.outcome === 'dodged') {
      you.free = t + (c.dodge?.flip ? 0.34 : 0.2);
      if (c.counter) this.counter = { at: t + 0.17, name: c.counter, ko: c.ko };
      return;
    }
    const back = this.beside(you, me, c.push, 0);
    you.go(back.x, back.z, t + stop, t + stop + 0.14 + c.push * 0.4);
    if (c.outcome === 'lands') {
      const then = c.answer.then;
      const pose = then.find((p) => !you.is(p)) ?? then[0];
      you.act(pose, t + stop * 0.7, 0.07, 0.6);
      you.actor.flash = 0.3 + 0.5 * c.blow.power;
      you.free = t + stop + (heavy ? 0.42 : 0.28);
      if (c.blow.spin && !c.ko) me.turnRound(t + stop, t + stop + 0.34, c.blow.spin);
    } else {
      you.actor.flash = Math.max(you.actor.flash, 0.35);
      you.free = t + stop + (heavy ? 0.26 : 0.18);
    }
    if (c.ko) this.knockOut(t + stop);
  }

  /** A place further from the other one, and to the side. Nobody leaves the street. */
  private beside(who: Fighter, other: Fighter, back: number, aside: number): Spot {
    const a = who.actor, o = other.actor;
    const d = Math.hypot(a.x - o.x, a.z - o.z) || 1;
    const [ex, ez] = [(a.x - o.x) / d, (a.z - o.z) / d];
    // Aside is towards the camera, for both.
    const s = ex > 0 ? 1 : -1;
    return this.keep({ x: a.x + ex * back - ez * aside * s, z: a.z + ez * back + ex * aside * s }, who.hers);
  }

  /** On the street. What the walls don't allow sideways goes along the street instead. */
  private keep(p: Spot, hers: boolean): Spot {
    const x = Math.max(-ROOM, Math.min(ROOM, p.x));
    return { x, z: p.z + Math.abs(p.x - x) * (hers ? 1 : -1) };
  }

  // ---------------------------------------------------------------- every frame

  update(t: number, dt: number) {
    if (this.over) {
      this.now += dt * this.slow;
      this.slow = Math.min(1, this.slow + dt * 1.6);
    } else {
      if (t < this.now - 0.05) this.rewind();
      this.now = t;
    }
    const { now } = this;
    if (this.grip?.hit && this.seen++ > 0) this.grip.hit = null;
    if (this.queued && !this.clash && !this.grip?.hit) this.next(now);
    if (this.clash && now >= this.clash.at) this.land(now);
    if (!this.over) {
      this.ribbons(now);
      this.windUp(now);
    } else this.finale(now);
    if (this.counter && !this.newest && now >= this.counter.at) {
      const { name, ko } = this.counter;
      this.counter = null;
      const next = this.beats[this.i];
      if (ko || !next || next.t - now > 0.3) this.launch(true, name, 'lands', now, now + HERS[name].time, null, ko);
    }
    this.rest(now);
    this.lady.update(now, dt, this.him);
    if (this.ended !== 'won' || !this.beaten) this.giant.update(now, dt, this.her);
    else this.fall(now, dt);
    if (this.grip) {
      const c = this.clash;
      this.grip.k = c ? smooth(clamp01((now - c.since) / (c.at - c.since))) : 1 - smooth(clamp01((now - this.release) / 0.07));
      if (!c && this.grip.k <= 0 && !this.grip.hit) this.grip = null;
    }
    this.him.heat *= this.wind ? 1 : Math.exp(-dt * 7);
  }

  /** The song jumped back a little after a pause: both of them start again from their guard. */
  private rewind() {
    this.clash = this.queued = this.grip = this.wind = this.counter = null;
    this.release = this.lastAt = -9;
    for (const f of [this.lady, this.giant]) {
      f.settle();
      f.act(STANCE[f.hers ? 'hers' : 'his'][0], -9, 0.02);
    }
  }

  /** While a ribbon lasts, the blows come by themselves: right on its ticks, and one to end it. */
  private ribbons(t: number) {
    const { beats, done } = this;
    for (let i = this.i; i < beats.length && beats[i].t - t < AHEAD; i++) {
      const b = beats[i];
      if (done[i] || (b.kind !== 'tick' && b.kind !== 'tail')) continue;
      const l = this.logic.notes[b.note];
      if (b.kind === 'tail' && (l.state === 'done' ? false : !l.holding)) continue;
      if (b.kind === 'tail' && l.state === 'done') {
        done[i] = true;
        continue;
      }
      done[i] = true;
      const at = Math.max(b.t, t + 0.03);
      if (b.t < t - 0.1) continue;
      this.noteOf = b.note;
      this.tapAt = b.t;
      if (b.hers && l.holding) this.launch(true, b.blow, 'lands', t, at, b);
      else if (!b.hers) this.launch(false, b.blow, l.holding ? 'blocked' : 'lands', t, at, b);
    }
    while (done[this.i]) this.i++;
  }

  /** He draws back before each of his blows, and starts to swing just before the beat. */
  private windUp(t: number) {
    const { giant, him, beats, done } = this;
    let w = this.wind;
    if (w?.stage === 'swing' && w.from >= 0) {
      // Let go: lands on time.
      const u = clamp01((t - w.t0) / (w.from - w.t0));
      if (him.swing !== null) him.swing = mix(w.s0, 1, u);
      if (u >= 1) this.wind = null;
      return;
    }
    // The beat went by without him.
    if (w && done[beats.indexOf(w.beat)]) w = this.wind = null;
    if (this.newest) return;
    let k = this.i;
    while (k < beats.length && (done[k] || beats[k].kind === 'tick' || beats[k].kind === 'tail')) k++;
    const b = beats[k];
    if (!b || b.hers) return;
    const blow = HIS[b.blow];
    const time = Math.min(WIND, Math.max(QUICK, b.before * 0.62));
    if (!w) {
      const open = Math.max(b.t - time, this.lastAt + 0.07);
      if (t < open || t > b.t + 0.3) return;
      const left = b.t - SWING - t;
      if (left > 0.05) {
        giant.act(blow.load, t, Math.min(0.26, left * 0.85), 0);
        // Half a step out of range, so that the blow has somewhere to go.
        const { gap } = meetingOf(false, b.blow, b.kind === 'flick' ? 'dodged' : 'blocked', b.cover);
        const d = Math.hypot(him.x - this.her.x, him.z - this.her.z) || 1;
        const h = this.lady.end;
        const to = this.keep({ x: h.x + ((him.x - this.her.x) / d) * (gap + 0.16), z: h.z + ((him.z - this.her.z) / d) * (gap + 0.16) }, false);
        giant.go(to.x, to.z, t, t + left);
        giant.free = b.t + 9;
        w = this.wind = { beat: b, stage: 'load', s0: 0, t0: t, from: -1 };
      } else w = this.wind = { beat: b, stage: 'load', s0: 0, t0: t, from: -1 };
    }
    him.heat = Math.max(him.heat, smooth(clamp01(1 - (b.t - t) / 0.4)));
    if (w.stage === 'load' && t >= b.t - SWING) {
      giant.act(blow.pose, t, 0.1);
      giant.free = b.t + 9;
      him.swing = 0;
      w.stage = 'swing';
      w.t0 = Math.min(t, b.t);
      const { gap } = meetingOf(false, b.blow, b.kind === 'flick' ? 'dodged' : 'blocked', b.cover);
      const h = this.lady.end;
      const d = Math.hypot(him.x - h.x, him.z - h.z) || 1;
      const reach = Math.min(d, gap + 0.05);
      const to = this.keep({ x: h.x + ((him.x - h.x) / d) * reach, z: h.z + ((him.z - h.z) / d) * reach }, false);
      giant.go(to.x, to.z, t, b.t + 0.02);
    }
    // Slows down in front of her: the player has until the note runs out.
    if (w.stage === 'swing') him.swing = t < b.t ? 0.55 * clamp01((t - w.t0) / Math.max(0.01, b.t - w.t0)) : 0.55 + 0.25 * smooth(clamp01((t - b.t) / 0.15));
  }

  /** Back to the guard once a blow is over, and a step apart if they ended up too close. */
  private rest(t: number) {
    if (this.over && this.ended) return;
    const beat = t / this.spb;
    for (const f of [this.lady, this.giant]) {
      if (t < f.free) continue;
      if (this.newest || (!f.hers && this.wind)) continue;
      const l = this.held;
      // Behind both arms for as long as his blows rain down.
      if (f.hers && l && l.hue === 1) {
        if (!f.is('cover')) f.act('cover', t, 0.1);
        continue;
      }
      if (f.hers || t > -1.1) f.idle(t, beat, this.spb);
      if (f.free < 0) continue;
      f.free = -5;
      if (f.hers || this.lady.sliding) continue;
      const h = this.lady.end;
      const d = Math.hypot(this.him.x - h.x, this.him.z - h.z) || 1;
      if (d < APART - 0.12) {
        const to = this.keep({ x: h.x + ((this.him.x - h.x) / d) * APART, z: h.z + ((this.him.z - h.z) / d) * APART }, false);
        f.go(to.x, to.z, t, t + 0.3);
      }
    }
  }

  /** The ribbon that is being held. */
  private get held(): LiveNote | undefined {
    return this.logic.notes.find((l) => l.state === 'active' && l.holding);
  }

  // ---------------------------------------------------------------- the end

  /** The last note is over. If he is beaten but still standing, she sees to that. */
  finish(won: boolean) {
    if (this.ended) return;
    this.over = true;
    this.endT = this.now;
    this.wind = null;
    if (!won) {
      this.ended = 'lost';
      this.clash = this.queued = this.counter = null;
      this.release = Math.min(this.release, this.now);
      this.lady.settle();
      this.giant.settle();
      this.giant.act('powerFists', this.now + 0.1, 0.3, 0.8);
      this.lady.act('slump', this.now + 0.25, 0.5);
    } else if (!this.beaten && !this.newest?.ko && !this.counter?.ko) this.launch(true, 'flyingKick', 'lands', this.now, this.now + 0.09, null, true);
  }

  /** The end of a fight she loses halfway: his last blow floors her. */
  private fail(t: number) {
    this.over = true;
    this.ended = 'down';
    this.endT = this.now = t;
  }

  private knockOut(t: number) {
    this.beaten = this.over = true;
    this.ended = 'won';
    this.endT = t;
    this.slow = 0.3;
    this.him.hurt = 1;
    this.wind = null;
    const to = this.beside(this.giant, this.lady, 1.05, 0);
    this.giant.act('flung', t, 0.12, 0.4);
    this.giant.go(to.x, to.z, t, t + 0.75);
  }

  /** Flung on his back, where he comes apart. */
  private fall(t: number, dt: number) {
    const { him, giant } = this;
    const u = clamp01((t - this.endT) / 0.7);
    ({ x: him.x, z: him.z } = giant.at(t));
    him.tilt = (Math.PI / 2) * u ** 1.3;
    him.y = 1.5 * u * (1 - u) - 0.86 * u ** 2;
    him.flash *= Math.exp(-dt * 5);
    if (u >= 1 && !giant.is('flat')) giant.act('flat', t, 0.16);
    him.heat = 0;
    him.solid = 1 - 0.9 * smooth(clamp01((t - this.endT - 1.3) / 1.4));
  }

  private finale(t: number) {
    const { ended, lady, giant, endT } = this;
    if (this.celebrated) return;
    if (ended === 'won' && t > endT + 0.75) {
      this.celebrated = true;
      lady.settle();
      lady.act('victory', t, 0.3, 1.4);
    } else if (ended === 'down' && !this.newest && t > this.lastAt) {
      this.celebrated = true;
      lady.act('down', t + 0.05, 0.38, 0.4);
      giant.act('powerFists', t + 0.35, 0.3, 0.8);
      const to = this.beside(lady, giant, 0.35, 0);
      lady.go(to.x, to.z, t, t + 0.4);
    }
  }
}
