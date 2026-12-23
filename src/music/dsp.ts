// Small offline synth toolkit. Pure TypeScript with no Web Audio dependency, so the same
// code renders full songs in Node (scripts/render-songs.ts) and short sound effects in the browser.

export const SR = 44100;
const TAU = Math.PI * 2;

export interface Stereo {
  L: Float32Array;
  R: Float32Array;
}

export const makeBus = (seconds: number): Stereo => {
  const n = Math.ceil(seconds * SR);
  return { L: new Float32Array(n), R: new Float32Array(n) };
};

export const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Deterministic random generator so renders and charts are reproducible. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise = rng(20261);

function blep(phase: number, dt: number) {
  if (phase < dt) {
    const x = phase / dt;
    return x + x - x * x - 1;
  }
  if (phase > 1 - dt) {
    const x = (phase - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

export type Wave = 'saw' | 'square' | 'tri' | 'sine';

export interface Patch {
  wave: Wave;
  voices?: number;
  /** Total detune width in cents. */
  detune?: number;
  /** Stereo width, 0 to 1. */
  spread?: number;
  /** Level of a sine one octave down. */
  sub?: number;
  a: number;
  d: number;
  s: number;
  r: number;
  cutoff: number;
  /** Filter envelope amount in octaves. */
  env?: number;
  envDecay?: number;
  /** 0 (none) to 0.95. */
  res?: number;
  gain: number;
  vibrato?: number;
  drive?: number;
  /** Filter wobble: rate in Hz and depth in octaves. */
  lfoRate?: number;
  lfoDepth?: number;
  /** Start this many semitones away and slide in. */
  scoop?: number;
}

export function synth(bus: Stereo, t: number, dur: number, midi: number, vel: number, pan: number, p: Patch) {
  const start = Math.max(0, Math.round(t * SR));
  const total = Math.min(Math.round((dur + p.r) * SR), bus.L.length - start);
  if (total <= 0) return;
  const voices = p.voices ?? 1;
  const base = mtof(midi);
  const ph = new Float64Array(voices);
  const inc = new Float64Array(voices);
  const gl = new Float64Array(voices);
  const gr = new Float64Array(voices);
  const norm = 1 / Math.sqrt(voices);
  for (let v = 0; v < voices; v++) {
    const u = voices > 1 ? (v / (voices - 1)) * 2 - 1 : 0;
    inc[v] = (base * 2 ** ((u * (p.detune ?? 0)) / 2400)) / SR;
    ph[v] = voices > 1 ? noise() : 0;
    const side = (v % 2 ? 1 : -1) * Math.abs(u) * (p.spread ?? 0) + pan;
    const angle = ((Math.max(-1, Math.min(1, side)) + 1) * Math.PI) / 4;
    gl[v] = Math.cos(angle) * norm * 1.414;
    gr[v] = Math.sin(angle) * norm * 1.414;
  }
  let subPh = 0;
  const subInc = base / 2 / SR;
  let l1 = 0, l2 = 0, r1 = 0, r2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0, bend = 1;
  const k = 2 - 2 * Math.min(0.95, p.res ?? 0);
  const relStart = dur;
  const drive = p.drive ?? 0;
  const envAt = (x: number) => (x < p.a ? x / p.a : p.s + (1 - p.s) * Math.exp(-(x - p.a) / p.d));
  const relLevel = envAt(relStart);
  const { L, R } = bus;
  for (let i = 0; i < total; i++) {
    const x = i / SR;
    if ((i & 15) === 0) {
      let oct = (p.env ?? 0) * Math.exp(-x / (p.envDecay ?? 0.2));
      if (p.lfoDepth) oct += Math.sin(TAU * (p.lfoRate ?? 1) * (t + x)) * p.lfoDepth;
      const fc = Math.min(17000, Math.max(30, p.cutoff * 2 ** oct * (0.75 + 0.25 * vel)));
      g = Math.tan((Math.PI * fc) / SR);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
      bend = 1;
      if (p.vibrato && x > 0.18) bend *= 2 ** ((Math.sin(TAU * 5.4 * x) * p.vibrato * Math.min(1, (x - 0.18) * 4)) / 1200);
      if (p.scoop) bend *= 2 ** ((p.scoop * Math.exp(-x / 0.028)) / 12);
    }
    let sl = 0, sr = 0;
    for (let v = 0; v < voices; v++) {
      const dt = inc[v] * bend;
      let q = ph[v] + dt;
      if (q >= 1) q -= 1;
      ph[v] = q;
      let o: number;
      switch (p.wave) {
        case 'saw': o = 2 * q - 1 - blep(q, dt); break;
        case 'square': {
          let q2 = q + 0.5;
          if (q2 >= 1) q2 -= 1;
          o = (q < 0.5 ? 1 : -1) + blep(q, dt) - blep(q2, dt);
          break;
        }
        case 'tri': o = 4 * Math.abs(q - 0.5) - 1; break;
        default: o = Math.sin(TAU * q);
      }
      sl += o * gl[v];
      sr += o * gr[v];
    }
    if (p.sub) {
      subPh += subInc * bend;
      if (subPh >= 1) subPh -= 1;
      const o = Math.sin(TAU * subPh) * p.sub;
      sl += o;
      sr += o;
    }
    let v3 = sl - l2;
    let v1 = a1 * l1 + a2 * v3;
    let v2 = l2 + a2 * l1 + a3 * v3;
    l1 = 2 * v1 - l1;
    l2 = 2 * v2 - l2;
    let outL = v2;
    v3 = sr - r2;
    v1 = a1 * r1 + a2 * v3;
    v2 = r2 + a2 * r1 + a3 * v3;
    r1 = 2 * v1 - r1;
    r2 = 2 * v2 - r2;
    let outR = v2;
    if (drive) {
      outL = Math.tanh(outL * (1 + drive * 4)) / (1 + drive);
      outR = Math.tanh(outR * (1 + drive * 4)) / (1 + drive);
    }
    const amp = (x < relStart ? envAt(x) : relLevel * (1 - (x - relStart) / p.r) ** 2) * vel * p.gain;
    L[start + i] += outL * amp;
    R[start + i] += outR * amp;
  }
}

/** Two-operator FM: bells, glassy keys. */
export function fm(bus: Stereo, t: number, dur: number, midi: number, vel: number, pan: number, o: { ratio: number; index: number; decay: number; gain: number }) {
  const start = Math.max(0, Math.round(t * SR));
  const total = Math.min(Math.round((dur + o.decay * 3) * SR), bus.L.length - start);
  const f = mtof(midi);
  const gl = Math.cos(((pan + 1) * Math.PI) / 4) * 1.414;
  const gr = Math.sin(((pan + 1) * Math.PI) / 4) * 1.414;
  for (let i = 0; i < total; i++) {
    const x = i / SR;
    const e = Math.min(1, x / 0.002) * Math.exp(-x / o.decay) * Math.min(1, (total - i) / 400);
    const m = Math.sin(TAU * f * o.ratio * x) * o.index * Math.exp(-x / (o.decay * 0.45));
    const s = (Math.sin(TAU * f * x + m) + 0.3 * Math.sin(TAU * f * 2.001 * x)) * e * vel * o.gain;
    bus.L[start + i] += s * gl;
    bus.R[start + i] += s * gr;
  }
}

const VOWELS = {
  ah: [[800, 1], [1250, 0.65], [2800, 0.32], [3600, 0.12]],
  oh: [[480, 1], [860, 0.6], [2500, 0.18], [3300, 0.08]],
  eh: [[600, 1], [1850, 0.6], [2600, 0.36], [3500, 0.12]],
  ee: [[310, 1], [2250, 0.55], [3000, 0.4], [3700, 0.15]],
} as const;
export type Vowel = keyof typeof VOWELS;

/** Formant "voice" for vocal-chop style hooks. */
export function vox(bus: Stereo, t: number, dur: number, midi: number, vel: number, pan: number, vowel: Vowel, gain: number) {
  const start = Math.max(0, Math.round(t * SR));
  const rel = 0.09;
  const total = Math.min(Math.round((dur + rel) * SR), bus.L.length - start);
  const f0 = mtof(midi);
  const forms = VOWELS[vowel].map(([f, a]) => {
    const g = Math.tan((Math.PI * f * 1.12) / SR);
    const k = 1 / 9;
    const a1 = 1 / (1 + g * (g + k));
    return { a, k, a1, a2: g * a1, a3: g * g * a1, s: [0, 0, 0, 0] };
  });
  const ph = [0, 0.33, 0.71];
  const det = [1, 1.006, 0.994];
  const gl = Math.cos(((pan + 1) * Math.PI) / 4) * 1.414;
  const gr = Math.sin(((pan + 1) * Math.PI) / 4) * 1.414;
  for (let i = 0; i < total; i++) {
    const x = i / SR;
    const vib = x > 0.15 ? Math.sin(TAU * 5.6 * x) * 0.012 * Math.min(1, (x - 0.15) * 5) : 0;
    const bend = 2 ** (-2.2 * Math.exp(-x / 0.03) / 12 + vib);
    const osc = [0, 0, 0];
    for (let v = 0; v < 3; v++) {
      const dt = (f0 * det[v] * bend) / SR;
      ph[v] = (ph[v] + dt) % 1;
      osc[v] = 2 * ph[v] - 1 - blep(ph[v], dt);
    }
    const breath = (noise() * 2 - 1) * 0.06;
    const inL = osc[0] + osc[1] * 0.8 + breath;
    const inR = osc[0] + osc[2] * 0.8 + breath;
    let oL = 0, oR = 0;
    for (const b of forms) {
      const s = b.s;
      let v3 = inL - s[1];
      let v1 = b.a1 * s[0] + b.a2 * v3;
      let v2 = s[1] + b.a2 * s[0] + b.a3 * v3;
      s[0] = 2 * v1 - s[0];
      s[1] = 2 * v2 - s[1];
      oL += v1 * b.k * b.a * 3;
      v3 = inR - s[3];
      v1 = b.a1 * s[2] + b.a2 * v3;
      v2 = s[3] + b.a2 * s[2] + b.a3 * v3;
      s[2] = 2 * v1 - s[2];
      s[3] = 2 * v2 - s[3];
      oR += v1 * b.k * b.a * 3;
    }
    const e = Math.min(1, x / 0.012) * (x < dur ? 1 : Math.max(0, 1 - (x - dur) / rel) ** 2) * (0.7 + 0.3 * Math.exp(-x / 0.12));
    bus.L[start + i] += oL * e * vel * gain * gl;
    bus.R[start + i] += oR * e * vel * gain * gr;
  }
}

// ---------------------------------------------------------------- drums

export type DrumName = 'kick' | 'snare' | 'clap' | 'hat' | 'open' | 'crash' | 'tom' | 'rim' | 'shaker' | 'riser' | 'impact' | 'reverse';

export function drum(bus: Stereo, name: DrumName, t: number, vel: number, param = 0) {
  const start = Math.round(t * SR);
  const { L, R } = bus;
  const put = (seconds: number, fn: (x: number, i: number) => number, pan = 0, width = 0) => {
    const n = Math.min(Math.round(seconds * SR), L.length - start);
    for (let i = 0; i < n; i++) {
      if (start + i < 0) continue;
      const s = fn(i / SR, i) * vel;
      const w = width ? (noise() * 2 - 1) * width * Math.abs(s) : 0;
      L[start + i] += s * (1 - Math.max(0, pan)) + w;
      R[start + i] += s * (1 + Math.min(0, pan)) - w;
    }
  };
  // One-pole high-pass on white noise, reused by most of the noisy drums.
  const hiss = (cut: number) => {
    let lp = 0;
    const c = 1 - Math.exp((-TAU * cut) / SR);
    return () => {
      const w = noise() * 2 - 1;
      lp += (w - lp) * c;
      return w - lp;
    };
  };
  switch (name) {
    case 'kick': {
      let ph = 0;
      put(0.34, (x) => {
        ph += (46 + 170 * Math.exp(-x / 0.028) + 420 * Math.exp(-x / 0.0045)) / SR;
        const body = Math.sin(TAU * ph) * Math.exp(-x / 0.13) * Math.min(1, (0.34 - x) * 30);
        const click = (noise() * 2 - 1) * Math.exp(-x / 0.0025) * 0.35;
        return Math.tanh((body * 1.5 + click) * 1.25) * 0.92;
      });
      break;
    }
    case 'snare': {
      const h = hiss(1500);
      put(0.24, (x) => {
        const tone = Math.sin(TAU * (195 * x + 9 * (1 - Math.exp(-x / 0.012)) * 0.2)) * Math.exp(-x / 0.055) * 0.55;
        return Math.tanh((h() * Math.exp(-x / 0.075) * 0.9 + tone) * 1.4) * 0.62;
      }, 0, 0.12);
      break;
    }
    case 'clap': {
      const h = hiss(900);
      let bp = 0;
      put(0.26, (x) => {
        let e = Math.exp(-Math.max(0, x - 0.022) / 0.07) * (x > 0.022 ? 1 : 0);
        for (const o of [0, 0.008, 0.016]) if (x >= o) e = Math.max(e, Math.exp(-(x - o) / 0.0035));
        bp += (h() - bp) * 0.42;
        return bp * e * 1.05;
      }, 0, 0.22);
      break;
    }
    case 'hat': {
      const h = hiss(8200);
      put(0.07, (x) => h() * Math.exp(-x / 0.014) * 0.34, 0.18);
      break;
    }
    case 'open': {
      const h = hiss(7000);
      put(0.26, (x) => h() * Math.exp(-x / 0.075) * Math.min(1, (0.26 - x) * 40) * 0.3, -0.15, 0.1);
      break;
    }
    case 'shaker': {
      const h = hiss(6000);
      put(0.08, (x) => h() * Math.min(1, x / 0.012) * Math.exp(-x / 0.02) * 0.24, -0.3);
      break;
    }
    case 'rim':
      put(0.05, (x) => (Math.sin(TAU * 1700 * x) + Math.sin(TAU * 820 * x)) * Math.exp(-x / 0.008) * 0.3, 0.25);
      break;
    case 'tom': {
      let ph = 0;
      const f = 90 + param * 22;
      put(0.3, (x) => {
        ph += (f + f * 0.9 * Math.exp(-x / 0.04)) / SR;
        return Math.sin(TAU * ph) * Math.exp(-x / 0.11) * 0.62;
      });
      break;
    }
    case 'crash': {
      const h = hiss(4200);
      put(1.9, (x) => h() * Math.exp(-x / 0.5) * Math.min(1, (1.9 - x) * 4) * 0.3, 0, 0.35);
      break;
    }
    case 'riser': {
      // param is the length in seconds; band of noise sweeping upwards.
      let lp = 0, lp2 = 0;
      const len = param || 2;
      put(len, (x) => {
        const u = x / len;
        const fc = 300 * 2 ** (u * 5);
        const c = 1 - Math.exp((-TAU * fc) / SR);
        lp += (noise() * 2 - 1 - lp) * c;
        lp2 += (lp - lp2) * c * 0.35;
        return (lp - lp2) * u * u * 0.42;
      }, 0, 0.3);
      break;
    }
    case 'reverse': {
      const h = hiss(3500);
      const len = param || 1;
      put(len, (x) => h() * Math.exp(-(len - x) / (len * 0.28)) * 0.26, 0, 0.3);
      break;
    }
    case 'impact': {
      let ph = 0;
      put(1.4, (x) => {
        ph += (34 + 70 * Math.exp(-x / 0.14)) / SR;
        return Math.sin(TAU * ph) * Math.exp(-x / 0.42) * Math.min(1, (1.4 - x) * 5) * 0.62;
      });
      break;
    }
  }
}

// ---------------------------------------------------------------- mix effects

export function reverb(send: Stereo, out: Stereo, room = 0.84, damp = 0.28, level = 1) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const alls = [556, 441, 341, 225];
  const n = send.L.length;
  for (const [src, dst, off] of [[send.L, out.L, 0], [send.R, out.R, 23]] as const) {
    const wet = new Float32Array(n);
    for (const len of combs) {
      const buf = new Float32Array(len + off);
      let p = 0, store = 0;
      for (let i = 0; i < n; i++) {
        const y = buf[p];
        store = y * (1 - damp) + store * damp;
        buf[p] = src[i] * 0.028 + store * room;
        if (++p >= buf.length) p = 0;
        wet[i] += y;
      }
    }
    for (const len of alls) {
      const buf = new Float32Array(len + off);
      let p = 0;
      for (let i = 0; i < n; i++) {
        const y = buf[p];
        const x = wet[i];
        buf[p] = x + y * 0.5;
        wet[i] = y - x;
        if (++p >= buf.length) p = 0;
      }
    }
    // Keep the low end dry so the mix stays clear.
    let hp = 0;
    for (let i = 0; i < n; i++) {
      hp += (wet[i] - hp) * 0.035;
      dst[i] += (wet[i] - hp) * level * 2.2;
    }
  }
}

export function pingPong(send: Stereo, out: Stereo, seconds: number, feedback = 0.42, level = 0.5) {
  const d = Math.round(seconds * SR);
  const n = send.L.length;
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  let la = 0, lb = 0;
  for (let i = d; i < n; i++) {
    la += ((send.L[i - d] + send.R[i - d]) * 0.5 + b[i - d] * feedback - la) * 0.45;
    lb += (a[i - d] - lb) * 0.45;
    a[i] = la;
    b[i] = lb * 0.95;
    out.L[i] += a[i] * level;
    out.R[i] += b[i] * level;
  }
}

/** Volume dip after every kick: the "pumping" sound of dance music. */
export function pump(bus: Stereo, times: number[], depth: number, recover: number) {
  const n = bus.L.length;
  times.forEach((t, k) => {
    const s = Math.round(t * SR);
    const stop = Math.min(n, s + Math.round(recover * SR), k + 1 < times.length ? Math.round(times[k + 1] * SR) : n);
    for (let i = Math.max(0, s); i < stop; i++) {
      const u = (i - s) / (recover * SR);
      const g = 1 - depth * (1 - u * u * (3 - 2 * u));
      bus.L[i] *= g;
      bus.R[i] *= g;
    }
  });
}

export function mixInto(dst: Stereo, src: Stereo, gain: number) {
  for (let i = 0; i < dst.L.length; i++) {
    dst.L[i] += src.L[i] * gain;
    dst.R[i] += src.R[i] * gain;
  }
}

/** Look-ahead peak limiter; keeps every sample below `ceiling`. */
export function limit(bus: Stereo, gain: number, ceiling = 0.75) {
  const n = bus.L.length;
  const look = Math.round(0.004 * SR);
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(bus.L[i]), Math.abs(bus.R[i])) * gain;
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // Sliding minimum over the look-ahead window, then smooth attack and release.
  const dq = new Int32Array(n);
  let head = 0, tail = 0, g = 1, j = 0;
  const rel = 1 - Math.exp(-1 / (0.09 * SR));
  const att = 1 - Math.exp(-4 / look);
  for (let i = 0; i < n; i++) {
    for (; j < Math.min(n, i + look); j++) {
      while (tail > head && need[dq[tail - 1]] >= need[j]) tail--;
      dq[tail++] = j;
    }
    while (dq[head] < i) head++;
    const target = need[dq[head]];
    g += (target - g) * (target < g ? att : rel);
    const k = Math.min(g, need[i]) * gain;
    bus.L[i] *= k;
    bus.R[i] *= k;
  }
}
