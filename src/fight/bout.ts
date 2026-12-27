// Turns a song into a fight between two: who attacks on which notes, with which move, and what the other
// one does about it. Has no graphics and no clock, so tests can go through whole songs.

import type { ChartNote } from '../charts/types.ts';
import { dodgeFor, DODGES, HERS, HIS, meetingOf, RANGE } from './exchanges.ts';
import type { Arena, Leg } from './saga.ts';
import { chance } from './strikes.ts';

/** One moment of a note on which something lands. */
export interface Beat {
  t: number;
  /** The note, and for two thumbs at once the other note. */
  note: number;
  twin: number | null;
  kind: 'tap' | 'head' | 'tick' | 'tail' | 'flick';
  /** She attacks, or he does. */
  hers: boolean;
  blow: string;
  /** Against a hail of blows she stays behind both arms. */
  cover: boolean;
  /** Metres the blow drives the other one back when all goes well. */
  push: number;
  dodge: string | null;
  /** What she answers with after a dodge, if there is time. */
  counter: string | null;
  /** Seconds since the beat before, and until the next. */
  before: number;
  after: number;
  turn: number;
  /** Fought in mid-air. */
  air: boolean;
  /** The place this blow takes both of them to. */
  leg: Arena | null;
}

/** A pause this long is a good moment to change turns. With less, only if there is no other way. */
const PAUSE = 0.34;
const BREATH = 0.2;
const LONGEST = 14;
/** Beats closer than this are one movement. */
const SAME = 0.12;
/** Seconds after a dodge that she needs for a blow of her own. */
const REPLY = 0.55;
/** Seconds between spells: she throws faster than he does. A beam needs a ribbon this long. */
const THROW = [0.17, 0.27];
const BEAM = 0.44;
/** A blow this heavy sends the other one flying, if there is time to come back from that. */
const HEAVY = 0.75;
const FLIGHT = 0.42;

interface Group { t: number; end: number; flick: boolean; notes: number[] }

/** Cost of a turn with this many notes. About four is best. */
const LENGTH = [0, 2.5, 1, 0.2, 0, 0.2, 0.6, 1.2];
const lengthCost = (n: number) => LENGTH[n] ?? 2 + (n - 7) * 1.5;
const pauseCost = (gap: number) => (gap < -1e-6 ? 1e6 : gap < BREATH ? 40 : gap < PAUSE ? 3 : -Math.min(1, (gap - PAUSE) * 2));

/** Whose turn it is at every note: true when she attacks. Never changes while a ribbon is held. */
export function planTurns(notes: readonly ChartNote[]): { hers: boolean[]; turn: number[] } {
  const groups: Group[] = [];
  notes.forEach((n, i) => {
    const last = groups[groups.length - 1];
    if (last && n.t - last.t < 1e-6) {
      last.end = Math.max(last.end, n.end);
      last.flick ||= n.type === 'flick';
      last.notes.push(i);
    } else groups.push({ t: n.t, end: n.end, flick: n.type === 'flick', notes: [i] });
  });
  const busy: number[] = [];
  groups.forEach((g, i) => busy.push(Math.max(g.end, busy[i - 1] ?? -Infinity)));
  // Cheapest way to get to the end of every note, for each side.
  const N = groups.length;
  const best = Array.from({ length: N + 1 }, () => [Infinity, Infinity]);
  const from = Array.from({ length: N + 1 }, () => [0, 0]);
  best[0] = [0, 0];
  for (let end = 1; end <= N; end++) {
    for (const side of [0, 1]) {
      let flicks = 0;
      for (let start = end - 1; start >= Math.max(0, end - LONGEST); start--) {
        if (groups[start].flick) flicks++;
        const before = start ? best[start][1 - side] + pauseCost(groups[start].t - busy[start - 1]) : 0;
        // Swipes are always about his attacks.
        const cost = before + lengthCost(end - start) + (side ? flicks * 4 : 0) + (end === N && !side ? 50 : 0);
        if (cost < best[end][side]) {
          best[end][side] = cost;
          from[end][side] = start;
        }
      }
    }
  }
  const hers: boolean[] = Array(notes.length).fill(false);
  const turn: number[] = Array(notes.length).fill(0);
  let side = best[N][1] <= best[N][0] ? 1 : 0;
  for (let end = N, k = 0; end > 0; side = 1 - side, k++) {
    const start = from[end][side];
    for (let i = start; i < end; i++) for (const n of groups[i].notes) {
      hers[n] = !!side && !groups[i].flick;
      turn[n] = k;
    }
    end = start;
  }
  const last = Math.max(0, ...turn);
  return { hers, turn: turn.map((k) => last - k) };
}

const HER_QUICK = ['jab', 'cross', 'hook', 'uppercut'];
const HER_STEADY = [...HER_QUICK, 'elbowStrike', 'knee', 'frontKick', 'roundhouse'];
const HER_BIG = ['roundhouse', 'frontKick', 'spinKick', 'risingBlow', 'sweep', 'knee'];
const HIS_QUICK = ['jab', 'cross', 'hook'];
const HIS_STEADY = [...HIS_QUICK, 'elbowStrike', 'knee'];
const HIS_BIG = ['frontKick', 'roundhouse', 'hammer', 'knee', 'hook'];
const FINISH = ['roundhouse', 'spinKick', 'risingBlow', 'frontKick'];
// With nothing under her feet she comes from all sides.
const HER_AIR = ['roundhouse', 'flyingKnee', 'flyingPunch', 'flyingKick', 'slam', 'twin'];
/** What takes them to another place: her blow, or his. */
const AWAY: Record<Arena, [string, string]> = { sky: ['risingBlow', 'uppercut'], street: ['slam', 'hammer'], void: ['twin', 'hammer'] };

const spellOf = (b: Beat) => (b.hers ? HERS : HIS)[b.blow]?.spell;

export interface BoutPlan { beats: Beat[]; hers: boolean[] }

/** `mirror` is set for left-handed players, whose arrows point the other way. `legs` says when the fight moves on. */
export function planBout(notes: readonly ChartNote[], bpm: number, mirror = false, legs: readonly Leg[] = []): BoutPlan {
  const { hers, turn } = planTurns(notes);
  const beats: Beat[] = [];
  const add = (t: number, i: number, kind: Beat['kind'], twin: number | null = null) =>
    beats.push({ t, note: i, twin, kind, hers: hers[i], blow: '', cover: false, push: 0, dodge: null, counter: null, before: 9, after: 9, turn: turn[i], air: false, leg: null });
  notes.forEach((n, i) => {
    if (i && notes[i - 1].t === n.t) return;
    const twin = notes[i + 1]?.t === n.t ? i + 1 : null;
    // Of a swipe and something else at once, the swipe says what happens.
    const swipe = twin !== null && notes[twin].type === 'flick' && n.type !== 'flick';
    const main = swipe ? notes[twin] : n;
    add(n.t, swipe ? twin : i, main.type === 'slider' ? 'head' : main.type, swipe ? i : twin);
  });
  notes.forEach((n, i) => n.type === 'slider' && add(n.end, i, 'tail'));
  // The blows in between fall on the ticks of the ribbon, unless something else happens right then.
  const taken = beats.map((b) => b.t);
  notes.forEach((n, i) => {
    if (n.type !== 'slider') return;
    for (let k = 1; n.t + (k * 30) / bpm < n.end - 0.05; k++) {
      const t = n.t + (k * 30) / bpm;
      if (taken.some((o) => Math.abs(o - t) < SAME)) continue;
      taken.push(t);
      add(t, i, 'tick');
    }
  });
  beats.sort((a, b) => a.t - b.t || a.note - b.note);
  beats.forEach((b, i) => {
    if (i) b.before = b.t - beats[i - 1].t;
    if (beats[i + 1]) b.after = beats[i + 1].t - b.t;
  });

  // Which blow takes them to the next place: the first one that is due when the music changes.
  for (const leg of legs) {
    const b = beats.find((o) => o.t > leg.t - 0.1 && o.t < leg.t + 0.85 && o.kind !== 'tick' && !o.leg);
    if (b) b.leg = leg.to;
  }
  for (const b of beats) b.air = (legs.findLast((l) => l.t < b.t - 0.05)?.to ?? 'street') !== 'street';
  const { volleys, beams } = planSpells(notes, beats);

  let gap = 1.1;
  const past: string[] = [];
  beats.forEach((b, i) => {
    const n = notes[b.note];
    const r = (salt: number) => chance(b.note * 31 + Math.round(b.t * 100), salt);
    const table = b.hers ? HERS : HIS;
    const pick = (names: readonly string[], hurry = b.before) => {
      let best = names[0];
      let low = Infinity;
      names.forEach((name, k) => {
        const { limbs } = table[name];
        const last = past[0] && table[past[0]]?.limbs[0];
        // Close enough to get there in time, not the same thing again, and one side after the other.
        const far = Math.abs(meetingOf(b.hers, name, b.hers ? 'lands' : 'blocked', b.cover).gap - gap);
        const cost = Math.max(0, far - 0.08) * (hurry < 0.3 ? 6 : 1.5) + (past[0] === name ? 3 : past.slice(1, 4).includes(name) ? 0.9 : 0)
          + (last && last.side === limbs[0].side && last.kind === limbs[0].kind ? 0.7 : 0) + r(k) * 1.1;
        if (cost < low) {
          low = cost;
          best = name;
        }
      });
      return best;
    };
    b.cover = !b.hers && (b.kind === 'tick' || b.kind === 'tail' || b.kind === 'head');
    const ends = beats[i + 1]?.turn !== b.turn;
    const next = beats[i + 1];
    const away = next && next.turn !== b.turn && (volleys.has(next.turn) || beams.has(next.note));
    if (beams.has(b.note)) b.blow = 'beam';
    else if (b.leg && b.kind !== 'flick') b.blow = AWAY[b.leg][b.hers ? 0 : 1];
    else if (b.kind === 'flick') {
      const dir = mirror ? Math.PI - n.dir! : n.dir!;
      b.dodge = dodgeFor(dir);
      const way = DODGES[b.dodge];
      b.blow = volleys.has(b.turn) || (b.before > 0.3 && r(5) < 0.6) ? way.spell : way.against[Math.floor(r(1) * way.against.length)];
      if (b.after >= REPLY) b.counter = way.counter[Math.floor(r(2) * way.counter.length)];
    } else if (volleys.has(b.turn)) {
      const lead = chance(b.note) < 0.5 ? past[0] !== 'boltLead' && past[0] !== 'orbLead' : past[0] === 'bolt' || past[0] === 'orb';
      if (b.twin !== null) b.blow = b.hers ? 'burst' : 'meteor';
      else if (b.hers) b.blow = ends && b.after > 0.4 && b.before > 0.3 ? 'burst' : lead ? 'boltLead' : 'bolt';
      else b.blow = lead ? 'orbLead' : 'orb';
    } else if (b.twin !== null) b.blow = b.hers || b.before < 0.4 || r(3) < 0.4 ? 'twin' : 'hammer';
    else if (b.hers) {
      if (b.kind === 'tick') b.blow = pick(HER_QUICK);
      else if (b.kind === 'tail') b.blow = pick(b.after > 0.35 ? FINISH : HER_STEADY, 1);
      else if (b.before < 0.26 || b.after < 0.26 || b.kind === 'head') b.blow = pick(ends && b.after > 0.35 ? ['uppercut', 'elbowStrike', 'knee', 'roundhouse'] : HER_QUICK);
      else if ((ends && b.after >= FLIGHT) || (away && b.after > 0.3)) b.blow = pick(b.air ? HER_AIR : FINISH);
      else b.blow = pick(b.after >= 0.45 && (n.accent || r(4) < 0.5) ? (b.air ? HER_AIR : HER_BIG) : HER_STEADY);
    } else if (b.kind === 'tick') b.blow = pick(HIS_QUICK);
    // She may still be up in the air from a jump, where only a fist gets to her.
    else if (beats[i - 1]?.dodge && b.before < 0.6) b.blow = pick(b.kind === 'tail' ? ['cross', 'jab'] : HIS_QUICK);
    else if (b.kind === 'tail') b.blow = pick(['cross', 'elbowStrike', 'jab']);
    else if (b.kind === 'head' || b.before < 0.34) b.blow = pick(HIS_QUICK);
    else b.blow = pick(b.before >= 0.45 && (n.accent || r(4) < 0.55) ? HIS_BIG : HIS_STEADY);
    // The dodges carry her away, and the counter brings her back.
    past.unshift(b.blow);
    past.length = Math.min(past.length, 4);
    gap = meetingOf(b.hers, b.blow, b.kind === 'flick' ? 'dodged' : b.hers ? 'lands' : 'blocked', b.cover).gap;
    b.push = answerPush(b);
    gap += b.push;
  });
  // Driven back just far enough for the next blow, whenever that is a natural distance.
  beats.forEach((b, i) => {
    const next = beats[i + 1];
    if (!next || b.kind === 'flick') return;
    const range = RANGE[b.air ? 1 : 0];
    const { power } = (b.hers ? HERS : HIS)[b.blow];
    const wild = chance(b.note, 12);
    if (spellOf(b)) {
      // The end of a beam throws the other one off their feet.
      if (b.kind === 'tail') b.push = b.hers ? 0.9 + 0.5 * wild : 0.25;
      return;
    }
    if (b.leg) {
      b.push = b.hers ? 1.1 : 0.7;
      return;
    }
    const start = meetingOf(b.hers, b.blow, b.hers ? 'lands' : 'blocked', b.cover).gap;
    if (spellOf(next)) {
      // Out of arm's reach, for the spells to come.
      b.push = Math.max(b.push, (range - start) * (b.hers || power >= HEAVY ? 1 : 0.6));
      return;
    }
    if (b.hers && power >= HEAVY && next.turn !== b.turn && b.after >= FLIGHT) {
      b.push = b.air ? 1.3 + 1.3 * wild : 0.8 + 0.6 * wild;
      return;
    }
    const here = meetingOf(b.hers, b.blow, b.hers ? 'lands' : 'blocked', b.cover).gap;
    const there = meetingOf(next.hers, next.blow, next.kind === 'flick' ? 'dodged' : next.hers ? 'lands' : 'blocked', next.cover).gap;
    b.push = Math.max(b.push * 0.7, Math.min(b.push * 1.5 + 0.06, there - here));
  });
  return { beats, hers };
}

/** The turns in which they keep their distance and throw things, and the ribbons that are beams. */
function planSpells(notes: readonly ChartNote[], beats: readonly Beat[]) {
  const beams = new Set<number>();
  notes.forEach((n, i) => {
    if (n.type !== 'slider' || n.end - n.t < BEAM) return;
    // Nothing else may happen while it lasts.
    if (notes.some((o, k) => k !== i && o.end > n.t - 0.02 && o.t < n.end + 0.02)) return;
    const b = beats.find((o) => o.note === i && o.kind === 'head');
    if (!b || (!b.hers && b.before < 0.3)) return;
    if (chance(i * 7 + 3, 21) < (n.end - n.t > 0.8 ? 0.85 : 0.55)) beams.add(i);
  });
  const turns = new Map<number, Beat[]>();
  for (const b of beats) turns.set(b.turn, [...(turns.get(b.turn) ?? []), b]);
  const volleys = new Set<number>();
  let last = -9;
  for (const [k, list] of turns) {
    const pause = THROW[list[0].hers ? 0 : 1];
    // Whatever she has to jump away from may be a spell as well.
    if (list.some((b) => (b.kind !== 'tap' && b.kind !== 'flick') || b.before < pause) || !list.some((b) => b.kind === 'tap')) continue;
    if (k - last < 2 || (list.length < 2 && list[0].before < 0.42)) continue;
    if (chance(k * 13 + Math.round(list[0].t), 22) > (list[0].air ? 0.85 : 0.6)) continue;
    volleys.add(k);
    last = k;
  }
  return { volleys, beams };
}

const answerPush = (b: Beat) => {
  if (b.kind === 'flick') return 0;
  const blow = (b.hers ? HERS : HIS)[b.blow];
  return b.hers ? blow.lands.push : blow.blocked.push;
};
