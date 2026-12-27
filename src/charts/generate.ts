// Builds playable one-thumb beat maps from a song's own notes.

import { rng } from '../music/dsp.ts';
import type { Cue, Section } from '../music/score.ts';
import type { SongDef } from '../songs/types.ts';
import { FLICK_DOWN, FLICK_SIDE, FLICK_UP, SLIDES, TAP_LOW, TAP_SIDE, TAP_UP } from './moveNames.ts';
import { type Chart, type ChartNote, type Difficulty, RULES, type Rules } from './types.ts';
import { validateChart } from './validate.ts';

export interface Style {
  /** Finest rhythm used, in beats. */
  grid: number;
  /** Notes per second at energy 0 and 1. */
  density: [number, number];
  /** How strongly on-beat moments are preferred. */
  metric: number;
  sliderRate: number;
  flickRate: number;
  /** Typical fraction of the speed limit used. */
  pace: number;
}

const STYLES: Record<Difficulty, Style> = {
  easy: { grid: 1, density: [0.6, 1.2], metric: 1, sliderRate: 0.34, flickRate: 0.06, pace: 0.62 },
  normal: { grid: 0.5, density: [1.1, 2.3], metric: 0.6, sliderRate: 0.32, flickRate: 0.1, pace: 0.66 },
  hard: { grid: 0.25, density: [1.7, 3.8], metric: 0.25, sliderRate: 0.28, flickRate: 0.12, pace: 0.7 },
};

export type Pt = [number, number];
interface Plan extends Cue {
  /** Quick notes skipped after this one: a slider can cover them. */
  tail: number[];
}

export const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function pathLength(path: Pt[]) {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += dist(path[i - 1], path[i]);
  return len;
}

export const sectionAt = (sections: Section[], bar: number) =>
  sections.find((s) => bar >= s.bar && bar < s.bar + s.bars) ?? sections[sections.length - 1];

/** Merge cues that share a moment, keeping the strongest and longest. */
export function mergeCues(cues: Cue[]): Cue[] {
  const by = new Map<number, Cue>();
  for (const c of cues) {
    const key = Math.round(c.beat * 4);
    const old = by.get(key);
    if (!old) by.set(key, { ...c });
    else {
      if (c.weight > old.weight) old.midi = c.midi;
      old.beat = c.weight > old.weight ? c.beat : old.beat;
      old.weight = Math.max(old.weight, c.weight) + 0.15;
      old.dur = Math.max(old.dur, c.dur);
      old.accent ||= c.accent;
    }
  }
  return [...by.values()].sort((a, b) => a.beat - b.beat);
}

/** Where a beat sits on the straight grid: in triplet songs the last third is the 8th note, the middle one a 16th. */
const straight = (song: SongDef, beat: number) => {
  if (!song.triplet) return beat;
  const third = Math.round(beat * 3);
  return Math.floor(third / 3) + (third % 3) / 4;
};

/** Slider lengths are whole multiples of this many beats. */
export const slideSnap = (song: SongDef, difficulty: Difficulty) => (song.triplet ? 1 / 3 : difficulty === 'hard' ? 0.25 : 0.5);

/** Pick which moments become notes, bar by bar, strongest first. */
export function selectRhythm(song: SongDef, cues: Cue[], st: Style, rules: Rules, spb: number): Plan[] {
  const chosen: Cue[] = [];
  const gridGap = rules.minGap;
  const fits = (c: Cue) => chosen.every((o) => Math.abs(o.beat - c.beat) * spb >= gridGap - 1e-6);
  for (let bar = 0; bar <= song.bars; bar++) {
    const sec = sectionAt(song.sections, bar);
    const cap = Math.max(1, Math.round((st.density[0] + (st.density[1] - st.density[0]) * sec.energy) * 4 * spb));
    const local = cues.filter((c) => Math.floor(c.beat / 4 + 1e-6) === bar);
    const score = (c: Cue) => {
      const p = Math.round((straight(song, c.beat) % 4) * 4);
      const m = p === 0 ? 1 : p === 8 ? 0.92 : p % 4 === 0 ? 0.85 : p % 2 === 0 ? 0.6 : 0.42;
      return c.weight * (1 - st.metric + st.metric * m) + m * 0.15;
    };
    const ranked = local.filter((c) => {
      const u = straight(song, c.beat) / st.grid;
      return Math.abs(u - Math.round(u)) < 0.13 / st.grid;
    }).sort((a, b) => score(b) - score(a));
    let n = 0;
    for (const c of ranked) {
      if (n >= cap) break;
      if (c.weight < 0.38 && n >= cap * 0.6) continue;
      if (fits(c)) {
        chosen.push(c);
        n++;
      }
    }
  }
  chosen.sort((a, b) => a.beat - b.beat);
  // One thumb tires quickly: break up long runs of very fast notes.
  for (let i = 1, run = 0; i < chosen.length; i++) {
    run = (chosen[i].beat - chosen[i - 1].beat) * spb < rules.burstGap ? run + 1 : 0;
    if (run > rules.burstMax) {
      chosen.splice(i, 1);
      i--;
      run = rules.burstMax;
    }
  }
  return chosen.map((c, i) => {
    const next = chosen[i + 1]?.beat ?? c.beat + 4;
    return { ...c, tail: cues.filter((o) => o.beat > c.beat + 0.01 && o.beat < next - 0.01 && o.weight > 0.5).map((o) => o.beat) };
  });
}

/**
 * Comfort cost of a position for a right thumb: the far top-left corner is a stretch and the
 * bottom-right corner is under the palm. (Left-handed play mirrors the whole field.)
 */
function reachCost(p: Pt) {
  const farTop = Math.max(0, 0.38 - Math.hypot(p[0], p[1]));
  const palm = Math.max(0, 0.34 - Math.hypot(1 - p[0], 1 - p[1]));
  return farTop * 3 + palm * 3;
}

/** The thumb covers what lies below and to the right of the touch point. */
export function hiddenCost(from: Pt, to: Pt) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.hypot(dx, dy);
  if (d > 0.42) return 0;
  const cos = (dx * 0.55 + dy * 0.835) / (d || 1);
  return Math.max(0, cos - 0.45) * (0.42 - d) * 5;
}

const inside = (p: Pt) => p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1;

export function curve(a: Pt, b: Pt, shape: string, amp: number): Pt[] {
  const n = 16;
  const len = dist(a, b) || 1;
  const nx = -(b[1] - a[1]) / len;
  const ny = (b[0] - a[0]) / len;
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const w = shape === 'arc' ? Math.sin(Math.PI * u) : shape === 'ess' ? Math.sin(2 * Math.PI * u) * 0.62 : shape === 'wave' ? Math.sin(4 * Math.PI * u) * 0.38 : 0;
    out.push([a[0] + (b[0] - a[0]) * u + nx * w * amp, a[1] + (b[1] - a[1]) * u + ny * w * amp]);
  }
  return out;
}

/** `songCues` are the song's playable moments; scripts/cues.ts finds them for any song. */
export function generateChart(song: SongDef, songCues: Cue[], difficulty: Difficulty, seedOffset = song.chartSeed ?? 0): Chart {
  const chart = buildChart(song, songCues, difficulty, seedOffset, false);
  // Only maps that break a rule get the cautious treatment, so that good ones never change.
  return validateChart(chart).length ? buildChart(song, songCues, difficulty, seedOffset, true) : chart;
}

/** `cautious` gives up sliders that could lead to too many quick notes in a row. */
function buildChart(song: SongDef, songCues: Cue[], difficulty: Difficulty, seedOffset: number, cautious: boolean): Chart {
  const rules = RULES[difficulty];
  const st = STYLES[difficulty];
  const spb = 60 / song.bpm;
  const cues = mergeCues(songCues);
  const plan = selectRhythm(song, cues, st, rules, spb);
  const notes: ChartNote[] = [];

  let pos: Pt = [0.5, 0.5];
  let heading = -Math.PI / 2;
  let freeAt = 0; // time the previous note ends
  let num = 0;
  let color: 0 | 1 = 1;
  let group = -1;
  let sliderRun = 0;
  let sinceFlick = 9;
  let fastRun = 0; // quick gaps in a row up to the current note

  for (let i = 0; i < plan.length; i++) {
    const c = plan[i];
    const bar = Math.floor(c.beat / 4 + 1e-6);
    const sec = sectionAt(song.sections, bar);
    const inSec = bar - sec.bar;
    // Same section kind and bar-in-phrase share a seed, so choruses repeat shapes and choreography.
    const rand = rng(hash(`${song.id}:${difficulty}:${sec.kind}:${inSec % 8}:${Math.round((c.beat % 4) * 4)}`) + seedOffset);
    const t = c.beat * spb;
    const startOf = (k: number) => (plan[k] ? plan[k].beat * spb : t + 4 * spb);
    const gapAfter = startOf(i + 1) - t;

    // New number group and colour every two bars (one on Easy and slow parts).
    const g = Math.floor(inSec / (sec.energy > 0.6 ? 1 : 2)) + sec.bar * 100;
    if (g !== group) {
      group = g;
      num = 0;
      color = color ? 0 : 1;
    }
    num++;

    const isFast = (gap: number) => gap < rules.burstGap - 0.003;
    fastRun = notes.length && isFast(t - freeAt) ? fastRun + 1 : 0;

    // --- head position
    if (notes.length) {
      const gap = Math.max(rules.minGap, t - freeAt);
      const reach = rules.maxSpeed * gap;
      const want = Math.min(0.72, Math.max(0.27, Math.min(reach * st.pace, 0.3 + 0.34 * sec.energy + rand() * 0.14)));
      const turnDir = Math.floor(inSec / 2) % 2 ? 1 : -1;
      const turn = turnDir * (0.75 + rand() * 0.9);
      heading += turn;
      let best: Pt = pos;
      let bestCost = Infinity;
      const recent = notes.slice(-4).filter((n) => n.end > t - rules.approach);
      for (let k = 0; k < 40; k++) {
        const ang = heading + ((k % 20) / 20) * Math.PI * 2;
        const d = Math.min(reach * 0.97, want * (k < 20 ? 1 : 0.8));
        const p: Pt = [pos[0] + Math.cos(ang) * d, pos[1] + Math.sin(ang) * d];
        if (!inside(p)) continue;
        const off = Math.abs(Math.atan2(Math.sin(ang - heading), Math.cos(ang - heading)));
        let cost = off * 0.35 + reachCost(p) + hiddenCost(pos, p) + (k < 20 ? 0 : 0.15);
        for (const n of recent) {
          for (const q of n.path ?? [[n.x, n.y] as Pt]) {
            const dd = dist(p, q);
            if (dd < 0.25) cost += (0.25 - dd) * 9;
          }
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = p;
        }
      }
      heading = Math.atan2(best[1] - pos[1], best[0] - pos[0]);
      pos = best;
    }

    const note: ChartNote = { type: 'tap', t: r3(t), end: r3(t), x: r3(pos[0]), y: r3(pos[1]), num, color, move: '' };
    if (c.accent) note.accent = true;

    // --- type
    // A slider either holds a long note, or glides through the next few notes and ends on one of them.
    const calm = sec.kind === 'bridge';
    const lastCue = c.tail.length ? c.tail[c.tail.length - 1] : c.beat + c.dur;
    const snap = slideSnap(song, difficulty) * spb;
    const holdEnd = Math.min(Math.max(lastCue, c.beat + Math.min(c.dur, 4)) * spb, startOf(i + 1) - rules.minGap);
    let slideDur = Math.floor((holdEnd - t) / snap + 1e-3) * snap;
    let absorb = 0;
    const comfy = Math.max(rules.minSlide, 0.34);
    if (slideDur < comfy) {
      for (let k = 1; k <= 3 && plan[i + k + 1]; k++) {
        const d = startOf(i + k) - t;
        if (d >= comfy && d <= 1.3 && startOf(i + k + 1) - startOf(i + k) >= rules.minGap - 1e-6) {
          slideDur = d;
          absorb = k;
          break;
        }
      }
    }
    const phraseEnd = gapAfter > spb * 1.9 || (inSec % 4 === 3 && Math.round((c.beat % 4) * 4) >= 8);
    const wantFlick = sinceFlick >= 4 && gapAfter >= Math.max(0.42, rules.minGap + 0.1) && (phraseEnd ? rand() < 0.5 : rand() < st.flickRate) && !(difficulty === 'easy' && sec.energy < 0.5);
    let wantSlide = slideDur >= rules.minSlide - 1e-6 && sliderRun < (calm ? 4 : 2) && rand() < st.sliderRate + (calm ? 0.3 : 0) + (absorb ? 0 : 0.15);
    // A slider ends closer to the next note than a tap would, which can lengthen a run of quick notes.
    const after = i + absorb + 1;
    if (cautious && wantSlide && plan[after] && isFast(startOf(after) - t - slideDur)) {
      let run = fastRun + 1;
      for (let k = after; plan[k + 1] && isFast(startOf(k + 1) - startOf(k)); k++) run++;
      if (run > rules.burstMax) wantSlide = false;
    }

    if (wantFlick && i < plan.length - 1) {
      note.type = 'flick';
      sinceFlick = 0;
      sliderRun = 0;
    } else if (wantSlide) {
      const shapes = slideDur > 0.9 ? ['ess', 'wave', 'arc', 'wave'] : ['arc', 'ess', 'arc', 'line'];
      const speed = rules.maxSlide * (0.5 + 0.35 * sec.energy);
      const len = Math.min(0.85, Math.max(0.22, speed * slideDur * 0.86));
      let best: Pt[] | null = null;
      let bestCost = Infinity;
      for (let k = 0; k < 48; k++) {
        const shape = shapes[(k + Math.floor(rand() * 4)) % 4];
        const ang = heading + (k / 16) * Math.PI * 2 + rand() * 0.2;
        const chord = len * (1 - Math.floor(k / 16) * 0.22);
        const b: Pt = [pos[0] + Math.cos(ang) * chord, pos[1] + Math.sin(ang) * chord];
        const amp = Math.min(0.24, chord * 0.42) * (rand() < 0.5 ? 1 : -1);
        const path = curve(pos, b, shape, amp);
        if (!path.every(inside)) continue;
        if (pathLength(path) / slideDur > rules.maxSlide * 0.98) continue;
        let cost = reachCost(b) + hiddenCost(pos, b) + rand() * 0.25 + Math.floor(k / 16) * 0.1;
        for (const n of notes.slice(-3)) {
          if (n.end < t - 0.35) continue;
          for (const p of path) cost += Math.max(0, 0.2 - dist(p, [n.x, n.y])) * 0.8;
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = path;
        }
      }
      if (best) {
        note.type = 'slider';
        note.end = r3(t + slideDur);
        i += absorb;
        note.path = best.map((p) => [r3(p[0]), r3(p[1])]);
        const a = best[best.length - 2];
        pos = best[best.length - 1];
        heading = Math.atan2(pos[1] - a[1], pos[0] - a[0]);
        sliderRun++;
      }
    }
    if (note.type === 'tap') sliderRun = 0;
    sinceFlick++;
    freeAt = note.end;
    notes.push(note);
  }

  aimFlicks(notes);
  choreograph(song, notes);
  return { song: song.id, difficulty, bpm: song.bpm, approach: rules.approach, notes };
}

/** Flicks point at the thumb's next note, so the swipe already carries it there. */
export function aimFlicks(notes: ChartNote[]) {
  notes.forEach((n, i) => {
    if (n.type !== 'flick') return;
    const next = notes[i + 1];
    if (!next) {
      n.type = 'tap';
      return;
    }
    const raw = Math.atan2(next.y - n.y, next.x - n.x);
    n.dir = r3(Math.round(raw / (Math.PI / 4)) * (Math.PI / 4));
  });
}

/** Gives every note its dance move. */
export function choreograph(song: SongDef, notes: ChartNote[]) {
  const spb = 60 / song.bpm;
  let lastMove = '';
  notes.forEach((n, i) => {
    // A pair is one move, for both arms.
    if (i && notes[i - 1].t === n.t) {
      n.move = notes[i - 1].move;
      return;
    }
    const pair = notes[i + 1]?.t === n.t;
    const bar = Math.floor(n.t / spb / 4 + 1e-3);
    const sec = sectionAt(song.sections, bar);
    const rand = rng(hash(`dance:${song.id}:${sec.kind}:${(bar - sec.bar) % 4}:${n.num}`));
    const pick = (list: readonly string[], side = '') => {
      let k = Math.floor(rand() * list.length);
      if (list[k] + side === lastMove) k = (k + 1) % list.length;
      return (lastMove = list[k] + side);
    };
    if (n.type === 'slider') n.move = pick(SLIDES);
    else if (n.type === 'flick') {
      const dx = Math.cos(n.dir!);
      const dy = Math.sin(n.dir!);
      n.move = Math.abs(dx) > 0.5 ? pick(FLICK_SIDE, dx < 0 ? 'L' : 'R') : dy < 0 ? pick(FLICK_UP) : pick(FLICK_DOWN);
    } else if (pair || (n.x > 0.36 && n.x < 0.64)) n.move = n.y < 0.5 ? pick(TAP_UP) : pick(TAP_LOW);
    else n.move = pick(TAP_SIDE, n.x < 0.5 ? 'L' : 'R');
  });
}

/** Hand-written map for the tutorial: taps, then sliders, then flicks, then a mix. */
export function tutorialChart(song: SongDef): Chart {
  const spb = 60 / song.bpm;
  const notes: ChartNote[] = [];
  const add = (type: ChartNote['type'], beat: number, x: number, y: number, move: string, extra: Partial<ChartNote> = {}) =>
    notes.push({ type, t: r3(beat * spb), end: r3(beat * spb), x, y, num: (notes.length % 4) + 1, color: (Math.floor(notes.length / 4) % 2) as 0 | 1, move, ...extra });
  const slide = (beat: number, beats: number, a: Pt, b: Pt, shape: string, amp: number, move: string) =>
    add('slider', beat, a[0], a[1], move, { end: r3((beat + beats) * spb), path: curve(a, b, shape, amp).map((p) => [r3(p[0]), r3(p[1])]) });
  add('tap', 8, 0.5, 0.5, 'vHands');
  add('tap', 10, 0.2, 0.5, 'pointL');
  add('tap', 12, 0.8, 0.5, 'pointR');
  add('tap', 14, 0.5, 0.25, 'clapUp');
  slide(20, 2, [0.2, 0.35], [0.8, 0.35], 'arc', -0.2, 'bodyWave');
  slide(24, 3, [0.8, 0.7], [0.2, 0.6], 'ess', 0.2, 'armWave');
  add('flick', 32, 0.3, 0.6, 'glideR', { dir: 0 });
  add('flick', 34, 0.7, 0.6, 'starJump', { dir: r3(-Math.PI / 2) });
  add('flick', 36, 0.7, 0.2, 'spinL', { dir: r3(Math.PI) });
  add('flick', 38, 0.3, 0.2, 'dropLow', { dir: r3(Math.PI / 2) });
  add('tap', 44, 0.3, 0.6, 'hipPopL');
  add('tap', 45, 0.6, 0.45, 'heart');
  slide(48, 2, [0.75, 0.25], [0.25, 0.3], 'arc', 0.2, 'windmill');
  add('tap', 52, 0.25, 0.65, 'lungeL');
  add('tap', 53, 0.55, 0.75, 'squat');
  add('flick', 54, 0.75, 0.5, 'starJump', { dir: r3(-Math.PI / 2) });
  add('tap', 56, 0.75, 0.2, 'reachR');
  slide(58, 3, [0.5, 0.35], [0.5, 0.85], 'wave', 0.24, 'hipCircle');
  add('tap', 63, 0.25, 0.6, 'vHands');
  return { song: song.id, difficulty: 'easy', bpm: song.bpm, approach: 1.5, notes };
}
