// Turns a song into a fight between two: who attacks on which notes, with which move, and what the other
// one does about it. Has no graphics and no clock, so tests can go through whole songs.

import type { ChartNote } from '../charts/types.ts';
import { dodgeFor, DODGES, HERS, HIS, meetingOf } from './exchanges.ts';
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
}

/** A pause this long is a good moment to change turns. With less, only if there is no other way. */
const PAUSE = 0.34;
const BREATH = 0.2;
const LONGEST = 14;
/** Beats closer than this are one movement. */
const SAME = 0.12;
/** Seconds after a dodge that she needs for a blow of her own. */
const REPLY = 0.55;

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

export interface BoutPlan { beats: Beat[]; hers: boolean[] }

/** `mirror` is set for left-handed players, whose arrows point the other way. */
export function planBout(notes: readonly ChartNote[], bpm: number, mirror = false): BoutPlan {
  const { hers, turn } = planTurns(notes);
  const beats: Beat[] = [];
  const add = (t: number, i: number, kind: Beat['kind'], twin: number | null = null) =>
    beats.push({ t, note: i, twin, kind, hers: hers[i], blow: '', cover: false, push: 0, dodge: null, counter: null, before: 9, after: 9, turn: turn[i] });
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
    if (b.kind === 'flick') {
      const dir = mirror ? Math.PI - n.dir! : n.dir!;
      b.dodge = dodgeFor(dir);
      const way = DODGES[b.dodge];
      b.blow = way.against[Math.floor(r(1) * way.against.length)];
      if (b.after >= REPLY) b.counter = way.counter[Math.floor(r(2) * way.counter.length)];
    } else if (b.twin !== null) b.blow = b.hers || b.before < 0.4 || r(3) < 0.4 ? 'twin' : 'hammer';
    else if (b.hers) {
      if (b.kind === 'tick') b.blow = pick(HER_QUICK);
      else if (b.kind === 'tail') b.blow = pick(b.after > 0.35 ? FINISH : HER_STEADY, 1);
      else if (b.before < 0.26 || b.after < 0.26 || b.kind === 'head') b.blow = pick(ends && b.after > 0.35 ? ['uppercut', 'elbowStrike', 'knee', 'roundhouse'] : HER_QUICK);
      else if (ends && b.after >= 0.45) b.blow = pick(FINISH);
      else b.blow = pick(b.after >= 0.45 && (n.accent || r(4) < 0.5) ? HER_BIG : HER_STEADY);
    } else if (b.kind === 'tick') b.blow = pick(HIS_QUICK);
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
    const here = meetingOf(b.hers, b.blow, b.hers ? 'lands' : 'blocked', b.cover).gap;
    const there = meetingOf(next.hers, next.blow, next.kind === 'flick' ? 'dodged' : next.hers ? 'lands' : 'blocked', next.cover).gap;
    b.push = Math.max(b.push * 0.7, Math.min(b.push * 1.5 + 0.06, there - here));
  });
  return { beats, hers };
}

const answerPush = (b: Beat) => {
  if (b.kind === 'flick') return 0;
  const blow = (b.hers ? HERS : HIS)[b.blow];
  return b.hers ? blow.lands.push : blow.blocked.push;
};
