// The boss battle: two beings of great power who trade blows and spells, one for every note.
//
// Has no graphics. It says where both of them are, which pose they are in and which fist has to touch
// which part of the other; src/stage/spar.ts draws that. All times are song times, so a blow and the
// block that stops it can't drift apart.

import type { GameEvent, GameLogic, LiveNote } from '../game/logic.ts';
import { bossHp, type Judge } from '../game/scoring.ts';
import type { V3 } from '../dancer/poses.ts';
import type { BlowContext, Spot } from './brawl.ts';
import { chance } from './strikes.ts';
import { type Beat, planBout } from './bout.ts';
import { HER, HIM, type Limb, type Part, poseOf } from './contact.ts';
import { type Answer, type Blow, COVER, DODGES, type Dodge, FAR, HERS, HIS, HOVER, meetingOf, NEAR, type Outcome, RANGE, type Spell, STANCE } from './exchanges.ts';
import { type Arena, type Part as SongPart, planSaga, Voyage } from './saga.ts';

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
  /** Floating or flying: there is no ground under them. */
  air: boolean;
}

/** Something thrown, on its way from the hands of one to the body of the other. */
export interface Missile {
  id: number;
  hers: boolean;
  spell: Spell;
  blow: string;
  heavy: boolean;
  limbs: Limb[];
  parts: Part[];
  /** Metres above the floor at which a blade flies. */
  high: number;
  /** 0 to 1: how much of it has gathered in the hands. */
  charge: number;
  /** Null in the hands, then from 0 to 1 at the body, and on past it when it was dodged. */
  u: number | null;
  dodged: boolean;
}

/** A beam that joins the two of them for as long as a ribbon lasts. */
export interface Ray {
  hers: boolean;
  note: number;
  since: number;
  /** 0 to 1: how far it has come, and how strong it is. */
  reach: number;
  power: number;
  /** When it ended, or null. */
  until: number | null;
}

/** Things that happen at one moment, for the drawing. */
export type News =
  | { k: 'leg'; to: Arena; t: number }
  | { k: 'arrive'; to: Arena; t: number }
  | { k: 'dash'; hers: boolean; from: Place; to: Place; t: number }
  | { k: 'fling'; hers: boolean; metres: number; t: number }
  | { k: 'turn'; hers: boolean; spells: boolean; due: number; t: number }
  | { k: 'rise'; t: number }
  | { k: 'ko'; t: number }
  | { k: 'blast'; t: number }
  | { k: 'gone'; t: number };

export interface Place { x: number; y: number; z: number }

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
  /** Thrown rather than struck: nobody's limbs have to be led anywhere. */
  spell: Spell | null;
  missile: Missile | null;
  /** Set when it lands, until the drawing has shown it. */
  hit: Hit | null;
}
export interface Hit { kind: 'hit' | 'block' | 'hurt' | 'dodge'; power: number; blow: string; t: number; spell: Spell | null; ko: boolean }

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
  beat: Beat | null;
  missile: Missile | null;
}

interface Launch { note: number; tap: number; hers: boolean; name: string; outcome: Outcome; at: number; beat: Beat | null; ko: boolean; weak: boolean }

/** Seconds: his fist starts before the beat, his spells sooner, and it lands this long after it when nobody stops it. */
const SWING = 0.07;
const THROW = 0.2;
/** A blow this hard is a heavy one. */
const HEAVY = 0.75;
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
/** A push this long throws somebody off their feet, and a dash this long leaves something to see. */
const FLUNG = 0.85;
const FURTHEST = 2.6;
const DASH = 0.7;
/** In the air, metres above and below the middle that they stray. */
const LOFT = [-0.7, 1.15] as const;
/** When he comes out of the ground, and how long that takes. */
const ENTRANCE = [-1.95, 0.85] as const;
/** Seconds that she gathers light for before a big blow. */
const GATHER = 0.36;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const TAU = Math.PI * 2;

/** One of the two, with everything about them that takes time. */
class Fighter {
  readonly actor: Actor;
  readonly hers: boolean;
  private readonly glide = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, t0: -9, t1: -9, out: true };
  private readonly hop = { t0: -9, peak: -9, t1: -9, h: 0 };
  private readonly whirl = { t0: -9, t1: -9, turns: 0 };
  private readonly flip = { t0: -9, t1: -9, turns: 0 };
  /** When they go back to their guard. */
  free = -9;
  private bob = -1;
  private hang = 0;

  constructor(hers: boolean, x: number, z: number) {
    this.hers = hers;
    this.actor = { air: false, x, y: 0, z, yaw: 0, tilt: 0, pose: poseOf(hers ? HER : HIM, STANCE[hers ? 'hers' : 'his'][0]), acts: 0, start: -9, blend: 0.01, snap: 0, swing: null, flash: 0, heat: 0, solid: 1, hurt: 0 };
    this.stay();
  }
  private name(pose: string) {
    return poseOf(this.hers ? HER : HIM, pose, this.actor.air);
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
  go(x: number, z: number, t0: number, t1: number, out = true, y = this.glide.y1) {
    const from = this.at(t0);
    Object.assign(this.glide, { x0: this.actor.x, y0: from.y, z0: this.actor.z, x1: x, y1: y, z1: z, t0, t1: Math.max(t1, t0 + 0.02), out });
  }
  stay() {
    const { x, z } = this.actor;
    const y = this.glide.y1;
    Object.assign(this.glide, { x0: x, y0: y, z0: z, x1: x, y1: y, z1: z, t0: -9, t1: -8 });
  }
  /** Where they will be. */
  get end(): Place {
    return { x: this.glide.x1, y: this.glide.y1, z: this.glide.z1 };
  }
  /** Where they will be at a time. */
  at(t: number): Place {
    const { x0, y0, z0, x1, y1, z1, t0, t1, out } = this.glide;
    const u = clamp01((t - t0) / (t1 - t0));
    const e = out ? 1 - (1 - u) ** 2.4 : u;
    return { x: mix(x0, x1, e), y: mix(y0, y1, e), z: mix(z0, z1, e) };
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
    if (!this.actor.air) this.glide.y0 = this.glide.y1 = 0;
    this.actor.y = this.actor.tilt = 0;
    this.free = -9;
  }

  /** The guard, sinking and rising with the beat. */
  idle(t: number, beat: number, spb: number, blend = 0.22) {
    const b = Math.floor(beat);
    if (b === this.bob) return;
    const first = this.bob < 0;
    const pose = (this.actor.air ? HOVER : STANCE)[this.hers ? 'hers' : 'his'][((b % 2) + 2) % 2];
    if (!first && this.is(pose)) return;
    this.act(pose, t, first ? blend : Math.min(0.32, spb * 0.75), 0.15);
    this.bob = b;
  }

  update(t: number, dt: number, other: Actor) {
    const a = this.actor;
    const base = this.at(t);
    a.x = base.x;
    a.z = base.z;
    const { hop, whirl, flip } = this;
    // Nobody hangs quite still in the air.
    this.hang += ((a.air ? 1 : 0) - this.hang) * (1 - Math.exp(-dt * 5));
    if (t <= hop.t0 || t >= hop.t1) a.y = 0;
    else if (t < hop.peak) a.y = hop.h * (1 - (1 - (t - hop.t0) / (hop.peak - hop.t0)) ** 2);
    else a.y = hop.h * (1 - clamp01((t - hop.t1 + Math.sqrt((2 * hop.h) / GRAVITY)) / Math.sqrt((2 * hop.h) / GRAVITY)) ** 2);
    a.y += base.y + this.hang * 0.045 * Math.sin(t * 2.3 + (this.hers ? 0 : 2));
    const w = clamp01((t - whirl.t0) / (whirl.t1 - whirl.t0));
    a.yaw = Math.atan2(other.x - a.x, other.z - a.z) + (w < 1 ? smooth(w) * TAU * whirl.turns : 0);
    const f = clamp01((t - flip.t0) / (flip.t1 - flip.t0));
    if (flip.t1 > 0) a.tilt = f < 1 ? -smooth(f) * TAU * flip.turns : 0;
    a.flash *= Math.exp(-dt * 14);
  }
}

/** A missile and the way it is on: from u0 at t0 to u1 at t1. */
interface Flying extends Missile { u0: number; t0: number; u1: number; t1: number }

export class Duel {
  readonly her: Actor;
  readonly him: Actor;
  /** The blow that is landing, for the drawing. */
  grip: Grip | null = null;
  /** Spells in somebody's hands or in the air, and the beam between them. */
  missiles: Flying[] = [];
  ray: Ray | null = null;
  /** Where they are, and on their way to. */
  readonly voyage: Voyage;
  /** What has happened since the drawing last looked. */
  readonly news: News[] = [];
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
  /** The middle of the street, wherever they come down on it. */
  readonly home = { x: 0 };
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
  /** Her next big one, which she gathers light for. */
  private gathered: Beat | null = null;
  private rayWay = { u0: 0, t0: 0, u1: 1, t1: 1 };
  private turn = -1;
  private count = 0;
  private lastAt = -9;
  private release = -9;
  private readonly spb: number;
  private tier = 0;
  private counter: { at: number; name: string; ko: boolean } | null = null;
  private slow = 1;
  private ended: 'won' | 'lost' | 'down' | null = null;
  private endT = 0;
  /** How far the last scene has got. */
  private scene = 0;

  /** `parts` are those of the song, which say when the fight moves on. Without them it stays on the street. */
  constructor(logic: GameLogic, bpm: number, mirror = false, parts: readonly SongPart[] = []) {
    this.logic = logic;
    this.spb = 60 / bpm;
    this.voyage = new Voyage(planSaga(parts, 240 / bpm), this.spb);
    const { beats, hers } = planBout(logic.notes.map((l) => l.n), bpm, mirror, this.voyage.legs);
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
    this.giant.act('ascend', -9, 0.01);
    this.giant.free = -0.75;
    this.him.solid = 0;
  }

  /** The song starts partway through. */
  skipTo(t: number) {
    this.voyage.skipTo(t);
    const air = this.voyage.flying;
    this.her.air = this.him.air = air;
    if (air) this.giant.act('ascend', -9, 0.01);
    this.giant.free = t - 1.1;
    this.him.solid = 1;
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
  /** The next note that somebody has to do something about. */
  get next(): Beat | undefined {
    const { beats, done } = this;
    let k = this.i;
    while (k < beats.length && (done[k] || beats[k].kind === 'tick' || beats[k].kind === 'tail')) k++;
    return beats[k];
  }
  /** Where she and he are on their way to. */
  get ends(): [Place, Place] {
    return [this.lady.end, this.giant.end];
  }
  /** What a note throws, if anything. */
  spellOf(note: number): Spell | undefined {
    const i = this.main.get(note);
    return i === undefined ? undefined : (this.beats[i].hers ? HERS : HIS)[this.beats[i].blow].spell;
  }
  /** Seconds since he was knocked out, or null. */
  get curtain() {
    return this.ended === 'won' ? this.now - this.endT : null;
  }
  /** A ribbon during which blows rain down on somebody: whose they are, or null. */
  get flurry(): { hers: boolean } | null {
    const l = this.held;
    return l && !this.ray ? { hers: l.hue === 0 } : null;
  }
  /** A beam is on: both of them have their hands full. */
  private get locked() {
    return !!this.ray && this.ray.until === null;
  }
  private get grounded() {
    return this.voyage.arena === 'street';
  }
  private tell(n: News) {
    this.news.push(n);
    if (this.news.length > 80) this.news.shift();
  }

  // ---------------------------------------------------------------- what happens to the notes

  on(e: GameEvent, c: BlowContext) {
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
      if (b.hers) this.launch(false, this.him.x < this.home.x ? 'cross' : 'jab', 'lands', t, t + LATE + 0.05, b);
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
    if (judge === 'miss') return this.launch(false, b.hers || !this.locked ? 'jab' : 'beam', 'lands', c.t, c.t + LATE + 0.03, b);
    if (early) {
      c0.ko = ko;
      return;
    }
    this.answer(b, judge, c, ko);
  }

  /** In Fever she takes off whenever there is time to. */
  private upgrade(b: Beat, judge: Judge) {
    if (this.tier < 3 || judge === 'good' || b.twin !== null || b.leg || HERS[b.blow].spell || Math.min(b.before, b.after) < 0.3) return b.blow;
    const list = b.after > 0.5 ? ['whirlKick', 'flyingKnee', 'flyingPunch', 'flyingKick', 'spinKick'] : ['flyingKnee', 'flyingPunch', 'risingBlow'];
    return list[(b.note * 7 + b.turn) % list.length];
  }

  // ---------------------------------------------------------------- blows

  /** Sends a blow on its way, to land at `at`. Whoever is struck, blocks or dodges is there on time. */
  private launch(hers: boolean, name: string, outcome: Outcome, t: number, at: number, b: Beat | null, ko = false, weak = false) {
    if (this.queued) {
      // Three at once: the first is cut short.
      if (this.clash) this.land(Math.min(t, this.clash.at));
      this.advance(t);
    }
    if (this.clash || this.grip?.hit) {
      // Every blow is seen landing before the next one starts.
      this.queued = { note: this.noteOf, tap: this.tapAt, hers, name, outcome, at, beat: b, ko, weak };
      return;
    }
    const blow = (hers ? HERS : HIS)[name];
    const { spell } = blow;
    const cover = !hers && !spell && outcome === 'blocked' && !!b?.cover && b.kind !== 'flick';
    const answer = outcome === 'blocked' ? (cover ? COVER : blow.blocked) : blow.lands;
    const [me, you] = hers ? [this.lady, this.giant] : [this.giant, this.lady];
    if (spell) this.standOff(me, you, t, at);
    else {
      const target = outcome === 'dodged' ? you.at(t) : you.at(at);
      this.closeIn(me, target, meetingOf(hers, name, outcome, cover).gap, t, at);
    }

    const { wind } = this;
    const pulse = spell === 'beam' && this.locked && this.ray!.hers === hers;
    if (pulse) {
      if (!me.is(blow.pose)) me.act(blow.pose, t, 0.08, 0.2);
    } else if (!hers && wind?.stage === 'swing' && wind.beat === b && b.blow === name) {
      // Already swinging: the rest of the way takes until the contact. A spell has left his hands.
      if (spell) this.wind = null;
      else Object.assign(wind, { s0: this.him.swing ?? 0, t0: t, from: at });
    } else {
      me.act(blow.pose, t, at - t, hers ? 0.4 : 0.1);
      this.wind = null;
    }
    if (hers) this.gathered = null;
    if (blow.lift) me.leap(t, at, blow.lift);

    let missile: Flying | null = null;
    if (spell && spell !== 'beam') {
      missile = this.missiles.find((m) => m.hers === hers && m.blow === name && (m.u ?? 0) < 1) ?? this.hold(hers, name);
      Object.assign(missile, { parts: answer.parts, dodged: outcome === 'dodged', charge: 1, u0: missile.u ?? 0, t0: t, u1: 1, t1: at });
      missile.u ??= 0;
    }
    // Whatever else was in somebody's hands or on its way is gone.
    this.missiles = this.missiles.filter((m) => m === missile || (m.u ?? 0) >= 1);
    if (spell === 'beam') this.shine(hers, this.noteOf, t, at, 1);
    else if (this.locked) this.ray!.until = t;

    const dodge = outcome === 'dodged' && b?.dodge ? DODGES[b.dodge] : null;
    if (outcome === 'blocked' || spell === 'beam') {
      if (!pulse || !you.is(answer.pose)) you.act(answer.pose, t, Math.min(0.06, at - t), 0.3);
    } else if (dodge) {
      you.act(dodge.pose, t, at - t - 0.01, 0.1);
      const spotOf = this.beside(you, me, dodge.back, dodge.aside);
      you.go(spotOf.x, spotOf.z, t, at + 0.1);
      if (dodge.lift) you.leap(t, at + 0.02, dodge.lift, 0.06);
      if (dodge.flip) you.somersault(t, at + 0.34, dodge.flip);
    }
    me.free = you.free = at + 9;
    const usual = b && b.blow === name && (hers ? outcome === 'lands' : outcome === 'blocked') ? b.push : answer.push;
    this.clash = {
      note: this.noteOf, tap: this.tapAt, hers, name, blow, outcome, answer, since: t, at, dodge, cover, ko, beat: b, missile,
      push: Math.min(FURTHEST, usual * (weak ? 2.2 : 1)),
      counter: b?.counter ?? (ko && !hers ? 'uppercut' : null),
    };
    this.grip = { hers, limbs: blow.limbs, from: blow.from, parts: answer.parts, k: 0, dodged: outcome === 'dodged', spell: spell ?? null, missile, hit: null };
    this.release = at + 9;
    if (!hers) this.him.heat = 1;
  }

  private advance(t: number) {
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

  /** Into range for a blow, turning back a little towards the way the camera sees them best. */
  private closeIn(me: Fighter, target: Place, gap: number, t: number, at: number) {
    const from = me.actor;
    let angle = Math.atan2(-(from.z - target.z), from.x - target.x);
    const want = me.hers ? Math.PI + HEADING : HEADING;
    const off = Math.atan2(Math.sin(want - angle), Math.cos(want - angle));
    angle += Math.max(-TURN, Math.min(TURN, off));
    const spot = this.keep({ x: target.x + Math.cos(angle) * gap, z: target.z - Math.sin(angle) * gap }, me.hers);
    this.dash(me, { ...spot, y: target.y }, t, at, false);
  }

  /** Far enough away to throw something. Stays put if they are. */
  private standOff(me: Fighter, you: Fighter, t: number, at: number) {
    const o = you.end;
    const { x, z } = me.end;
    const d = Math.hypot(x - o.x, z - o.z) || 1;
    if (d > NEAR && d < FAR) return;
    const range = RANGE[this.grounded ? 0 : 1];
    const spot = this.keep({ x: o.x + ((x - o.x) / d) * range, z: o.z + ((z - o.z) / d) * range }, me.hers);
    this.dash(me, { ...spot, y: me.end.y }, t, Math.max(at, t + 0.08), true);
  }

  private dash(who: Fighter, to: Place, t: number, at: number, out: boolean) {
    const from = { x: who.actor.x, y: who.actor.y, z: who.actor.z };
    if (Math.hypot(to.x - from.x, to.z - from.z) > DASH && at - t < 0.3) this.tell({ k: 'dash', hers: who.hers, from, to, t });
    who.go(to.x, to.z, t, at, out, this.grounded ? 0 : to.y);
  }

  /** A spell that takes shape in somebody's hands. */
  private hold(hers: boolean, name: string): Flying {
    const blow = (hers ? HERS : HIS)[name];
    const m: Flying = {
      id: this.count++, hers, spell: blow.spell!, blow: name, heavy: blow.power >= HEAVY, limbs: blow.limbs, parts: blow.lands.parts,
      high: blow.high ?? 1, charge: 0, u: null, dodged: false, u0: 0, t0: 0, u1: 1, t1: 1,
    };
    this.missiles.push(m);
    return m;
  }

  /** The beam comes on, or carries on, to arrive on time. */
  private shine(hers: boolean, note: number, t: number, at: number, reach: number) {
    if (!this.ray || this.ray.hers !== hers || this.ray.until !== null) this.ray = { hers, note, since: t, reach: 0, power: 0.6, until: null };
    this.rayWay = { u0: this.ray.reach, t0: t, u1: reach, t1: Math.max(at, t + 0.01) };
  }

  /** The moment of contact. */
  private land(t: number) {
    const c = this.clash!;
    this.clash = null;
    const [me, you] = c.hers ? [this.lady, this.giant] : [this.giant, this.lady];
    const beam = c.blow.spell === 'beam';
    // The last moment of a beam is an explosion.
    const last = beam && c.beat?.kind === 'tail';
    const power = last ? 1 : c.blow.power;
    const heavy = power >= HEAVY;
    const stop = c.ko ? 0.09 : heavy ? STOP : 0.02;
    this.lastAt = t;
    this.release = t + stop;
    this.landed.push({ t, note: c.note, blow: c.name, hers: c.hers, outcome: c.outcome, tap: c.tap });
    if (this.landed.length > 2000) this.landed.shift();
    if (this.grip) {
      this.grip.k = 1;
      this.seen = 0;
      this.grip.hit = { kind: c.outcome === 'dodged' ? 'dodge' : c.outcome === 'blocked' ? 'block' : c.hers ? 'hit' : 'hurt', power, blow: c.name, t, spell: c.blow.spell ?? null, ko: c.ko };
    }
    me.free = t + stop + (heavy ? 0.22 : 0.15);
    if (last && this.ray) this.ray.until = t;
    if (c.beat?.leg && this.voyage.legs[this.voyage.next]?.to === c.beat.leg && !c.ko) this.setOff(t);
    if (c.missile) {
      if (c.outcome !== 'dodged') this.missiles = this.missiles.filter((m) => m !== c.missile);
      // Past her, and on into the night.
      else Object.assign(c.missile, { u0: 1, t0: t, u1: 3, t1: t + 0.42 });
    }
    if (c.outcome === 'dodged') {
      you.free = t + (c.dodge?.flip ? 0.34 : 0.2);
      if (c.counter) this.counter = { at: t + 0.17, name: c.counter, ko: c.ko };
      return;
    }
    const back = this.beside(you, me, c.push, 0);
    const flung = c.push >= FLUNG;
    const seconds = Math.min(0.14 + c.push * 0.4, 0.26 + c.push * 0.14);
    you.go(back.x, back.z, t + stop, t + stop + seconds, true, this.loft(c, you));
    if (c.outcome === 'lands') {
      const then = last ? ['reel', 'gutB'] : flung && !beam ? ['flung'] : c.answer.then;
      const pose = then.find((p) => !you.is(p)) ?? then[0];
      if (!beam || last || !you.is(pose)) you.act(pose, t + stop * 0.7, 0.07, 0.6);
      you.actor.flash = beam && !last ? 0.3 : 0.3 + 0.5 * power;
      you.free = t + stop + (heavy ? 0.42 : 0.28);
      if (flung) {
        if (this.grounded) you.leap(t + stop, t + stop + seconds * 0.3, 0.24);
        you.free = Math.max(you.free, t + stop + seconds * 0.9);
      }
      if (c.blow.spin && !c.ko) me.turnRound(t + stop, t + stop + 0.34, c.blow.spin);
    } else {
      you.actor.flash = Math.max(you.actor.flash, 0.35);
      you.free = t + stop + (heavy ? 0.26 : 0.18);
    }
    if (flung) this.tell({ k: 'fling', hers: you.hers, metres: c.push, t: t + stop });
    if (c.ko) this.knockOut(t + stop);
  }

  /** The height a blow sends somebody to. Never far from the middle. */
  private loft(c: Clash, you: Fighter) {
    if (this.grounded) return 0;
    const { y } = you.end;
    const dir = c.blow.from?.[1] ?? 0;
    const by = dir < -0.5 ? 0.5 + 0.4 * c.push : dir > 0.5 ? -0.5 - 0.4 * c.push : (chance(c.note, 31) - 0.5) * c.push * 0.9 - y * 0.35;
    return Math.max(LOFT[0], Math.min(LOFT[1], y + by));
  }

  /** A place further from the other one, and to the side. Nobody leaves the street. */
  private beside(who: Fighter, other: Fighter, back: number, aside: number): Spot {
    const a = who.actor, o = other.actor;
    const d = Math.hypot(a.x - o.x, a.z - o.z) || 1;
    const [ex, ez] = [(a.x - o.x) / d, (a.z - o.z) / d];
    // Never so far that the camera would lose them.
    const by = Math.min(back, Math.max(0, FAR - d));
    // Aside is towards the camera, for both.
    const s = ex > 0 ? 1 : -1;
    return this.keep({ x: a.x + ex * by - ez * aside * s, z: a.z + ez * by + ex * aside * s }, who.hers);
  }

  /** On the street. What the walls don't allow sideways goes along the street instead. In the air there are none. */
  private keep(p: Spot, hers: boolean): Spot {
    if (!this.grounded) return { x: p.x, z: p.z };
    const x = Math.max(this.home.x - ROOM, Math.min(this.home.x + ROOM, p.x));
    return { x, z: p.z + Math.abs(p.x - x) * (hers ? 1 : -1) };
  }

  // ---------------------------------------------------------------- places

  /** Off to the next place. */
  private setOff(t: number) {
    const to = this.voyage.begin(t);
    this.tell({ k: 'leg', to, t });
    if (to !== 'street') {
      this.her.air = this.him.air = true;
      return;
    }
    // The street comes up to meet them, right below where they are.
    this.home.x = (this.her.x + this.him.x) / 2;
    for (const f of [this.lady, this.giant]) {
      const spot = this.keep(f.end, f.hers);
      f.go(spot.x, spot.z, t, Math.max(t + 0.5, this.voyage.arrival), true, 0);
    }
  }

  private arrive(t: number) {
    const { arena } = this.voyage;
    this.tell({ k: 'arrive', to: arena, t });
    if (arena !== 'street') return;
    this.her.air = this.him.air = false;
    for (const f of [this.lady, this.giant]) {
      if (this.newest || this.locked || this.wind || t < f.free) continue;
      f.act('landing', t, 0.06, 0.2);
      f.free = t + 0.34;
    }
  }

  // ---------------------------------------------------------------- every frame

  update(t: number, dt: number) {
    if (this.over) {
      dt *= this.slow;
      this.now += dt;
      this.slow = Math.min(1, this.slow + dt * 1.6);
    } else {
      if (t < this.now - 0.05) this.rewind();
      this.now = t;
    }
    const { now, voyage } = this;
    if (this.grip?.hit && this.seen++ > 0) this.grip.hit = null;
    if (this.queued && !this.clash && !this.grip?.hit) this.advance(now);
    if (this.clash && now >= this.clash.at) this.land(now);
    if (this.him.solid < 1 && !this.over) {
      if (!this.him.solid && now > ENTRANCE[0]) this.tell({ k: 'rise', t: now });
      this.him.solid = clamp01((now - ENTRANCE[0]) / ENTRANCE[1]);
      this.him.heat = 1 - this.him.solid;
    }
    if (!this.over) {
      if (voyage.overdue(now)) this.setOff(now);
      this.ribbons(now);
      this.windUp(now);
      this.gather(now);
      this.follow(now);
    } else this.finale(now);
    if (voyage.update(now, dt)) this.arrive(now);
    if (this.counter && !this.newest && now >= this.counter.at) {
      const { name, ko } = this.counter;
      this.counter = null;
      const next = this.beats[this.i];
      if (ko || !next || next.t - now > 0.3) this.launch(true, name, 'lands', now, now + HERS[name].time, null, ko);
    }
    this.rest(now);
    this.fly(now, dt);
    this.lady.update(now, dt, this.him);
    this.giant.update(now, dt, this.her);
    if (this.grip) {
      const c = this.clash;
      this.grip.k = c ? smooth(clamp01((now - c.since) / (c.at - c.since))) : 1 - smooth(clamp01((now - this.release) / 0.07));
      if (!c && this.grip.k <= 0 && !this.grip.hit) this.grip = null;
    }
    this.him.heat *= this.wind ? 1 : Math.exp(-dt * 7);
  }

  /** The song jumped back a little after a pause: both of them start again from their guard. */
  private rewind() {
    this.clash = this.queued = this.grip = this.wind = this.counter = this.ray = this.gathered = null;
    this.missiles = [];
    this.release = this.lastAt = -9;
    for (const f of [this.lady, this.giant]) {
      f.settle();
      f.act((f.actor.air ? HOVER : STANCE)[f.hers ? 'hers' : 'his'][0], -9, 0.02);
    }
  }

  /** Spells on their way, and the beam. */
  private fly(t: number, dt: number) {
    for (const m of this.missiles) {
      m.charge = Math.min(1, m.charge + dt * 3.4);
      if (m.u !== null) m.u = mix(m.u0, m.u1, clamp01((t - m.t0) / Math.max(0.01, m.t1 - m.t0)));
    }
    this.missiles = this.missiles.filter((m) => (m.u ?? 0) < 2.95);
    const { ray, rayWay: w } = this;
    if (!ray) return;
    ray.reach = mix(w.u0, w.u1, clamp01((t - w.t0) / (w.t1 - w.t0)));
    const l = this.logic.notes[ray.note];
    if (l?.state === 'done' && ray.until === null && !this.newest) ray.until = t;
    const want = ray.until !== null ? 0 : !l ? 2 : l.holding || l.state !== 'active' ? 1 : 0.3;
    ray.power += (want - ray.power) * (1 - Math.exp(-dt * 16));
    if (ray.until !== null && t > ray.until + 0.3) this.ray = null;
  }

  /** Tells when it is the other one's turn. */
  private follow(t: number) {
    const b = this.next;
    if (!b || b.turn === this.turn) return;
    this.turn = b.turn;
    this.tell({ k: 'turn', hers: b.hers, spells: !!(b.hers ? HERS : HIS)[b.blow].spell, due: b.t, t });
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

  /** Light gathers in her hands before a beam, and she draws back before anything else that is big. */
  private gather(t: number) {
    const b = this.next;
    if (!b?.hers || b === this.gathered || b.before < 0.42 || t < b.t - GATHER || t > b.t || this.newest || this.locked || t < this.lady.free) return;
    const blow = HERS[b.blow];
    if (blow.load === 'guard') return;
    this.gathered = b;
    this.lady.act(blow.load, t, 0.15, 0.2);
    this.lady.free = b.t + 0.2;
    if (blow.spell) this.hold(true, b.blow);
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
    if (this.newest || this.locked) return;
    const b = this.next;
    if (!b || b.hers) return;
    const blow = HIS[b.blow];
    const { spell } = blow;
    const lead = spell && spell !== 'beam' ? THROW : SWING;
    const time = Math.min(WIND, Math.max(spell ? THROW + 0.06 : QUICK, b.before * 0.62));
    const { gap } = meetingOf(false, b.blow, b.kind === 'flick' ? 'dodged' : 'blocked', b.cover);
    if (!w) {
      const open = Math.max(b.t - time, this.lastAt + 0.07);
      if (t < open || t > b.t + 0.3) return;
      const left = b.t - lead - t;
      if (left > 0.05) {
        giant.act(blow.load, t, Math.min(0.26, left * 0.85), 0);
        giant.free = b.t + 9;
        if (spell) {
          this.standOff(giant, this.lady, t, t + left);
          this.hold(false, b.blow);
        } else {
          // Half a step out of range, so that the blow has somewhere to go. From far away he comes at the last moment.
          const h = this.lady.end;
          const d = Math.hypot(him.x - h.x, him.z - h.z) || 1;
          if (d < gap + 0.16 + DASH) {
            const to = this.keep({ x: h.x + ((him.x - h.x) / d) * (gap + 0.16), z: h.z + ((him.z - h.z) / d) * (gap + 0.16) }, false);
            giant.go(to.x, to.z, t, t + left, true, h.y);
          }
        }
      }
      w = this.wind = { beat: b, stage: 'load', s0: 0, t0: t, from: -1 };
    }
    him.heat = Math.max(him.heat, smooth(clamp01(1 - (b.t - t) / 0.4)));
    if (w.stage === 'load' && t >= b.t - lead) {
      giant.act(blow.pose, t, spell ? 0.12 : 0.1, spell ? 0.3 : 0.3);
      giant.free = b.t + 9;
      w.stage = 'swing';
      w.t0 = Math.min(t, b.t);
      if (spell === 'beam') this.shine(false, b.note, t, Math.max(b.t, t + 0.03), 0.7);
      else if (spell) {
        const m = this.missiles.find((o) => !o.hers && o.u === null) ?? this.hold(false, b.blow);
        Object.assign(m, { u: 0, u0: 0, t0: t, u1: this.near(b, 0.74, 0.64), t1: Math.max(b.t, t + 0.04) });
      } else {
        him.swing = 0;
        const h = this.lady.end;
        const d = Math.hypot(him.x - h.x, him.z - h.z) || 1;
        const reach = Math.min(d, gap + 0.05);
        const to = this.keep({ x: h.x + ((him.x - h.x) / d) * reach, z: h.z + ((him.z - h.z) / d) * reach }, false);
        this.dash(giant, { ...to, y: h.y }, t, b.t + 0.02, true);
      }
    }
    if (w.stage !== 'swing') return;
    // Slows down in front of her: the player has until the note runs out.
    if (!spell) him.swing = t < b.t ? 0.55 * clamp01((t - w.t0) / Math.max(0.01, b.t - w.t0)) : 0.55 + 0.25 * smooth(clamp01((t - b.t) / 0.15));
    else if (t >= b.t && w.s0 === 0) {
      w.s0 = 1;
      if (spell === 'beam') this.shine(false, b.note, t, b.t + 0.16, 0.84);
      else for (const m of this.missiles) if (!m.hers && m.u !== null && m.u < 1) Object.assign(m, { u0: m.u, t0: t, u1: Math.max(m.u, this.near(b, 0.87, 0.54)), t1: b.t + 0.16 });
    }
  }

  /** How far a spell of his flies while it waits for the tap. One to dodge has to stay clear of her hands, which are up. */
  private near(b: Beat, most: number, metres: number) {
    if (!b.dodge) return most;
    const h = this.lady.end;
    const way = Math.max(0.9, Math.hypot(this.him.x - h.x, this.him.z - h.z) - 0.65);
    return Math.max(0.3, Math.min(most, 1 - metres / way));
  }

  /** Back to the guard once a blow is over, and a step apart if they ended up too close. */
  private rest(t: number) {
    if ((this.over && this.ended) || this.locked) return;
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
      f.idle(t, beat, this.spb);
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
      this.clear();
      this.release = Math.min(this.release, this.now);
      this.lady.settle();
      this.giant.settle();
      this.giant.act('ascend', this.now + 0.1, 0.3, 0.8);
      this.lady.act('slump', this.now + 0.25, 0.5);
    } else if (!this.beaten && !this.newest?.ko && !this.counter?.ko) this.launch(true, 'flyingKick', 'lands', this.now, this.now + 0.09, null, true);
  }

  /** Nothing in the air any more. */
  private clear() {
    this.missiles = [];
    if (this.locked) this.ray!.until = this.now;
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
    this.clear();
    this.tell({ k: 'ko', t });
    const to = this.beside(this.giant, this.lady, this.grounded ? 1.7 : 2.4, 0);
    this.giant.act('flung', t, 0.12, 0.4);
    this.giant.go(to.x, to.z, t, t + 0.95, true, this.grounded ? 0 : this.giant.end.y + 0.3);
    if (this.grounded) this.giant.leap(t, t + 0.3, 0.4, 0.2);
  }

  private finale(t: number) {
    const { ended, lady, giant, him } = this;
    const u = t - this.endT;
    if (ended === 'down') {
      if (this.scene || this.newest || t <= this.lastAt) return;
      this.scene = 1;
      this.clear();
      const to = this.beside(lady, giant, this.her.air ? 1.1 : 0.35, 0);
      lady.act(this.her.air ? 'flung' : 'down', t + 0.05, 0.38, 0.4);
      lady.go(to.x, to.z, t, t + (this.her.air ? 1.6 : 0.4), true, this.her.air ? this.lady.end.y - 1.5 : 0);
      giant.act('ascend', t + 0.35, 0.3, 0.8);
      return;
    }
    if (ended !== 'won') return;
    // Everything she has left, in one beam that nothing survives.
    if (this.scene === 0 && u > 0.32) {
      this.scene = 1;
      lady.settle();
      lady.act('beamLoad', t, 0.2, 0.3);
      this.hold(true, 'beam');
    } else if (this.scene === 1 && u > 0.95) {
      this.scene = 2;
      this.missiles = [];
      lady.act('beamFire', t, 0.07, 0.5);
      this.shine(true, -1, t, t + 0.1, 1);
      this.tell({ k: 'blast', t });
      const [a, o] = [him, this.her];
      const d = Math.hypot(a.x - o.x, a.z - o.z) || 1;
      const to = this.keep({ x: a.x + ((a.x - o.x) / d) * 5, z: a.z + ((a.z - o.z) / d) * 5 }, false);
      giant.go(to.x, to.z, t + 0.1, t + 0.95, false, this.grounded ? 0 : giant.end.y);
      giant.leap(t + 0.1, t + 0.5, 0.35, 0.5);
    } else if (this.scene === 2 && u > 1.8) {
      this.scene = 3;
      if (this.ray) this.ray.until = t;
      this.tell({ k: 'gone', t });
    } else if (this.scene === 3 && u > 2.15) {
      this.scene = 4;
      lady.act('victory', t, 0.3, 1.4);
    }
    him.heat = 0;
    if (this.scene === 2) {
      him.flash = Math.max(him.flash, 0.75);
      him.solid = 1 - 0.55 * smooth(clamp01((u - 1.05) / 0.75));
    } else if (this.scene > 2) him.solid = Math.max(0, him.solid - 0.12);
  }
}
