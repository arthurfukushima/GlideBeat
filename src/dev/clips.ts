// Everything the dancer can do, as clips for the animation viewer (moves.ts). The list comes from the game's own
// tables, so a new move, blow or pose is in it without any work here.

import type { Dancer } from '../dancer/dancer.ts';
import { MOVES } from '../dancer/moves.ts';
import { POSES } from '../dancer/poses.ts';
import type { Judge } from '../game/scoring.ts';
import type { Spar } from '../stage/spar.ts';
import { Pair, PAIRS } from './pair.ts';

/** Clips always advance by this much, so a frame looks the same however it was reached. */
export const STEP = 1 / 60;
/** Beats on the clock when a clip is at 0. Every fourth bar of a groove is different, and this is far from it. */
const BEAT = 20;
/** Frames before a clip begins, in which her hair and clothes settle. */
const WARM = 30;
/** Frames shown before a move, and before a blow of the boss battle is due. */
const LEAD = 15, WINDUP = 48;

export interface Clip {
  /** `her.jab`: also what the address of the page says. */
  id: string;
  group: string;
  name: string;
  /** The other side of a move that is in the list already. */
  mirrored: boolean;
  /** Two fighters. */
  duo: boolean;
  play: Solo | { pair: string; miss: boolean };
}
interface Solo {
  stance: 'groove' | 'guard';
  /** Starts the move. `undefined` if she only grooves. */
  act?: (d: Dancer, t: number, c: Conditions) => void;
  /** Frames after the start, if the move doesn't say itself. */
  frames?: (spb: number) => number;
  beat?: number;
  energy?: number;
  walking?: number;
  facing?: number;
}
export interface Conditions { spb: number; judge: Exclude<Judge, 'miss'>; /** 0 to 3, which is Fever. */ tier: number }

/** The private parts this looks at. */
type Inside = { poseName: string; moveEnd: number };
const inside = (d: Dancer) => d as unknown as Inside;

const beats = (n: number) => (spb: number) => Math.round((n * spb) / STEP);

function solo(id: string, group: string, name: string, play: Solo, mirrored = false): Clip {
  return { id, group, name, mirrored, duo: false, play };
}

const idle: [string, string, Solo][] = [
  ['groove', 'groove', { stance: 'groove', frames: beats(8), energy: 0.3 }],
  ['flair', 'groove, every 4th bar', { stance: 'groove', frames: beats(4), energy: 0.5, beat: 28 }],
  ['guard', 'guard', { stance: 'guard', frames: beats(4) }],
  ['walk', 'guard, walking forwards', { stance: 'guard', frames: beats(4), walking: 1.2 }],
  ['back', 'guard, walking backwards', { stance: 'guard', frames: beats(4), walking: -1.2 }],
  ['run', 'guard, running away from you', { stance: 'guard', frames: beats(4), walking: 2, facing: Math.PI }],
];

const moves = Object.entries(MOVES).map(([name, move]) => {
  const fight = !!move.blow || !!move.flip, hurt = name.startsWith('hurt');
  return solo(`${fight ? 'street' : 'dance'}.${name}`, fight ? 'Street fight' : 'Dance', name, {
    stance: fight ? 'guard' : 'groove',
    act: (d, t, { spb, judge, tier }) => {
      if (name === 'stumble') d.stumble(t, spb);
      else if (hurt) d.trigger(name, { t, spb, judge: 'great', tier: 0 });
      // The longest somersault that the fight gives her.
      else d.trigger(name, { t, spb, judge, tier, hold: 4 * spb, ...(move.flip && !move.blow && { seconds: 0.5 }) });
    },
  }, /R$/.test(name) && name.slice(0, -1) + 'L' in MOVES);
});

const pairs = PAIRS.flatMap((pair): Clip[] => {
  const [who, name, against] = pair.split('.');
  const clip = (kind: string, group: string, miss = false): Clip => ({ id: [kind, name, against].filter(Boolean).join('.'), group, name: against ? `${name} from ${against}` : name, mirrored: false, duo: true, play: { pair, miss } });
  if (who === 'her') return [clip('her', 'Boss: her blows')];
  if (who === 'dodge') return [clip('dodge', 'Boss: dodges')];
  return [clip('block', 'Boss: blocks'), clip('hit', 'Boss: being hit', true)];
});

const still = Object.keys(POSES).filter((name) => !name.endsWith('~')).map((name) => solo(`pose.${name}`, 'Still poses', name, {
  stance: 'groove', act: (d, t) => d.freeze(name, t), frames: () => 60,
}, /R$/.test(name) && name.slice(0, -1) in POSES));

const all = [...idle.map(([id, name, play]) => solo(`idle.${id}`, 'Idle', name, play)), ...moves, ...pairs, ...still];
const GROUPS = ['Idle', 'Dance', 'Street fight', 'Boss: her blows', 'Boss: blocks', 'Boss: dodges', 'Boss: being hit', 'Still poses'];
export const CLIPS = GROUPS.flatMap((g) => all.filter((c) => c.group === g));

/** One pose of a clip, from a frame on. */
export interface Span { from: number; pose: string }

/** Plays one clip, frame by frame. Frame 0 is the moment of the tap, or for the boss battle the beat. */
export class Show {
  readonly clip: Clip;
  readonly first: number;
  /** Not known until a move has begun. */
  last = Infinity;
  frame = 0;
  readonly spans: Span[] = [];
  /** The frame in which a blow of the boss battle lands. */
  contact: number | null = null;
  /** The middle between the two fighters, and where she faces. */
  readonly centre = { x: 0, z: 0, yaw: 0 };
  private readonly dancer: Dancer;
  private readonly spar: Spar;
  private readonly c: Conditions;
  private pair: Pair | null = null;

  /** Plays the clip once to find out how long it is and what is in it, and goes back to its start. */
  constructor(dancer: Dancer, spar: Spar, clip: Clip, c: Conditions) {
    this.dancer = dancer;
    this.spar = spar;
    this.clip = clip;
    this.c = c;
    this.first = 'pair' in clip.play ? -WINDUP : clip.play.act ? -LEAD : 0;
    this.rewind();
    const look = () => {
      const { poseName: pose } = inside(dancer);
      if (this.spans.at(-1)?.pose !== pose) this.spans.push({ from: this.frame, pose });
    };
    for (look(); this.frame < this.last; look()) this.step();
    const contact = this.pair?.contact ?? Infinity;
    if (contact < Infinity) this.contact = Math.round((contact - 1) / STEP);
    this.rewind();
    if (!this.pair) return;
    const { her, him } = this.pair.duel;
    Object.assign(this.centre, { x: (her.x + him.x) / 2, z: (her.z + him.z) / 2, yaw: Math.atan2(him.x - her.x, him.z - her.z) });
  }

  /** What she is doing in this frame. */
  get pose() {
    return this.spans.findLast((s) => s.from <= this.frame)?.pose ?? '';
  }

  rewind() {
    const { dancer: d, spar, clip: { play }, c, first } = this;
    spar.stop();
    d.relax(-20);
    d.stance = 'pair' in play ? 'guard' : play.stance;
    d.walking = 0;
    d.faceTo('pair' in play ? 0 : play.facing ?? 0);
    // Far away and back. Hair and cloth don't follow such a jump: they start again from rest.
    d.goTo(50, 0);
    d.update(-20, 0, 10, 0);
    d.update(-10, 0, 10, 0);
    d.goTo(0, 0);
    d.update(-10, 0, 10, 0);
    if ('pair' in play) {
      this.pair = new Pair(spar, play.pair, { early: play.miss ? 0 : { perfect: 0, great: 0.08, good: 0.12 }[c.judge], miss: play.miss, spb: c.spb, tier: c.tier });
      this.frame = Math.round((this.pair.t - 1) / STEP);
      this.last = 84;
    } else {
      this.frame = first - WARM;
      d.walking = play.walking ?? 0;
      if (play.frames) this.last = play.frames(c.spb);
    }
    while (this.frame < first) this.step();
  }

  step() {
    const { dancer: d, clip: { play }, c } = this;
    this.frame++;
    if (this.pair) return this.pair.step(STEP);
    const s = play as Solo, t = (s.beat ?? BEAT) * c.spb + this.frame * STEP;
    if (this.frame === 0 && s.act) {
      s.act(d, t, c);
      // And how she gets back from it.
      if (!s.frames) this.last = Math.ceil((inside(d).moveEnd - t + 0.6) / STEP);
    }
    d.update(t, t / c.spb, STEP, s.energy ?? 0.5);
  }

  /** Goes to a frame. Back means once more from the start. */
  seek(frame: number) {
    const to = Math.max(this.first, Math.min(this.last, frame));
    if (to < this.frame) this.rewind();
    while (this.frame < to) this.step();
  }
}
