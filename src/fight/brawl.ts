// The fight: which enemy belongs to which note, where it stands and what it does.
//
// Has no graphics: src/fight/shadows.ts draws the enemies, and tests can play whole maps without a
// browser. Enemies on their way in are placed by song time, so pausing and rewinding just work.

import type { TriggerOptions } from '../dancer/dancer.ts';
import { blowLasts } from '../dancer/moves.ts';
import type { GameEvent, GameLogic, LiveNote } from '../game/logic.ts';
import { type Judge, milestone } from '../game/scoring.ts';
import { blowOf, chance, FINALES, FINISHERS, FLURRIES, planStrikes, strikeFor, type Style } from './strikes.ts';

/** Most enemies that can be on stage at once. */
export const BODIES = 18;
/** Seconds before its beat that an enemy appears. */
const LEAD = 1.5;
/** Seconds a beaten enemy flies, and one that got through takes to slip away. */
const FLIGHT = 0.72;
const ESCAPE = 0.6;
const GRAVITY = 9.5;
/** A blow at arm's length needs this long to connect. From further away it lands when she arrives. */
const CONTACT = 0.05;
/** Seconds an enemy that was missed takes to reach her. */
const DASH = 0.1;
/** Seconds without a note that a somersault needs, and how long she stays in a blow before the next thing. */
const STUNT = 0.5;
/** Seconds before its beat that she minds an enemy, and the metres she keeps from one that isn't due yet. */
const SOON = 0.9;
const CLEAR = 0.72;
/** Metres per second at which she can sidestep, and the furthest the camera strays from the middle of the street. */
const SIDESTEP = 2.2;
const ASIDE = 0.8;
const POSED = 0.07;

/** Seconds an enemy stays where it was struck before it flies, and seconds without a note that a special blow needs. */
const HOLD = 0.04;
const SPECIAL = 0.36;
/** Seconds after a milestone in the combo that it can still get its special blow. */
const OWED = 1.2;

/** Poses of an enemy in the moment it is struck, one for each side. */
const STRUCK: Record<Style, [string, string]> = {
  punch: ['headSnap', 'headSnapB'], thrust: ['gut', 'gutB'], slash: ['reel', 'headSnapB'], launch: ['headSnap', 'reel'], slam: ['buckle', 'gut'], sweep: ['buckle', 'buckleR'],
};
/** How it flies then: its pose, how much it tumbles over backwards, how fast it rolls sideways and spins upright (radians per second),
 *  and what becomes of its speed along the street and upwards. */
const FLOWN: Record<Style, { pose: string; tilt: number; roll: number; whirl: number; far: number; up: number }> = {
  punch: { pose: 'flung', tilt: 1, roll: 0, whirl: 0, far: 1, up: 1 },
  thrust: { pose: 'flung', tilt: 0.3, roll: 0, whirl: 0, far: 1.3, up: 0.8 },
  slash: { pose: 'flungSpin', tilt: 0.25, roll: 2.5, whirl: 15, far: 1.1, up: 1 },
  launch: { pose: 'flungArch', tilt: 0.75, roll: 0, whirl: 0, far: 0.6, up: 1.35 },
  slam: { pose: 'flungFlat', tilt: 0.12, roll: 0, whirl: 3, far: 0.6, up: -1 },
  sweep: { pose: 'flungFlat', tilt: 0, roll: 9, whirl: 0, far: 0.8, up: 0.85 },
};
/** What an enemy does to her when its note is missed: how it winds up, and the blow. The last one is for gold ones. */
const ATTACKS = [{ wind: 'windup', hit: 'cross' }, { wind: 'loadHook', hit: 'hook' }, { wind: 'loadKick', hit: 'frontKick' }, { wind: 'hammerUp', hit: 'hammer' }];
/** How an enemy gets to the street: on foot, from above, head over heels along the ground, or in a leap over something. */
export type Entrance = 'run' | 'drop' | 'roll' | 'vault';
/** Every pose of an enemy, to have them ready. All of them also exist mirrored. */
export const FOE_POSES = [...new Set(['guard', 'march', 'runA', 'tuck', 'landing', 'hurt', 'powerFists', ...ATTACKS.flatMap((a) => [a.wind, a.hit]), ...Object.values(STRUCK).flat().map((p) => p.replace(/R$/, '')), ...Object.values(FLOWN).map((f) => f.pose)])];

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
  /** How far it has rolled over sideways, how fast it does, and how fast it spins upright. Radians. */
  roll: number;
  rolling: number;
  whirl: number;
  impact: { height: number; power: number; blow: Omit<Blow, 'room'> } | null;
  entrance: Entrance;
  /** Where it started its dash at the hero, after its note was missed. */
  dash: Spot | null;
  /** Song time when the first blow at the enemy of a ribbon, or at a gold one, lands. 0 once it has. */
  due: number;
}

/** The part of the player's character that the fight controls. */
export interface Hero {
  readonly position: Spot;
  trigger(move: string, o: TriggerOptions): void;
  faceTo(yaw: number): void;
  goTo(x: number, z: number): void;
  /** Crosses to a place, from song time `t`, in a number of seconds. */
  leap(x: number, z: number, t: number, seconds: number): void;
  pulse(v: number): void;
}

/** How a blow lands. */
export interface Blow {
  style: Style;
  /** The way it goes, one metre long, and the side of her body that leads: -1 for the left. */
  way: Spot;
  side: -1 | 1;
  /** A special one. */
  finale: boolean;
  /** How much space there is around it on the screen: 1 = plenty, less next to targets that are still to come. */
  room: number;
}
/** What else happens in the fight that can be seen. */
export type Happening =
  | { k: 'enter'; at: Spot; tint: 0 | 1 | 2; how: Entrance; room: number }
  /** She leaves for somewhere else, and gets there in so many seconds. */
  | { k: 'leap'; from: Spot; to: Spot; seconds: number; room: number }
  /** An enemy comes down on the street. */
  | { k: 'slam'; at: Spot; power: number; tint: 0 | 1 | 2; room: number }
  /** A beaten enemy falls apart. */
  | { k: 'gone'; foe: Foe; room: number };

/** What the stage shows when a blow lands. */
export interface Effects {
  impact(x: number, y: number, z: number, power: number, tint: 0 | 1 | 2, blow: Blow): void;
  tell(what: Happening): void;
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
  /** Where the hero lands to strike an enemy from `gap` metres away, with the ones that come `next` in mind. */
  post(l: LiveNote, spot: Spot, gap: number, hero: Spot, next: readonly LiveNote[], t: number): Spot;

  /** Where she looks when nobody is near, and how fast the ground slides by, in metres per second. */
  readonly rest: number;
  speed(t: number): number;
  /** Where she waits at the camera's side: clear of the enemies that come next. */
  home(next: readonly LiveNote[], t: number, from: Spot): Spot;
  /** How much of her way back to that place the camera takes sideways, from 0 to 1. */
  readonly follow: number;
  /** The closest place that is on screen. */
  inside(spot: Spot): Spot;
  /** Fades from 1 to 0 for whoever would block the camera. */
  clear(spot: Spot): number;
  /** How much of the hero is behind the targets that come next, from 0 to 1. */
  behind(next: readonly LiveNote[], t: number, hero: Spot): number;
  /** How much space there is around a place on the screen, from 1 down to a third next to targets that are still to come. */
  room(x: number, y: number, z: number, t: number): number;
  /** Speed of a beaten enemy, in metres per second. */
  fling(l: LiveNote, foe: Spot, hero: Spot): { x: number; y: number; z: number };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const angle = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, to.z - from.z);
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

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
  /** Song time of the hero's last order, of the last pair, and when the blow at that pair lands. */
  private busyAt = -99;
  private splitAt = -99;
  private splitLands = -99;
  /** Seconds per beat. */
  private spb = 0.5;
  /** Her last blow, and the way she faces. */
  private last = '';
  private facing = 0;
  private side: -1 | 1 = 1;
  /** Song time of a milestone in the combo that still has to get its special blow. */
  private owed = -99;
  /** Song time now. */
  private t = 0;
  private stunt: { at: number; move: string; to: Spot; seconds: number; c: BlowContext } | null = null;
  /** The enemy of a ribbon that gets a flurry, once the leap at it is over. */
  private combo: { at: number; foe: Foe; c: BlowContext } | null = null;
  /** The enemy she is working on, and the distance her blows need. */
  private target: Foe | null = null;
  private gap = 0.6;
  private landing: Spot = { x: 0, z: 0 };
  /** Where she was last told to be. */
  private readonly stand: Spot;
  /** Metres per second at which she gets closer to the camera again after a blow. */
  falling = 0;
  /** Metres the street has moved to the right of the screen, because the camera moved left. And in the last frame. */
  aside = 0;
  private slid = 0;
  /** How much of her is behind targets, from 0 to 1. */
  shaded = 0;
  /** The song is over, won or lost: she no longer follows the fight. */
  over = false;

  constructor(logic: GameLogic, hero: Hero, fx: Effects, ground: Ground) {
    this.logic = logic;
    this.hero = hero;
    this.fx = fx;
    this.ground = ground;
    this.stand = { ...hero.position };
    this.strikes = planStrikes(logic.notes.map((l) => l.n));
  }

  // ---------------------------------------------------------------- what happens to the notes

  on(e: GameEvent, c: BlowContext) {
    this.spb = c.spb;
    this.t = c.t;
    if (e.k === 'failed') {
      for (const f of this.foes) if (f?.state === 'coming' || f?.state === 'held') this.watch(f);
      return;
    }
    if (e.k !== 'hit' && e.k !== 'tick' && e.k !== 'arm') return;
    if (e.k === 'hit') this.owed = e.judge === 'miss' ? -99 : milestone(this.logic.board.combo) ? c.t : this.owed;
    const foe = this.foes.find((f) => f?.note === e.note) ?? this.enter(e.note, c.t);
    // A gold enemy is touched first and swiped after: she is on her way from the touch.
    if (e.k === 'arm') foe.due = c.t + this.strike(foe, this.strikes[e.note.index], undefined, c, !!e.note.n.accent);
    else if (e.k === 'tick') this.tick(foe, e.ok, c);
    else if (e.judge === 'miss') this.missed(foe, e.part, c);
    else if (e.part === 'head') this.grab(foe, e.judge, c);
    else this.beat(foe, e.judge, e.part, c);
  }

  private beat(foe: Foe, judge: Judge, part: string, c: BlowContext) {
    const { index, n } = foe.note;
    const from = { ...this.hero.position };
    const move = part === 'tail' ? FINISHERS[Math.floor(chance(index, 5) * FINISHERS.length)] + (index % 2 ? 'R' : 'L') : this.strikes[index];
    const pair = part !== 'tail' && this.both(foe.note, judge, c);
    const finale = !pair && this.special(foe, judge, part, c);
    if (finale) this.owed = -99;
    let seconds: number;
    if (pair) seconds = Math.max(0.03, this.splitLands - c.t);
    else if (n.type === 'flick' && this.target === foe && c.t - this.busyAt < 0.2) seconds = Math.max(0.03, foe.due - c.t);
    else if (finale && n.type !== 'flick') seconds = this.strike(foe, FINALES[Math.floor(chance(index, 12) * FINALES.length)] + (index % 2 ? 'R' : 'L'), judge, c, true, 0, true);
    else seconds = this.strike(foe, move, judge, c, !!n.accent);
    const fever = c.tier >= 3;
    const power = (judge === 'perfect' ? 1 : judge === 'great' ? 0.8 : 0.55) * (n.type === 'flick' ? 1.35 : part === 'tail' ? 1.2 : 1) * (fever ? 1.3 : 1) * (finale ? 1.25 : 1);
    const v = this.ground.fling(foe.note, foe, from);
    const hard = (fever ? 1.45 : 1) * (finale ? 1.2 : 1);
    const { height, style } = blowOf(pair ? 'split' : this.last);
    const flight = FLOWN[style];
    // A swipe says itself where the enemy has to go.
    const [far, up] = n.type === 'flick' ? [1, 1] : [flight.far, flight.up];
    foe.state = 'flying';
    foe.age = -seconds;
    foe.impact = { height, power, blow: { style, way: this.wayTo(foe, pair ? from : this.landing), side: this.side, finale } };
    [foe.vx, foe.vy, foe.vz] = [v.x * hard * far, v.y * (fever ? 1.15 : 1) * up, v.z * hard * far];
    foe.spin = (5 + chance(index, 6) * 5) * hard * flight.tilt;
    foe.rolling = flight.roll * -this.side;
    foe.whirl = flight.whirl * -this.side;
    if (!pair && !finale && judge !== 'good') this.plan(foe, c, seconds);
  }

  /** Whether this blow is a special one: the last of the song, the end of a ribbon, or one for a milestone. Only with time to spare. */
  private special(foe: Foe, judge: Judge, part: string, c: BlowContext) {
    const { notes } = this.logic;
    if (judge === 'good' || foe.note.twin) return false;
    let free = Infinity;
    for (const l of notes) {
      if (l === foe.note || l.state === 'done') continue;
      if (l.state !== 'idle') return false;
      free = l.n.t - c.t;
      break;
    }
    return free > SPECIAL && (free === Infinity || part === 'tail' || c.t - this.owed < OWED);
  }

  /** The way from a place to an enemy, one metre long. */
  private wayTo(foe: Foe, from: Spot): Spot {
    const d = apart(from, foe);
    return d > 0.01 ? { x: (foe.x - from.x) / d, z: (foe.z - from.z) / d } : { x: 0, z: -1 };
  }

  /** A blow within a flurry. */
  private touch(foe: Foe, height: number, power: number) {
    const style = blowOf(this.last)?.style ?? 'punch';
    this.fx.impact(foe.x, height, foe.z, power, foe.tint, { style, way: this.wayTo(foe, this.hero.position), side: foe.poses % 2 ? 1 : -1, finale: false, room: this.ground.room(foe.x, height, foe.z, this.t) });
  }

  /** With time to spare before the next enemy, she somersaults over the beaten one, or off its chest. */
  private plan(foe: Foe, c: BlowContext, seconds: number) {
    const { notes } = this.logic;
    if (notes.some((l) => l.state === 'active' && l.holding)) return;
    const next = notes.find((l) => l.state === 'idle' && l !== foe.note);
    const at = c.t + seconds + POSED;
    const free = next ? next.n.t - c.t - seconds : 9;
    if (free < STUNT || chance(foe.note.index, 8) > (c.tier >= 3 ? 0.8 : 0.5)) return;
    const { x, z } = this.landing;
    const [dx, dz] = [foe.x - x, foe.z - z];
    const places = [{ move: 'flipOver', k: 1.9 }, { move: 'flipBack', k: -1.25 }].map(({ move, k }) => ({ move, to: this.ground.inside({ x: x + dx * k, z: z + dz * k }) }));
    if (chance(foe.note.index, 9) > 0.5) places.reverse();
    // Never down on the next enemy, nor next to it: she still has to leap at that one.
    const spot = next && this.ground.spot(next, next.n.t);
    const found = places.find((p) => apart(p.to, { x, z }) > 0.5 && (!spot || (apart(p.to, spot) > 1.15 && this.ground.behind([next], next.n.t - 0.3, p.to) < 0.3)));
    if (!found) return;
    this.stunt = { at, ...found, seconds: Math.min(0.5, free - POSED - 0.05), c };
    if (found.move === 'flipOver' && foe.note.n.type !== 'flick') {
      // It drops where it stands and she sails over it.
      foe.vx *= 0.3;
      foe.vy = 1.4;
      foe.vz *= 0.3;
    }
  }

  /** A pair is beaten with one blow to both sides. True if that blow covers this note. */
  private both(l: LiveNote, judge: Judge, c: BlowContext) {
    if (!l.twin || l.twin.judge === 'miss') return false;
    if (this.splitAt !== l.n.t) {
      this.splitAt = l.n.t;
      this.busyAt = c.t;
      this.stunt = null;
      const mates = this.foes.filter((f) => f && (f.note === l || f.note === l.twin)) as Foe[];
      const mid = { x: mates.reduce((s, f) => s + f.x, 0) / mates.length, z: mates.reduce((s, f) => s + f.z, 0) / mates.length };
      this.target = null;
      this.last = 'split';
      this.turn(this.ground.rest);
      this.splitLands = c.t + this.leap({ x: mid.x, z: mid.z - 0.02 }, c.t);
      // Too far apart for her arms: the blow leaves her fists and flies the rest of the way.
      for (const f of mates) if (apart(f, mid) > 0.8) this.fx.streak(mid, f, f.tint);
      this.hero.trigger(l.n.accent || c.tier >= 2 ? 'splitKick' : 'split', { ...c, judge });
    } else this.hero.pulse(0.5);
    return true;
  }

  /** She leaves for the enemy at once, already in the blow. Returns the seconds until it lands. */
  private strike(foe: Foe, planned: string, judge: Judge | undefined, c: BlowContext, accent = false, hold = 0, exactly = false) {
    const p = this.hero.position;
    const away = apart(p, foe);
    // An enemy right after the last one, on her other side: there is no time to turn round first.
    const behind = away > 0.5 && c.t - this.busyAt < 0.4 && Math.cos(angle(p, foe) - this.facing) < -0.5;
    // Swipes already say how the enemy has to fly.
    const move = foe.note.n.type === 'flick' || exactly ? planned : strikeFor(planned, foe.note.index, this.last, { away, behind, fever: c.tier >= 3 && !hold });
    this.stunt = null;
    this.target = foe;
    this.last = move.slice(0, -1);
    this.side = move.endsWith('R') ? 1 : -1;
    this.gap = blowOf(move).reach + 0.1;
    const at = this.ground.post(foe.note, foe, this.gap, p, this.coming(c.t, foe), c.t);
    this.turn(angle(at, foe));
    const seconds = this.leap(at, c.t);
    this.hero.trigger(move, { ...c, judge, accent, hold });
    this.busyAt = c.t;
    return seconds;
  }

  /** The notes of the enemies that are about to have their turn. */
  private coming(t: number, but: Foe | null = null) {
    const list: LiveNote[] = [];
    for (const f of this.foes) if (f?.state === 'coming' && f !== but && f.note.n.t - t < SOON + 0.2) list.push(f.note);
    return list;
  }

  private turn(yaw: number) {
    this.facing = yaw;
    this.hero.faceTo(yaw);
  }

  private leap(at: Spot, t: number) {
    // With two thumbs, a tap can call her away before she gets to the last enemy: that blow flies there without her.
    for (const f of this.foes) {
      if (f?.state !== 'flying' || f.age >= 0 || apart(f, this.hero.position) < 0.9) continue;
      this.fx.streak(this.hero.position, f, f.tint);
      f.age = -0.01;
    }
    const far = apart(at, this.hero.position);
    this.landing = at;
    this.send(at, far < 0.25);
    if (far < 0.25) return CONTACT;
    const seconds = Math.min(0.14, 0.07 + 0.03 * far);
    this.depart(at, seconds);
    this.hero.leap(at.x, at.z, t, seconds);
    return seconds;
  }

  private depart(to: Spot, seconds: number) {
    const from = { ...this.hero.position };
    this.fx.tell({ k: 'leap', from, to: { ...to }, seconds, room: this.ground.room((from.x + to.x) / 2, 0.9, (from.z + to.z) / 2, this.t) });
  }

  /** `walk` is false when a leap takes her there. */
  private send({ x, z }: Spot, walk = true) {
    this.stand.x = x;
    this.stand.z = z;
    if (walk) this.hero.goTo(x, z);
  }

  private grab(foe: Foe, judge: Judge, c: BlowContext) {
    foe.state = 'held';
    foe.age = 0;
    if (this.both(foe.note, judge, c)) foe.due = this.splitLands;
    else foe.due = c.t + this.strike(foe, this.strikes[foe.note.index], judge, c, false, foe.note.n.end - c.t);
    this.combo = { at: foe.due + POSED, foe, c };
  }

  private tick(foe: Foe, ok: boolean, c: BlowContext) {
    if (foe.state !== 'held' || foe.due) return;
    if (!ok) {
      this.set(foe, 'guard', 0.12);
      return;
    }
    foe.flash = 1;
    this.set(foe, foe.pose === 'hurt' ? 'hurtR' : 'hurt', 0.07);
    this.touch(foe, 1 + chance(foe.poses, 7) * 0.4, 0.4);
    // Back to this enemy after a blow at another one, or when the ribbon was picked up late.
    const { n, index, twin } = foe.note;
    const mate = twin?.holding ? this.foes.find((f) => f?.note === twin && f.state === 'held') : null;
    if (mate && Math.hypot(mate.x - foe.x, mate.z - foe.z) > 1.4) {
      // One in each hand, out of reach of each other: she stays in the middle and strikes from afar.
      const mid = { x: (foe.x + mate.x) / 2, z: (foe.z + mate.z) / 2 };
      this.target = null;
      this.send(mid);
      this.turn(angle(mid, foe));
      this.fx.streak(mid, foe, foe.tint);
      if (c.t - this.busyAt > 0.2) this.hero.trigger(foe.poses % 2 ? 'jabR' : 'jabL', { ...c, judge: undefined });
      this.busyAt = c.t;
      return;
    }
    if (c.t - this.busyAt > 0.2 && n.end - c.t > 0.15 && !this.pounding(foe)) this.strike(foe, this.strikes[index], undefined, c, false, n.end - c.t);
  }

  /** A flurry goes on by itself until the ribbon ends, unless something called her away. */
  private pounding(foe: Foe) {
    return this.target === foe && FLURRIES.includes(this.last);
  }

  private missed(foe: Foe, part: string, c: BlowContext) {
    const late = part === 'head' && foe.note.n.end - c.t > 0.2;
    foe.state = late ? 'held' : 'leaving';
    foe.age = 0;
    this.set(foe, this.attack(foe).hit, 0.06);
    const p = this.hero.position;
    this.stunt = null;
    this.turn(angle(p, foe));
    this.hero.trigger(foe.note.index % 2 ? 'hurtR' : 'hurtL', { t: c.t, spb: c.spb, judge: 'great', tier: 0 });
    this.busyAt = c.t;
    if (!late && apart(p, foe) > 0.6) {
      foe.dash = { x: foe.x, z: foe.z };
      return;
    }
    // The enemy of a ribbon stays with it, so its blow has to fly.
    if (apart(p, foe) > 0.8) this.fx.streak(foe, p, 'hurt');
    this.wound(foe);
  }

  /** The enemy's blow lands on her. */
  private wound(foe: Foe) {
    const p = this.hero.position;
    const near = Math.min(0.3, 0.25 / (apart(p, foe) || 1));
    this.fx.hurt(mix(p.x, foe.x, near), 1.2, mix(p.z, foe.z, near) + 0.1);
  }

  // ---------------------------------------------------------------- every frame

  update(t: number, dt: number) {
    this.t = t;
    const { notes } = this.logic;
    for (; this.next < notes.length && notes[this.next].n.t - t <= LEAD; this.next++) {
      const l = notes[this.next];
      if (l.state !== 'done' && !this.foes.some((f) => f?.note === l)) this.enter(l, t);
    }
    this.falling = 0;
    this.foes.forEach((f, i) => {
      if (!f) return;
      f.flash *= Math.exp(-dt * 9);
      if (f.state === 'coming') this.approach(f, t);
      else if (f.state === 'held') this.hold(f, t, dt);
      else if (f.state === 'flying') this.fly(f, dt);
      else if (f.state === 'leaving') this.leave(f, dt);
      // The fight moves on: whoever is beaten stays behind on the street.
      if ((f.state === 'flying' && f.age > 0) || (f.state === 'leaving' && !f.dash)) {
        f.z += this.ground.speed(t) * dt * (f.y > 0.05 ? 0.6 : 1);
        f.x += this.slid;
        f.solid = Math.min(f.solid, this.ground.clear(f));
      }
      if (f.solid <= 0 && (f.state === 'flying' || f.state === 'leaving')) this.foes[i] = null;
    });
    this.slid = 0;
    this.shaded = this.ground.behind(this.coming(t), t, this.hero.position);
    if (this.over) return;
    const { stunt, combo } = this;
    if (combo && t >= combo.at) {
      const { foe, c } = combo;
      const { holding, n, index } = foe.note;
      this.combo = null;
      if (foe.state === 'held' && holding && this.target === foe && !this.pounding(foe) && n.end - t > 0.12) this.strike(foe, this.strikes[index], undefined, { ...c, t }, false, n.end - t);
    }
    if (stunt && t >= stunt.at) {
      this.stunt = null;
      this.depart(stunt.to, stunt.seconds);
      this.send(stunt.to, false);
      this.hero.leap(stunt.to.x, stunt.to.z, t, stunt.seconds);
      this.hero.trigger(stunt.move, { ...stunt.c, t, seconds: stunt.seconds });
      this.busyAt = t + stunt.seconds - 0.2;
    } else if (!stunt && t - this.busyAt > this.settle(t)) this.wait(t, dt);
  }

  /** Seconds after a blow before she minds anything else. On a street that slides by it can carry her off at once. On one that
   *  stands still she has to walk, so she finishes the blow first. */
  private settle(t: number) {
    return this.ground.speed(t) > 0.3 ? 0.18 : blowLasts(this.spb);
  }

  /** Between blows she turns to the next enemy in line, while the camera catches up. Only a tap makes her go there. */
  private wait(t: number, dt: number) {
    let next: Foe | null = null;
    for (const f of this.foes) {
      if (!f || (f.state !== 'coming' && f.state !== 'held')) continue;
      if (f.state === 'held' && f.note.holding) return;
      if (!next || f.note.n.t < next.note.n.t) next = f;
    }
    this.fallBack(t, dt);
    if (next && next.note.n.t - t < SOON) this.turn(angle(this.stand, this.ground.spot(next.note, t)));
    else if (!next || next.note.n.t - t > 1.1) this.turn(this.ground.rest);
  }

  /** Back to the camera's side, round any enemy on the way: the street carries her there, or she steps backwards. */
  private fallBack(t: number, dt: number) {
    const { ground, stand } = this;
    const coming = this.coming(t);
    const home = ground.home(coming, t, stand);
    const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    // The further ahead she is, the faster the camera follows.
    const back = Math.max(ground.speed(t) * 1.1 + 0.4, Math.min(4, (home.z - stand.z) * 2.4));
    const to = { x: stand.x + limit((home.x - stand.x) * 6, SIDESTEP) * dt, z: stand.z + limit((home.z - stand.z) * 8, back) * dt };
    const spots = coming.map((l) => ground.spot(l, t));
    for (const spot of spots) {
      const d = apart(to, spot);
      if (d >= CLEAR) continue;
      const side = Math.sign(stand.x - spot.x || home.x - spot.x || 1);
      const out = d > 0.05 ? { x: (to.x - spot.x) / d, z: (to.z - spot.z) / d } : { x: side, z: 0 };
      // Out of its way, and round it when it stands between her and the camera.
      to.x = spot.x + out.x * CLEAR + (to.z < spot.z && Math.abs(out.x) < 0.8 ? side * SIDESTEP * dt : 0);
      to.z = spot.z + out.z * CLEAR;
    }
    const far = apart(stand, to);
    const k = Math.min(1, (4.5 * dt) / (far || 1));
    let x = mix(stand.x, to.x, k);
    let z = mix(stand.z, to.z, k);
    // Between two of them there may be no way through: then she stays until one is beaten.
    const clear = (at: Spot) => Math.min(...spots.map((s) => apart(at, s)));
    if (clear({ x, z }) < Math.min(CLEAR - 0.04, clear(stand))) ({ x, z } = stand);
    if (dt > 0) this.falling = Math.max(0, (z - stand.z) / dt);
    const aside = limit(this.aside * (1 - 0.3 * dt) + (x - stand.x) * ground.follow, ASIDE);
    this.slid = aside - this.aside;
    this.aside = aside;
    this.send({ x, z });
  }

  private enter(l: LiveNote, t: number): Foe {
    const { n } = l;
    const at = this.ground.entry(l);
    const foe: Foe = {
      note: l, state: 'coming', ...at, y: 0, yaw: 0, tilt: 0,
      size: n.type === 'flick' ? 1.05 : n.type === 'slider' ? 0.96 : 0.87,
      tint: n.type === 'flick' ? 2 : n.color,
      pose: 'guard', blend: 0.01, poses: 0, solid: 0, flash: 0, heat: 0, age: 0, vx: 0, vy: 0, vz: 0, spin: 0, roll: 0, rolling: 0, whirl: 0, impact: null, dash: null, due: 0,
      entrance: this.entranceOf(l),
    };
    let i = this.foes.indexOf(null);
    if (i < 0) {
      // Every body is in use: take the one that has been beaten the longest.
      this.crowded++;
      i = this.foes.reduce((a, f, k) => (f!.age > this.foes[a]!.age ? k : a), 0);
    }
    this.foes[i] = foe;
    this.approach(foe, t);
    if (n.t - t > this.ground.ready) this.fx.tell({ k: 'enter', at: { x: foe.x, z: foe.z }, tint: foe.tint, how: foe.entrance, room: this.ground.room(foe.x, foe.y, foe.z, t) });
    return foe;
  }

  /** Gold ones drop from above. Most of the others run. */
  private entranceOf(l: LiveNote): Entrance {
    if (l.n.type === 'flick') return 'drop';
    const r = chance(l.index, 10);
    return r < 0.16 ? 'roll' : r < 0.34 ? 'vault' : 'run';
  }

  private attack(f: Foe) {
    const { index, n } = f.note;
    const a = ATTACKS[n.type === 'flick' ? 3 : Math.floor(chance(index, 11) * 3)];
    const side = index % 2 ? 'R' : '';
    return { wind: a.wind + side, hit: a.hit + side };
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
    const above = f.y;
    f.y = f.tilt = 0;
    if (left > ready + 0.06) {
      if (!this.arrive(f, run)) this.stride(f, left, 0.17);
      if (above > 0.05 && f.y <= 0) this.fx.tell({ k: 'slam', at: { x: f.x, z: f.z }, power: 0.5, tint: f.tint, room: this.ground.room(f.x, 0, f.z, t) });
    } else if (left > 0.17) {
      // Backs off in front of her while the fight moves on.
      if (this.ground.speed(t) > 0.3) this.set(f, Math.floor((left + f.note.index * 0.07) / 0.19) % 2 ? 'march' : 'marchR', 0.18);
      else this.set(f, 'guard', 0.12);
    }
    // Its own punch would land when the note runs out: that is the moment the player has to beat.
    else if (left > -0.04) this.set(f, this.attack(f).wind, 0.15);
    else this.set(f, this.attack(f).hit, 0.12);
    if (f.note.state === 'done') this.escape(f);
  }

  /** Everything but its way along the ground, `run` of which it has covered. False while it simply runs. */
  private arrive(f: Foe, run: number) {
    /** Share of a part of the way. */
    const part = (from: number, to: number) => clamp01((run - from) / (to - from));
    if (f.entrance === 'drop') {
      const fall = part(0, 0.38);
      f.y = 2.6 * (1 - fall * fall);
      if (run < 0.6) this.set(f, fall < 0.85 ? 'tuck' : 'landing', 0.09);
      return run < 0.6;
    }
    if (f.entrance === 'run') return false;
    const vault = f.entrance === 'vault';
    const [from, to] = vault ? [0.28, 0.66] : [0.3, 0.68];
    if (run < from || run >= to) return false;
    const u = part(from, to);
    f.tilt = -Math.PI * 2 * smooth(u);
    // On the ground it is curled up around its belly, so that has to come down.
    f.y = vault ? 0.95 * Math.sin(Math.PI * u) : -0.5 * Math.min(1, Math.sin(Math.PI * u) * 1.8);
    this.set(f, u < 0.86 ? 'tuck' : 'landing', 0.1);
    return true;
  }

  private stride(f: Foe, t: number, swift: number) {
    this.set(f, Math.floor((t + f.note.index * 0.07) / swift) % 2 ? 'runA' : 'runAR', swift * 0.95);
  }

  private hold(f: Foe, t: number, dt: number) {
    const spot = this.ground.spot(f.note, t);
    const k = 1 - Math.exp(-dt * 40);
    if (f.due && t >= f.due) {
      f.due = 0;
      f.flash = 1;
      this.set(f, 'hurt', 0.07);
      this.touch(f, 1.2, 0.7);
    }
    // She keeps up with an enemy that is dragged along.
    if (this.target === f && f.note.holding) {
      const at = this.ground.post(f.note, spot, this.gap, this.hero.position, this.coming(t), t);
      this.send(at);
      this.turn(angle(at, spot));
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
      f.y = f.tilt = 0;
      if (f.impact) {
        const { height, power, blow } = f.impact;
        this.set(f, STRUCK[blow.style][blow.side < 0 ? 0 : 1], 0.04);
        this.fx.impact(f.x, height, f.z, power, f.tint, { ...blow, room: this.ground.room(f.x, height, f.z, this.t) });
      }
    }
    if (f.age < HOLD) return;
    if (before < HOLD) this.set(f, f.impact ? FLOWN[f.impact.blow.style].pose + (f.impact.blow.side < 0 ? '' : 'R') : 'flung', 0.09);
    f.vy -= GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    if (f.y < 0) {
      // Slammed down: bounces once.
      f.y = 0;
      if (f.vy < -1.5) this.fx.tell({ k: 'slam', at: { x: f.x, z: f.z }, power: Math.min(1.3, -f.vy / 5), tint: f.tint, room: this.ground.room(f.x, 0, f.z, this.t) });
      f.vy = Math.abs(f.vy) * 0.62;
    }
    f.tilt += f.spin * dt;
    f.roll += f.rolling * dt;
    f.yaw += f.whirl * dt;
    const fades = FLIGHT * 0.45;
    if (before < fades && f.age >= fades) this.fx.tell({ k: 'gone', foe: f, room: this.ground.room(f.x, f.y + 0.9, f.z, this.t) });
    f.solid = 1 - clamp01((f.age - FLIGHT * 0.45) / (FLIGHT * 0.55));
  }

  private leave(f: Foe, dt: number) {
    f.age += dt;
    f.heat = 0;
    if (f.dash) {
      const p = this.hero.position;
      const u = clamp01(f.age / DASH);
      const near = Math.min(1, 0.5 / (apart(f.dash, p) || 1));
      f.x = mix(f.dash.x, mix(p.x, f.dash.x, near), u);
      f.z = mix(f.dash.z, mix(p.z, f.dash.z, near), u);
      if (u < 1) return;
      f.dash = null;
      this.wound(f);
    }
    if (f.age > 0.16 + DASH) {
      this.set(f, 'guard', 0.16);
      const p = this.hero.position;
      const d = Math.hypot(f.x - p.x, f.z - p.z) || 1;
      f.x += ((f.x - p.x) / d) * 1.7 * dt;
      f.z += ((f.z - p.z) / d) * 1.7 * dt - 0.9 * dt;
      f.y = 0.16 * Math.max(0, Math.sin(clamp01((f.age - 0.16 - DASH) / 0.3) * Math.PI));
    }
    f.solid = 1 - clamp01((f.age - 0.3) / (ESCAPE - 0.3));
  }

  /** The hero is down: whoever is left stops to gloat. */
  private watch(f: Foe) {
    f.state = 'watching';
    this.set(f, 'powerFists', 0.3);
  }
}
