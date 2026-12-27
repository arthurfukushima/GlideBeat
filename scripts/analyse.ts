// Finds the tempo, bar lines and playable moments of a recording. Plain signal processing, no models.

import { spawnSync } from 'node:child_process';
import { SR, type Stereo } from '../src/music/dsp.ts';
import type { Cue, Section, SectionKind } from '../src/music/score.ts';

export function decode(file: string): Stereo {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ar', String(SR), '-ac', '2', '-f', 'f32le', '-'], { maxBuffer: 2 ** 30 });
  if (r.error) throw new Error(`Could not run ffmpeg: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`Could not read ${file}: ${r.stderr.toString().trim()}`);
  const x = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
  const n = x.length >> 1;
  const out = { L: new Float32Array(n), R: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    out.L[i] = x[i * 2];
    out.R[i] = x[i * 2 + 1];
  }
  return out;
}

export const mono = (s: Stereo) => s.L.map((v, i) => (v + s.R[i]) / 2);

// ---------------------------------------------------------------- spectrum

const N = 1024;
const HOP = 256;
const cosT = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const sinT = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const step = N / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const c = cosT[k * step], s = -sinT[k * step];
        const tr = re[b] * c - im[b] * s;
        const ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

interface Frames {
  /** Compressed level per frame and band. */
  bands: Float32Array[];
  count: number;
}

/** Band edges in FFT bins (43 Hz each), roughly evenly spaced to the ear. */
const EDGES = [1, 2, 3, 4, 5, 7, 9, 12, 16, 21, 28, 37, 49, 65, 86, 114, 151, 200, 265, 350, 465];
const hzToBand = (hz: number) => Math.max(0, EDGES.findLastIndex((e) => (e * SR) / N <= hz));
const frameTime = (f: number) => (f * HOP) / SR;

/** Frame f is centred on sample f * HOP. */
function spectrum(x: Float32Array): Frames {
  const count = Math.floor(x.length / HOP);
  const bands = Array.from({ length: EDGES.length - 1 }, () => new Float32Array(count));
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < count; f++) {
    const s = f * HOP - N / 2;
    for (let i = 0; i < N; i++) {
      re[i] = (x[s + i] ?? 0) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < bands.length; b++) {
      let e = 0;
      for (let k = EDGES[b]; k < EDGES[b + 1]; k++) e += re[k] ** 2 + im[k] ** 2;
      bands[b][f] = Math.log1p(20 * Math.sqrt(e / (EDGES[b + 1] - EDGES[b])));
    }
  }
  return { bands, count };
}

/** How much louder each frame is than the one two before it, summed over bands. */
function flux(s: Frames, lo: number, hi: number) {
  const out = new Float32Array(s.count);
  for (let b = lo; b <= hi; b++) {
    const v = s.bands[b];
    for (let f = 2; f < s.count; f++) out[f] += Math.max(0, v[f] - v[f - 2]);
  }
  return out;
}

const quantile = (v: ArrayLike<number>, q: number) => {
  const s = Float64Array.from(v).sort();
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
};
const median = (v: ArrayLike<number>) => quantile(v, 0.5);

interface Onset { t: number; level: number; frame: number }

/** Peaks that stand out from the second around them. `level` is 1 for a typical strong peak. */
function peaks(env: Float32Array, minGap: number, k: number): Onset[] {
  const top = quantile(env, 0.985) || 1;
  const w = Math.round((0.5 * SR) / HOP);
  const sum = new Float64Array(env.length + 1);
  env.forEach((v, i) => { sum[i + 1] = sum[i] + v; });
  const out: Onset[] = [];
  for (let f = 2; f < env.length - 2; f++) {
    const v = env[f];
    if (v < env[f - 1] || v < env[f + 1] || v < env[f - 2] || v < env[f + 2]) continue;
    const a = Math.max(0, f - w), b = Math.min(env.length, f + w);
    if (v < ((sum[b] - sum[a]) / (b - a)) * k || v < top * 0.12) continue;
    const o = { t: frameTime(f), level: v / top, frame: f };
    const last = out[out.length - 1];
    if (last && o.t - last.t < minGap) {
      if (o.level > last.level) out[out.length - 1] = o;
    } else out.push(o);
  }
  return out;
}

/** Moves a drum hit to the exact sample where the level jumps. */
function refine(x: Float32Array, t: number) {
  const c = Math.round(t * SR);
  let best = 0, at = c;
  for (let i = Math.max(100, c - 900); i < Math.min(x.length - 100, c + 900); i += 8) {
    let a = 0, b = 0;
    for (let j = 0; j < 90; j++) {
      a += (x[i - j] - x[i - j - 1]) ** 2;
      b += (x[i + j] - x[i + j - 1]) ** 2;
    }
    const jump = b / (a + 0.002);
    if (jump > best) {
      best = jump;
      at = i;
    }
  }
  return at / SR;
}

export function drumHits(x: Float32Array) {
  const s = spectrum(x);
  const hits = peaks(flux(s, 0, s.bands.length - 1), 0.05, 1.5).map((o) => ({ ...o, t: refine(x, o.t) }));
  return { hits, low: flux(s, 0, hzToBand(130)), mid: flux(s, hzToBand(900), hzToBand(5000)) };
}

// ---------------------------------------------------------------- tempo

export interface Grid {
  bpm: number;
  /** Time of the first downbeat, in seconds; may be slightly negative. */
  start: number;
  /** Largest typical distance between hits and the grid over any 8 bars, in ms. */
  drift: number;
  /** Share of drum hits within 30 ms of a 16th note, or of a triplet. */
  fit: number;
  /** Delay of every second 16th note, as a fraction of a 16th. */
  swing: number;
  /** The beat splits into three instead of four, as in a shuffle or a shanty. */
  triplet: boolean;
  /** Score of the best and second-best bar start; close values mean the choice is uncertain. */
  downbeat: [number, number];
}

/** How well hits line up with a pulse, 0 to 1, whatever its phase. */
function align(hits: Onset[], period: number) {
  let re = 0, im = 0, w = 0;
  for (const h of hits) {
    const a = (2 * Math.PI * h.t) / period;
    re += h.level * Math.cos(a);
    im += h.level * Math.sin(a);
    w += h.level;
  }
  return Math.hypot(re, im) / (w || 1);
}

export function findGrid(drums: Float32Array, mix: Float32Array, hint?: number, downbeat = 0): Grid {
  const { hits, low, mid } = drumHits(drums);
  if (hits.length < 40) throw new Error(`Only ${hits.length} drum hits found, too few to measure the tempo`);
  const [from, to] = hint ? [hint * 0.94, hint * 1.06] : [75, 175];

  // A coarse search over 30 s, then the whole song once the tempo is nearly known.
  const mid0 = hits[hits.length >> 1].t;
  const near = hits.filter((h) => Math.abs(h.t - mid0) < 15);
  const rate = (set: Onset[], bpm: number) => align(set, 60 / bpm) * 0.6 + align(set, 30 / bpm) + align(set, 15 / bpm) * 0.5;
  const search = (set: Onset[], a: number, b: number, step: number) => {
    let bpm = a, best = -1;
    for (let v = a; v <= b; v += step) {
      const r = rate(set, v);
      if (r > best) [bpm, best] = [v, r];
    }
    return bpm;
  };
  let bpm = search(near, from, to, 0.05);
  bpm = search(hits, bpm - 0.4, bpm + 0.4, 0.004);

  // Exact fit through the hits on 8th notes, which swing does not move.
  let eighth = 30 / bpm;
  let re = 0, im = 0;
  for (const h of hits) {
    re += h.level * Math.cos((2 * Math.PI * h.t) / eighth);
    im += h.level * Math.sin((2 * Math.PI * h.t) / eighth);
  }
  let zero = (Math.atan2(im, re) / (2 * Math.PI)) * eighth;
  for (let pass = 0; pass < 8; pass++) {
    const tol = pass < 3 ? 0.035 : 0.02;
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const h of hits) {
      const k = Math.round((h.t - zero) / eighth);
      if (Math.abs(h.t - zero - k * eighth) > tol) continue;
      n++; sx += k; sy += h.t; sxx += k * k; sxy += k * h.t;
    }
    if (n < 20) break;
    eighth = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    zero = (sy - eighth * sx) / n;
  }

  // Hits and grid use the same clock here, so measure what is left over.
  const sixteenth = eighth / 2;
  const off = hits.map((h) => {
    const k = Math.round((h.t - zero) / sixteenth);
    return { k, t: h.t, d: h.t - zero - k * sixteenth };
  });
  const odd = off.filter((o) => o.k % 2 !== 0).map((o) => o.d / sixteenth);
  const swing = odd.length > 12 ? Math.max(0, Math.min(0.45, median(odd))) : 0;
  const err = off.map((o) => ({ t: o.t, d: o.d - (o.k % 2 !== 0 ? swing * sixteenth : 0) }));
  const straight = err.filter((e) => Math.abs(e.d) < 0.03).length / err.length;
  const third = (eighth * 2) / 3;
  const thirds = hits.filter((h) => Math.abs(h.t - zero - Math.round((h.t - zero) / third) * third) < 0.03).length / hits.length;
  const triplet = straight < 0.75 && thirds > 0.75;
  const window = eighth * 64;
  // Only 8th notes count: swung 16ths move about by design.
  const steady = off.filter((o) => o.k % 2 === 0);
  let drift = 0;
  for (let t = hits[0].t; t < hits[hits.length - 1].t; t += window) {
    const part = steady.filter((e) => e.t >= t && e.t < t + window).map((e) => e.d);
    if (part.length > 8) drift = Math.max(drift, Math.abs(median(part)) * 1000);
  }

  // Which of the 8 eighth notes is beat one? Kicks fall on 1 and 3, snares on 2 and 4,
  // and the harmony tends to change on the bar line.
  const at = (env: Float32Array, t: number) => {
    const f = Math.round((t * SR) / HOP);
    let m = 0;
    for (let i = Math.max(0, f - 3); i <= Math.min(env.length - 1, f + 3); i++) m = Math.max(m, env[i]);
    return m;
  };
  const total = Math.floor((mix.length / SR - zero) / eighth);
  const novelty = changes(mix, zero, eighth, total);
  const kick = new Float64Array(8), snare = new Float64Array(8), change = new Float64Array(8);
  for (let k = 0; k < total; k++) {
    const p = k % 8;
    kick[p] += at(low, zero + k * eighth);
    snare[p] += at(mid, zero + k * eighth);
    change[p] += novelty[k];
  }
  const unit = (v: Float64Array) => {
    const m = v.reduce((a, b) => a + b, 0) / 8 || 1;
    return v.map((x) => x / m);
  };
  const [K, S, C] = [unit(kick), unit(snare), unit(change)];
  const scores = Array.from({ length: 8 }, (_, p) => {
    const q = (d: number) => (p + d) % 8;
    return K[p] + 0.5 * K[q(4)] - 0.5 * (K[q(1)] + K[q(3)]) + 0.8 * (S[q(2)] + S[q(6)]) - 0.8 * (S[p] + S[q(4)]) + 1.5 * C[p];
  });
  const order = scores.map((v, p) => [v, p]).sort((a, b) => b[0] - a[0]);
  let start = zero + (order[0][1] + downbeat * 2) * eighth;
  while (start - eighth * 8 > -0.06) start -= eighth * 8;
  while (start < -0.06) start += eighth * 8;

  return {
    bpm: Math.round((30 / eighth) * 1000) / 1000,
    start,
    drift,
    fit: triplet ? thirds : straight,
    swing: triplet || swing < 0.06 ? 0 : swing,
    triplet,
    downbeat: [order[0][0], order[1][0]],
  };
}

/** How different the sound (mainly its pitches) is after each 8th note compared with before it. */
function changes(x: Float32Array, zero: number, eighth: number, total: number) {
  const seg = Math.round(eighth * SR);
  const notes = Array.from({ length: 36 }, (_, i) => 110 * 2 ** (i / 12));
  const chroma: Float64Array[] = [];
  for (let k = 0; k < total; k++) {
    const from = Math.round((zero + k * eighth) * SR);
    const c = new Float64Array(12);
    notes.forEach((hz, i) => {
      // Goertzel filter on every 4th sample; the notes of interest are below 900 Hz.
      const w = 2 * Math.cos((2 * Math.PI * hz * 4) / SR);
      let a = 0, b = 0;
      for (let j = 0; j < seg; j += 4) {
        const y = ((x[from + j] ?? 0) + (x[from + j + 1] ?? 0) + (x[from + j + 2] ?? 0) + (x[from + j + 3] ?? 0)) / 4 + w * a - b;
        b = a;
        a = y;
      }
      c[i % 12] += Math.sqrt(Math.max(0, a * a + b * b - w * a * b));
    });
    chroma.push(c);
  }
  const sum = (a: number, b: number) => {
    const c = new Float64Array(12);
    for (let k = Math.max(0, a); k < Math.min(total, b); k++) chroma[k].forEach((v, i) => { c[i] += v; });
    const len = Math.hypot(...c) || 1;
    return c.map((v) => v / len);
  };
  return Array.from({ length: total }, (_, k) => {
    if (k < 4 || k > total - 4) return 0;
    const a = sum(k - 4, k), b = sum(k, k + 4);
    return 1 - a.reduce((s, v, i) => s + v * b[i], 0);
  });
}

// ---------------------------------------------------------------- playable moments

export interface Tracks {
  mix: Float32Array;
  /** Separate vocals and drums. Without them the full mix stands in, which is less precise. */
  vocals?: Float32Array;
  drums?: Float32Array;
}

/** Weaker rises than this are vibrato, echoes or timbre changes inside a note. */
const MIN_ONSET = 0.75;

export interface Range { bpm: number; start: number; bars: number; swing: number; triplet?: boolean }

export function findCues(tr: Tracks, g: Range): Cue[] {
  const spb = 60 / g.bpm;
  /** Slots per beat: 16th notes or triplets. */
  const per = g.triplet ? 3 : 4;
  const inBar = per * 4;
  const step = spb / per;
  const last = g.bars * inBar;
  /** Nearest slot, allowing for swing. */
  const slot = (t: number) => {
    const u = (t - g.start) / step;
    let best = 0, dist = Infinity;
    for (let k = Math.floor(u) - 1; k <= Math.floor(u) + 2; k++) {
      const d = Math.abs(u - k - (k % 2 !== 0 ? g.swing : 0));
      if (d < dist) [best, dist] = [k, d];
    }
    return best;
  };
  const beat = (k: number) => k / per + (k % 2 !== 0 ? g.swing / per : 0);
  const cues: Cue[] = [];

  // Sung syllables, or the most melodic range of the mix.
  const lead = spectrum(tr.vocals ?? tr.mix);
  const [lo, hi] = [hzToBand(180), hzToBand(5000)];
  const level = new Float32Array(lead.count);
  for (let b = lo; b <= hi; b++) for (let f = 0; f < lead.count; f++) level[f] += lead.bands[b][f];
  const loud = quantile(level, 0.95);
  const sung = new Set<number>();
  const found = peaks(flux(lead, lo, hi), Math.min(0.09, step * 0.9), 1.35).filter((o) => o.level > MIN_ONSET);
  found.forEach((o, i) => {
    // Ignore breaths and bleed from other instruments.
    let after = 0;
    for (let f = o.frame; f < Math.min(lead.count, o.frame + 16); f++) after = Math.max(after, level[f]);
    if (after < loud * 0.35) return;
    const k = slot(o.t);
    if (k < 0 || k > last) return;
    const stop = Math.min(lead.count, found[i + 1]?.frame ?? lead.count, o.frame + Math.round((4 * spb * SR) / HOP));
    let end = o.frame + 8;
    while (end < stop && level[end] > after * 0.55) end++;
    const steps = Math.max(1, Math.round((frameTime(end) - o.t) / step));
    cues.push({ beat: beat(k), dur: steps / per, midi: 60, weight: tr.vocals ? 0.8 + 0.3 * Math.min(1, o.level) : 0.6 + 0.4 * Math.min(1, o.level), accent: k % inBar === 0 });
    sung.add(Math.floor(k / inBar));
  });

  // Drum accents support the singing, and carry the bars without it.
  const { hits } = drumHits(tr.drums ?? tr.mix);
  for (const h of hits) {
    const k = slot(h.t);
    if (k < 0 || k > last || h.level < 0.3) continue;
    const solo = tr.vocals && !sung.has(Math.floor(k / inBar));
    // The last triplet of a beat is the swung 8th note.
    const strong = k % per === 0 ? 1 : k % per === 2 ? 0.85 : 0.7;
    cues.push({ beat: beat(k), dur: 0.25, midi: 48, weight: (solo ? 0.9 : 0.45) * strong * (0.7 + 0.3 * Math.min(1, h.level)), accent: k % inBar === 0 });
  }
  return cues.sort((a, b) => a.beat - b.beat).map((c) => ({ ...c, beat: Math.round(c.beat * 1e4) / 1e4, weight: Math.round(c.weight * 100) / 100 }));
}

/** First guess at the song's sections, from loudness and singing. Meant to be corrected by hand. */
export function draftSections(tr: Tracks, g: Range): Section[] {
  const bar = (240 / g.bpm) * SR;
  const rms = (x: Float32Array, b: number) => {
    let e = 0;
    const from = Math.max(0, Math.round(g.start * SR + b * bar));
    const to = Math.min(x.length, Math.round(g.start * SR + (b + 1) * bar));
    for (let i = from; i < to; i++) e += x[i] ** 2;
    return Math.sqrt(e / Math.max(1, to - from));
  };
  const blocks: { bar: number; bars: number; loud: number; voice: number }[] = [];
  for (let b = 0; b < g.bars; b += 4) {
    const bars = Math.min(4, g.bars - b);
    const mean = (x: Float32Array) => Array.from({ length: bars }, (_, i) => rms(x, b + i)).reduce((p, v) => p + v, 0) / bars;
    blocks.push({ bar: b, bars, loud: 20 * Math.log10(mean(tr.mix) + 1e-6), voice: tr.vocals ? mean(tr.vocals) : 1 });
  }
  const top = Math.max(...blocks.map((b) => b.loud));
  const voice = Math.max(...blocks.map((b) => b.voice));
  const out: Section[] = [];
  blocks.forEach((b, i) => {
    const energy = Math.round(Math.max(0.35, Math.min(1, 1 - (top - b.loud) * 0.09)) * 20) / 20;
    const kind: SectionKind = i === 0 && (b.voice < voice * 0.25 || energy < 0.7) ? 'intro' : energy >= 0.9 ? 'drop' : energy >= 0.75 ? 'build' : energy >= 0.55 ? 'verse' : 'bridge';
    const prev = out[out.length - 1];
    if (prev?.kind === kind && prev.bars < 8) {
      prev.bars += b.bars;
      prev.energy = Math.max(prev.energy, energy);
    } else out.push({ kind, bar: b.bar, bars: b.bars, energy, palette: { intro: 0, verse: 0, build: 1, drop: 2, bridge: 3, finale: 2 }[kind] });
  });
  const end = out.findLast((s) => s.kind === 'drop');
  if (end && end === out[out.length - 1]) Object.assign(end, { kind: 'finale', energy: 1 });
  return out;
}
