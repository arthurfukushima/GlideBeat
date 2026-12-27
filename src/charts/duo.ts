// Builds beat maps for two thumbs, each keeping to its own half of the playfield.
//
// Both halves are planned in the same "thumb space": x runs from 0 at the outer edge to PAD near the
// middle. The right hand is flipped only when a note is written, so a pair is always a mirror image.

import { rng } from '../music/dsp.ts';
import type { Cue } from '../music/score.ts';
import type { SongDef } from '../songs/types.ts';
import { aimFlicks, choreograph, curve, dist, hash, hiddenCost, mergeCues, pathLength, type Pt, r3, sectionAt, selectRhythm, slideSnap, type Style } from './generate.ts';
import { type Chart, type ChartNote, type Difficulty, DUO_RULES, type DuoRules, PAD } from './types.ts';

interface DuoStyle extends Style {
  /** Chance that a strong moment is played by both hands. */
  pairs: number;
  /** Chance that a hand plays twice in a row instead of alternating. */
  repeat: number;
}

/** Tune the feel of the mode here, then run `npm run charts`. */
const STYLES: Record<Difficulty, DuoStyle> = {
  easy: { grid: 1, density: [0.7, 1.4], metric: 1, sliderRate: 0.3, flickRate: 0.08, pace: 0.6, pairs: 0.14, repeat: 0.06 },
  normal: { grid: 0.5, density: [1.4, 2.8], metric: 0.6, sliderRate: 0.24, flickRate: 0.1, pace: 0.62, pairs: 0.42, repeat: 0.14 },
  hard: { grid: 0.25, density: [2.2, 4.8], metric: 0.25, sliderRate: 0.22, flickRate: 0.11, pace: 0.66, pairs: 0.8, repeat: 0.14 },
};

type Hand = 0 | 1;
interface Thumb {
  pos: Pt;
  heading: number;
  /** When its last note ended, and the earliest time it may play again. */
  freeAt: number;
  restUntil: number;
  /** Quick gaps in a row up to its last note. */
  fast: number;
  recent: ChartNote[];
}

const flip = (h: Hand, [x, y]: Pt): Pt => [h ? 1 - x : x, y];
const inPad = ([x, y]: Pt) => x >= 0 && x <= PAD && y >= 0 && y <= 1;

/** Comfort cost for a thumb whose palm rests at the bottom outer corner: the corner and the far top are awkward. */
const reachCost = ([x, y]: Pt) => Math.max(0, 0.28 - Math.hypot(x, 1 - y)) * 4 + Math.max(0, 0.16 - y) * 3;
/** `hiddenCost` is written for a right thumb coming from the right. */
const covered = (a: Pt, b: Pt) => hiddenCost([-a[0], a[1]], [-b[0], b[1]]);

/** `songCues` are the song's playable moments; scripts/cues.ts finds them for any song. */
export function generateDuoChart(song: SongDef, songCues: Cue[], difficulty: Difficulty): Chart {
  const rules = DUO_RULES[difficulty];
  const st = STYLES[difficulty];
  const spb = 60 / song.bpm;
  const seed = song.chartSeed ?? 0;
  // The combined stream may run faster than either thumb; what neither can reach is dropped below.
  const plan = selectRhythm(song, mergeCues(songCues), st, { ...rules, minGap: rules.streamGap, burstGap: rules.minGap, burstMax: 7 }, spb);
  const notes: ChartNote[] = [];
  const thumbs = ([0, 1] as const).map((): Thumb => ({ pos: [PAD / 2, 0.5], heading: -Math.PI / 2, freeAt: -9, restUntil: -9, fast: 0, recent: [] }));
  let last: Hand = 1;
  let num = 0;
  let group = -1;
  let sinceFlick = 9;
  let sinceSlide = 9;

  const isFast = (gap: number) => gap < rules.burstGap - 0.003;
  const ready = (h: Hand, t: number) => {
    const p = thumbs[h];
    return t >= p.restUntil - 1e-6 && t - p.freeAt >= rules.minGap - 1e-6 && !(isFast(t - p.freeAt) && p.fast >= rules.burstMax);
  };

  for (let i = 0; i < plan.length; i++) {
    const c = plan[i];
    const t = c.beat * spb;
    const bar = Math.floor(c.beat / 4 + 1e-6);
    const sec = sectionAt(song.sections, bar);
    const inSec = bar - sec.bar;
    const step = Math.round((c.beat % 4) * 4);
    // Same section kind and bar-in-phrase share a seed, so choruses repeat shapes and choreography.
    const rand = rng(hash(`duo:${song.id}:${difficulty}:${sec.kind}:${inSec % 8}:${step}`) + seed);
    const startOf = (k: number) => (plan[k] ? plan[k].beat * spb : t + 4 * spb);
    const gapAfter = startOf(i + 1) - t;

    const busy = thumbs.some((p) => p.freeAt > t);
    if (rules.during === 'nothing' && thumbs.some((p) => p.recent.at(-1)?.type === 'slider' && t - p.freeAt < rules.streamGap - 1e-6)) continue;
    const free = ([0, 1] as const).filter((h) => ready(h, t));
    if (!free.length) continue;
    const other: Hand = last ? 0 : 1;
    let lead: Hand = free.includes(other) ? other : last;
    if (free.length === 2 && rand() < st.repeat) lead = last;

    // --- one hand or both
    const strength = (c.accent ? 1.5 : step === 0 ? 1.2 : step % 4 === 0 ? 0.6 : 0.12) * (0.4 + 0.7 * sec.energy);
    // Both thumbs rest briefly after a pair, so it may swallow a quick note, but not an accent.
    const swallows = gapAfter < rules.minGap - 1e-6 && (difficulty !== 'hard' || plan[i + 1]?.accent);
    let pair = free.length === 2 && !busy && !swallows && rand() < st.pairs * strength;

    // --- where
    const gapOf = (h: Hand) => Math.min(9, t - thumbs[h].freeAt);
    const place = (hands: Hand[]): Pt | null => {
      const p = thumbs[hands[0]];
      const reach = rules.maxSpeed * gapOf(hands[0]);
      const want = Math.min(0.55, Math.max(0.2, Math.min(reach * st.pace, 0.22 + 0.2 * sec.energy + rand() * 0.14)));
      const heading = p.heading + (Math.floor(inSec / 2) % 2 ? 1 : -1) * (0.75 + rand() * 0.9);
      let best: Pt | null = null;
      let bestCost = Infinity;
      for (let k = 0; k < 60; k++) {
        const ang = heading + ((k % 20) / 20) * Math.PI * 2;
        const d = Math.min(reach * 0.97, want * [1, 0.8, 1.25][Math.floor(k / 20)]);
        const q: Pt = [p.pos[0] + Math.cos(ang) * d, p.pos[1] + Math.sin(ang) * d];
        if (!inPad(q) || hands.some((h) => dist(thumbs[h].pos, q) > rules.maxSpeed * gapOf(h) * 0.98)) continue;
        const off = Math.abs(Math.atan2(Math.sin(ang - heading), Math.cos(ang - heading)));
        let cost = off * 0.25 + reachCost(q) + (k < 20 ? 0 : 0.12);
        for (const h of hands) {
          cost += covered(thumbs[h].pos, q);
          for (const n of thumbs[h].recent) {
            if (n.end < t - rules.approach) continue;
            for (const o of n.path ?? [[n.x, n.y] as Pt]) cost += Math.max(0, 0.22 - dist(q, flip(h, o))) * 9;
          }
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = q;
        }
      }
      return best;
    };
    let pos = pair ? place([lead, lead ? 0 : 1]) : null;
    pair &&= !!pos;
    pos ??= place([lead]) ?? thumbs[lead].pos;
    const hands: Hand[] = pair ? [0, 1] : [lead];

    // --- what
    const snap = slideSnap(song, difficulty) * spb;
    let slideDur = 0;
    if (rules.during === 'nothing') {
      // The ribbon covers the moments under it and ends on one of them, or before the next.
      for (let k = 1; k <= 3 && !slideDur; k++) {
        const d = startOf(i + k) - t;
        if (plan[i + k] && d >= rules.minSlide && d <= 1.8 && startOf(i + k + 1) - startOf(i + k) >= rules.streamGap) slideDur = d;
      }
    } else {
      // The other hand plays on, so a ribbon can be as long as its note, or one or two beats.
      const beats = c.dur >= 1 ? Math.min(c.dur, 4) : rand() < 0.5 ? 1 : 2;
      slideDur = Math.floor((beats * spb) / snap + 1e-3) * snap;
      while (slideDur < Math.max(rules.minSlide, 0.34)) slideDur += snap;
      while (slideDur > 2.2) slideDur -= spb;
    }
    slideDur = Math.min(slideDur, startOf(plan.length - 1) - t - snap);
    const mayFlick = !pair && sinceFlick >= 4 && i < plan.length - 1 && !(difficulty === 'easy' && sec.energy < 0.5);
    const phraseEnd = inSec % 4 === 3 && step >= 8;
    const maySlide = slideDur >= rules.minSlide - 1e-6 && sinceSlide >= 2 && (!pair || rules.during === 'anything') && (!busy || rules.during === 'anything');
    const wantFlick = mayFlick && rand() < (phraseEnd ? 0.45 : st.flickRate);
    const wantSlide = !wantFlick && maySlide && rand() < st.sliderRate + (sec.kind === 'bridge' ? 0.25 : 0) + (c.dur >= 1 ? 0.12 : 0);

    let path: Pt[] | null = null;
    if (wantSlide) {
      const shapes = slideDur > 0.9 ? ['ess', 'wave', 'arc', 'wave'] : ['arc', 'ess', 'arc', 'line'];
      const len = Math.min(0.62, Math.max(0.2, rules.maxSlide * (0.5 + 0.35 * sec.energy) * slideDur * 0.86));
      let bestCost = Infinity;
      for (let k = 0; k < 72; k++) {
        const ang = thumbs[lead].heading + (k / 24) * Math.PI * 2 + rand() * 0.2;
        const chord = len * (1 - Math.floor(k / 24) * 0.22);
        const end: Pt = [pos[0] + Math.cos(ang) * chord, pos[1] + Math.sin(ang) * chord];
        const line = curve(pos, end, shapes[Math.floor(rand() * 4)], Math.min(0.17, chord * 0.42) * (rand() < 0.5 ? 1 : -1));
        if (!line.every(inPad) || pathLength(line) / slideDur > rules.maxSlide * 0.98) continue;
        const cost = reachCost(end) + covered(pos, end) + rand() * 0.25 + Math.floor(k / 24) * 0.1;
        if (cost < bestCost) {
          bestCost = cost;
          path = line;
        }
      }
    }

    // --- write it down
    const g = Math.floor(inSec / (sec.energy > 0.6 ? 1 : 2)) + sec.bar * 100;
    if (g !== group) {
      group = g;
      num = 0;
    }
    num++;
    for (const h of hands) {
      const p = thumbs[h];
      const [x, y] = flip(h, pos);
      const note: ChartNote = { type: path ? 'slider' : wantFlick ? 'flick' : 'tap', t: r3(t), end: r3(path ? t + slideDur : t), x: r3(x), y: r3(y), num, color: h, move: '', hand: h };
      if (c.accent) note.accent = true;
      if (path) note.path = path.map((q) => flip(h, q)).map(([a, b]) => [r3(a), r3(b)]);
      const from = path ? path[path.length - 2] : p.pos;
      const to = path ? path[path.length - 1] : pos;
      if (dist(from, to) > 1e-6) p.heading = Math.atan2(to[1] - from[1], to[0] - from[0]);
      p.fast = isFast(t - p.freeAt) ? p.fast + 1 : 0;
      p.pos = to;
      p.freeAt = path ? t + slideDur : t;
      // After a swipe the thumb needs a moment to come back down.
      p.restUntil = wantFlick ? t + Math.max(0.36, rules.minGap + 0.08) : p.freeAt;
      p.recent = [...p.recent.slice(-3), note];
      notes.push(note);
    }
    last = lead;
    sinceFlick = wantFlick ? 0 : sinceFlick + 1;
    sinceSlide = path ? 0 : sinceSlide + 1;
  }

  for (const h of [0, 1]) aimFlicks(notes.filter((n) => n.hand === h));
  choreograph(song, notes);
  return { song: song.id, difficulty, bpm: song.bpm, approach: rules.approach, hands: 2, notes };
}

/** The warm-up shows everything the mode has, so it follows the Normal limits. */
export const TUTORIAL_RULES: DuoRules = DUO_RULES.normal;

/** Hand-written warm-up: each hand, both at once, ribbons, flicks, then hands doing different things. */
export function duoTutorialChart(song: SongDef): Chart {
  const spb = 60 / song.bpm;
  const notes: ChartNote[] = [];
  let num = 0;
  const add = (hands: Hand[], beat: number, at: Pt, move: string, extra: Partial<ChartNote> = {}, path?: Pt[], beats = 0) => {
    num = (num % 4) + 1;
    for (const h of hands) {
      const [x, y] = flip(h, at);
      const note: ChartNote = { type: path ? 'slider' : 'tap', t: r3(beat * spb), end: r3((beat + beats) * spb), x: r3(x), y, num, color: h, move, hand: h, ...extra };
      if (path) note.path = path.map((p) => flip(h, p)).map(([a, b]) => [r3(a), r3(b)]);
      notes.push(note);
    }
  };
  const slide = (h: Hand, beat: number, beats: number, a: Pt, b: Pt, shape: string, amp: number, move: string) => add([h], beat, a, move, {}, curve(a, b, shape, amp), beats);
  const flick = (h: Hand, beat: number, at: Pt, move: string) => add([h], beat, at, move, { type: 'flick' });
  const L = 0;
  const R = 1;
  const BOTH: Hand[] = [L, R];
  add([L], 8, [0.2, 0.5], 'pointL');
  add([R], 10, [0.2, 0.5], 'pointR');
  add([L], 12, [0.15, 0.25], 'waveL');
  add([R], 14, [0.15, 0.25], 'waveR');
  add(BOTH, 16, [0.2, 0.5], 'vHands');
  add(BOTH, 18, [0.2, 0.3], 'clapUp');
  slide(L, 22, 3, [0.1, 0.25], [0.25, 0.7], 'arc', -0.12, 'bodyWave');
  slide(R, 27, 3, [0.1, 0.25], [0.25, 0.7], 'arc', -0.12, 'armWave');
  flick(L, 33, [0.18, 0.7], 'starJump');
  flick(R, 35, [0.18, 0.7], 'tuckJump');
  flick(L, 37, [0.18, 0.25], 'dropLow');
  flick(R, 39, [0.18, 0.25], 'floorSlap');
  slide(L, 42, 4, [0.18, 0.6], [0.2, 0.2], 'ess', 0.12, 'armWave');
  add([R], 43, [0.18, 0.55], 'hipPopR');
  add([R], 45, [0.18, 0.3], 'reachR');
  slide(R, 48, 4, [0.18, 0.6], [0.2, 0.2], 'ess', 0.12, 'bodyWave');
  add([L], 49, [0.18, 0.55], 'hipPopL');
  add([L], 51, [0.18, 0.3], 'reachL');
  add(BOTH, 54, [0.2, 0.5], 'heart');
  add([L], 55, [0.1, 0.35], 'lungeL');
  add([R], 56, [0.1, 0.35], 'lungeR');
  add(BOTH, 58, [0.2, 0.65], 'squat');
  add([L], 59, [0.25, 0.4], 'elbowL');
  add([R], 60, [0.25, 0.4], 'elbowR');
  add(BOTH, 63, [0.2, 0.55], 'vHands');
  for (const h of [0, 1]) aimFlicks(notes.filter((n) => n.hand === h));
  return { song: song.id, difficulty: 'easy', bpm: song.bpm, approach: 1.6, hands: 2, notes };
}
