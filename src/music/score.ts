// Composition layer: a tiny tracker. Songs are written as 16-step pattern strings and
// turned into note lists, which feed both the audio renderer and the beat-map generator.

import type { DrumName, Vowel } from './dsp.ts';

export type SectionKind = 'intro' | 'verse' | 'build' | 'drop' | 'bridge' | 'finale';

export interface Section {
  kind: SectionKind;
  /** First bar, zero based. A part of a recording may start within a bar, as in 20.5. */
  bar: number;
  bars: number;
  /** 0 to 1: drives note density, stage intensity and dance size. */
  energy: number;
  /** Stage palette index within the song. */
  palette: number;
}

export interface Note {
  inst: string;
  beat: number;
  dur: number;
  midi: number;
  vel: number;
  vowel?: Vowel;
}

export interface DrumHit {
  name: DrumName;
  beat: number;
  vel: number;
  param: number;
}

/** A musical moment the player can be asked to hit. */
export interface Cue {
  beat: number;
  dur: number;
  midi: number;
  weight: number;
  accent: boolean;
}

const STEP = 0.25;

export class Score {
  notes: Note[] = [];
  drums: DrumHit[] = [];
  cues: Cue[] = [];
  readonly root: number;
  readonly scale: readonly number[];
  readonly swing: number;
  /** Semitones added to every note written from now on: set it mid-song for a key change. */
  transpose = 0;

  constructor(root: number, scale: readonly number[], swing = 0) {
    this.root = root;
    this.scale = scale;
    this.swing = swing;
  }

  /** Scale degree (1 = root, 8 = octave up, 0 and below go down) to MIDI pitch. */
  deg(d: number, oct = 0) {
    const i = d - 1;
    const o = Math.floor(i / 7);
    return this.root + this.transpose + this.scale[i - o * 7] + (o + oct) * 12;
  }

  at(bar: number, step: number) {
    return bar * 4 + step * STEP + (step % 2 === 1 ? this.swing * STEP : 0);
  }

  /**
   * Melody. One string per bar with 16 tokens: a number is a scale degree, "." holds the
   * previous note and "-" is silence. `cue` marks the notes as playable with that weight.
   */
  mel(inst: string, bar: number, lines: string[], o: { oct?: number; vel?: number; cue?: number; gate?: number; vowels?: Vowel[] } = {}) {
    let open: { note: Note; steps: number } | null = null;
    let count = 0;
    const close = () => {
      if (!open) return;
      open.note.dur = open.steps * STEP * (o.gate ?? 0.92);
      if (o.cue) {
        const pos = open.note.beat % 4;
        this.cues.push({ beat: open.note.beat, dur: open.steps * STEP, midi: open.note.midi, weight: o.cue, accent: pos < 0.01 });
      }
      open = null;
    };
    lines.forEach((line, b) => {
      const tokens = line.trim().split(/\s+/);
      if (tokens.length !== 16) throw new Error(`Bar ${bar + b} of ${inst} has ${tokens.length} steps: "${line}"`);
      tokens.forEach((tok, s) => {
        if (tok === '.') {
          if (open) open.steps++;
          return;
        }
        close();
        if (tok === '-') return;
        const accent = s % 4 === 0 ? 1 : 0.86;
        const note: Note = { inst, beat: this.at(bar + b, s), dur: 0, midi: this.deg(Number(tok), o.oct ?? 0), vel: (o.vel ?? 1) * accent };
        if (o.vowels) note.vowel = o.vowels[count % o.vowels.length];
        count++;
        this.notes.push(note);
        open = { note, steps: 1 };
      });
    });
    close();
  }

  /** Close-position voicing of a chord on scale degree `d`, kept near `center`. */
  voicing(d: number, center: number, add: number[] = []) {
    return [0, 2, 4, ...add].map((iv) => {
      let m = this.deg(d + iv);
      while (m < center - 6) m += 12;
      while (m >= center + 6) m -= 12;
      return m;
    });
  }

  /** Chords, one degree per bar, played with an "x--x--" style 16-step rhythm. */
  chords(inst: string, bar: number, degs: number[], rhythm: string, o: { center?: number; vel?: number; gate?: number; add?: number[] } = {}) {
    degs.forEach((d, b) => {
      for (const [s, len, v] of steps(rhythm)) {
        for (const midi of this.voicing(d, o.center ?? 64, o.add)) {
          this.notes.push({ inst, beat: this.at(bar + b, s), dur: len * STEP * (o.gate ?? 0.9), midi, vel: (o.vel ?? 1) * v });
        }
      }
    });
  }

  /** Bass line following chord roots. Digits in the rhythm pick chord tones: 1 root, 5 fifth, 8 octave. */
  bass(inst: string, bar: number, degs: number[], rhythm: string, o: { oct?: number; vel?: number; gate?: number } = {}) {
    degs.forEach((d, b) => {
      const chars = [...rhythm];
      chars.forEach((c, s) => {
        if (!/[158]/.test(c)) return;
        let len = 1;
        while (s + len < 16 && chars[s + len] === '.') len++;
        const root = this.deg(d > 4 ? d - 7 : d, o.oct ?? -2);
        const midi = root + (c === '8' ? 12 : c === '5' ? 7 : 0);
        this.notes.push({ inst, beat: this.at(bar + b, s), dur: len * STEP * (o.gate ?? 0.85), midi, vel: (o.vel ?? 1) * (s % 4 === 0 ? 1 : 0.9) });
      });
    });
  }

  arp(inst: string, bar: number, degs: number[], order: number[], o: { oct?: number; vel?: number; every?: number; gate?: number } = {}) {
    const every = o.every ?? 1;
    degs.forEach((d, b) => {
      for (let s = 0, k = 0; s < 16; s += every, k++) {
        const midi = this.deg(d + order[k % order.length], o.oct ?? 0);
        this.notes.push({ inst, beat: this.at(bar + b, s), dur: every * STEP * (o.gate ?? 0.7), midi, vel: (o.vel ?? 1) * (s % 4 === 0 ? 1 : 0.72) });
      }
    });
  }

  /** Drum pattern: x = full, o = medium, . = ghost, - = silent. Repeats for `bars`. */
  beat(name: DrumName, bar: number, bars: number, pattern: string, o: { vel?: number; param?: number } = {}) {
    const n = pattern.length / 16;
    for (let b = 0; b < bars; b++) {
      for (let s = 0; s < 16; s++) {
        const c = pattern[(b % n) * 16 + s];
        const v = c === 'x' ? 1 : c === 'o' ? 0.62 : c === '.' ? 0.3 : 0;
        if (v) this.drums.push({ name, beat: this.at(bar + b, s), vel: v * (o.vel ?? 1), param: o.param ?? 0 });
      }
    }
  }

  hit(name: DrumName, bar: number, step = 0, vel = 1, param = 0) {
    this.drums.push({ name, beat: this.at(bar, step), vel, param });
  }

  /** Snare roll that doubles its speed as it goes. */
  roll(bar: number, bars: number) {
    const total = bars * 16;
    for (let s = 0; s < total; ) {
      const u = s / total;
      this.drums.push({ name: 'snare', beat: bar * 4 + s * STEP, vel: 0.22 + 0.5 * u, param: 0 });
      s += u < 0.5 ? 4 : u < 0.75 ? 2 : 1;
    }
  }

  /** Extra playable moments that come from the rhythm section instead of the melody. */
  cue(bar: number, pattern: string, weight: number, midi = 60) {
    [...pattern].forEach((c, s) => {
      if (c === '-') return;
      this.cues.push({ beat: this.at(bar + Math.floor(s / 16), s % 16), dur: STEP, midi, weight, accent: c === 'X' });
    });
  }
}

function steps(rhythm: string): [number, number, number][] {
  const out: [number, number, number][] = [];
  const chars = [...rhythm];
  chars.forEach((c, s) => {
    if (c !== 'x' && c !== 'o') return;
    let len = 1;
    while (s + len < chars.length && chars[s + len] === '.') len++;
    out.push([s, len, c === 'x' ? 1 : 0.7]);
  });
  return out;
}

export const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
export const MINOR = [0, 2, 3, 5, 7, 8, 10] as const;
/** Minor with a raised 7th, so the chord on 5 is major. */
export const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11] as const;
