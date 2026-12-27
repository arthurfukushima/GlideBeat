// Every sound of the game that isn't music, made from the same instruments.

import { drum, fm, SR, type Stereo, synth } from './dsp.ts';

export type Sfx =
  | 'tap' | 'flick' | 'slide' | 'end' | 'miss'
  | 'punch' | 'light' | 'heavy' | 'block' | 'dodge' | 'hurt' | 'ui' | 'back' | 'fever' | 'count' | 'go' | 'cheer' | 'star' | 'tick'
  // Powers of a boss battle.
  | 'zap' | 'burst' | 'shield' | 'beam' | 'launch' | 'dive' | 'crash' | 'shatter' | 'rise' | 'gone';

/** Air that rushes past: noise around a pitch that slides from `f0` to `f1` Hz. Loudest at `peak`, from 0 to 1. */
function rush(b: Stereo, t: number, seconds: number, f0: number, f1: number, gain: number, peak = 0.1, width = 0.7) {
  const n = Math.min(b.L.length - 1, Math.round((t + seconds) * SR));
  let [lowL, bandL, lowR, bandR] = [0, 0, 0, 0];
  for (let i = Math.round(t * SR); i < n; i++) {
    const u = (i / SR - t) / seconds;
    const f = 2 * Math.sin((Math.PI * Math.min(9000, f0 * (f1 / f0) ** u)) / SR);
    const env = (u < peak ? u / peak : ((1 - u) / (1 - peak)) ** 1.8) * gain;
    lowL += f * bandL;
    bandL += f * (Math.random() * 2 - 1 - lowL - width * bandL);
    lowR += f * bandR;
    bandR += f * (Math.random() * 2 - 1 - lowR - width * bandR);
    b.L[i] += bandL * env;
    b.R[i] += bandR * env;
  }
}
/** A tone that falls from `f0` to `f1` Hz and dies away: the weight of a blow. */
function drop(b: Stereo, t: number, seconds: number, f0: number, f1: number, gain: number) {
  const n = Math.min(b.L.length - 1, Math.round((t + seconds) * SR));
  let ph = 0;
  for (let i = Math.round(t * SR); i < n; i++) {
    const u = (i / SR - t) / seconds;
    ph += (f1 + (f0 - f1) * Math.exp(-u * 7)) / SR;
    const v = Math.sin(ph * Math.PI * 2) * (1 - u) ** 2 * gain * Math.min(1, u * seconds * 900);
    b.L[i] += v;
    b.R[i] += v;
  }
}
/** Splinters of glass, more and more seldom. */
function shards(b: Stereo, t: number, seconds: number, count: number, low: number, gain: number) {
  for (let i = 0; i < count; i++) {
    const at = t + seconds * Math.random() ** 2;
    fm(b, at, 0.01, low + Math.random() * 22, 0.4 + 0.6 * Math.random(), Math.random() * 1.6 - 0.8, { ratio: 2.76, index: 1.2, decay: 0.06 + 0.16 * Math.random(), gain });
  }
}
/** The sharp click that keeps every blow on the beat, whatever else is going on. */
const click = (b: Stereo, v = 1) => {
  drum(b, 'rim', 0, 0.85 * v);
  drum(b, 'clap', 0, 0.35 * v);
};

/** Only made for a boss battle: they take a while. */
export const POWERS: readonly Sfx[] = ['zap', 'burst', 'shield', 'beam', 'launch', 'dive', 'crash', 'shatter', 'rise', 'gone'];
/** Length of the ones that last longer than half a second. */
export const SECONDS: Partial<Record<Sfx, number>> = { cheer: 2.2, fever: 1.4, burst: 0.9, beam: 0.8, launch: 1.3, dive: 1.2, crash: 1.5, shatter: 1.7, rise: 1.7, gone: 1.6 };

export const SFX: Record<Sfx, (b: Stereo) => void> = {
  tap: (b) => { drum(b, 'clap', 0, 0.55); drum(b, 'rim', 0, 0.8); },
  flick: (b) => { drum(b, 'clap', 0, 0.5); drum(b, 'open', 0, 1); fm(b, 0, 0.05, 88, 0.5, 0, { ratio: 2, index: 1.2, decay: 0.09, gain: 0.3 }); },
  slide: (b) => fm(b, 0, 0.02, 91, 0.6, 0, { ratio: 2, index: 0.5, decay: 0.05, gain: 0.2 }),
  end: (b) => { drum(b, 'rim', 0, 0.7); fm(b, 0, 0.05, 84, 0.6, 0, { ratio: 3.5, index: 0.8, decay: 0.12, gain: 0.25 }); },
  miss: (b) => synth(b, 0, 0.09, 42, 0.8, 0, { wave: 'square', a: 0.002, d: 0.08, s: 0.2, r: 0.08, cutoff: 420, gain: 0.35 }),
  // Blows keep the sharp click of a tap, so the rhythm stays easy to hear, with some weight under it.
  punch: (b) => { drum(b, 'clap', 0, 0.5); drum(b, 'rim', 0, 0.75); drum(b, 'kick', 0, 0.4); },
  light: (b) => { drum(b, 'rim', 0, 0.55); drum(b, 'clap', 0, 0.25); },
  heavy: (b) => { drum(b, 'clap', 0, 0.6); drum(b, 'open', 0, 0.8); drum(b, 'kick', 0, 0.75); },
  // Forearm against fist: duller than a punch that lands. A dodge is mostly air. Both keep the click.
  block: (b) => { drum(b, 'rim', 0, 0.85); drum(b, 'tom', 0, 0.5, 45); fm(b, 0, 0.02, 50, 0.7, 0, { ratio: 2.7, index: 1.6, decay: 0.07, gain: 0.3 }); },
  dodge: (b) => { drum(b, 'rim', 0, 1); drum(b, 'clap', 0, 0.4); drum(b, 'shaker', 0, 1); drum(b, 'open', 0.012, 0.8); },
  hurt: (b) => { drum(b, 'snare', 0, 0.5); synth(b, 0, 0.12, 38, 0.9, 0, { wave: 'square', a: 0.002, d: 0.1, s: 0.2, r: 0.08, cutoff: 480, gain: 0.4 }); },
  ui: (b) => fm(b, 0, 0.02, 81, 0.8, 0, { ratio: 2, index: 0.7, decay: 0.07, gain: 0.3 }),
  back: (b) => fm(b, 0, 0.02, 72, 0.8, 0, { ratio: 2, index: 0.7, decay: 0.08, gain: 0.3 }),
  count: (b) => fm(b, 0, 0.05, 76, 0.9, 0, { ratio: 1, index: 0.8, decay: 0.12, gain: 0.35 }),
  go: (b) => [76, 83, 88].forEach((m) => fm(b, 0, 0.1, m, 0.7, 0, { ratio: 2, index: 0.8, decay: 0.25, gain: 0.22 })),
  star: (b) => [84, 91].forEach((m, i) => fm(b, i * 0.06, 0.05, m, 0.8, 0, { ratio: 3.5, index: 1, decay: 0.3, gain: 0.25 })),
  tick: (b) => fm(b, 0, 0.01, 96, 0.9, 0, { ratio: 1, index: 0.3, decay: 0.03, gain: 0.5 }),
  fever: (b) => {
    [72, 76, 79, 84, 88, 91].forEach((m, i) => fm(b, i * 0.045, 0.1, m, 0.7, (i % 2) - 0.5, { ratio: 2, index: 1.4, decay: 0.3, gain: 0.2 }));
    drum(b, 'crash', 0.24, 0.8);
  },
  cheer: (b) => {
    // Crowd-like wash made from many short noisy claps.
    for (let i = 0; i < 150; i++) drum(b, 'clap', 0.03 + Math.random() * 1.7, 0.08 + 0.12 * Math.random());
    drum(b, 'crash', 0, 0.9);
  },
  zap: (b) => { click(b); drop(b, 0, 0.13, 2100, 240, 0.32); rush(b, 0, 0.2, 5200, 900, 0.3, 0.03); },
  burst: (b) => { click(b, 0.8); drum(b, 'kick', 0, 0.45); drop(b, 0, 0.6, 130, 34, 0.38); rush(b, 0, 0.75, 1500, 110, 0.42, 0.03); },
  // A forearm would thud. A shield rings.
  shield: (b) => {
    click(b);
    drum(b, 'tom', 0, 0.35, 45);
    for (const [m, g] of [[74, 0.2], [81, 0.14], [88, 0.08]]) fm(b, 0, 0.02, m, 0.8, 0, { ratio: 1.41, index: 1.8, decay: 0.16, gain: g });
  },
  beam: (b) => { click(b); drop(b, 0, 0.7, 190, 58, 0.42); rush(b, 0, 0.8, 500, 2600, 0.42, 0.12, 0.5); synth(b, 0, 0.6, 33, 0.8, 0, { wave: 'saw', a: 0.02, d: 0.3, s: 0.5, r: 0.15, cutoff: 900, gain: 0.22 }); },
  launch: (b) => { drum(b, 'kick', 0, 0.8); drop(b, 0, 0.5, 170, 38, 0.55); rush(b, 0, 1.25, 260, 4200, 0.5, 0.25); },
  dive: (b) => rush(b, 0, 1.15, 4600, 190, 0.55, 0.55),
  crash: (b) => { drum(b, 'impact', 0, 0.5); drum(b, 'kick', 0, 0.55); drop(b, 0, 1, 110, 28, 0.4); rush(b, 0, 1.3, 900, 70, 0.5, 0.02); shards(b, 0.08, 0.9, 16, 52, 0.04); },
  shatter: (b) => { drum(b, 'crash', 0, 0.6); drop(b, 0, 0.8, 140, 30, 0.45); shards(b, 0, 1.4, 34, 84, 0.17); rush(b, 0, 0.9, 6000, 700, 0.3, 0.02); },
  rise: (b) => { drop(b, 0, 1.6, 46, 38, 0.6); rush(b, 0, 1.6, 90, 420, 0.8, 0.55, 0.5); drum(b, 'tom', 0, 0.6, 33); },
  gone: (b) => { rush(b, 0, 1.4, 800, 6500, 0.3, 0.3); shards(b, 0, 1.3, 24, 78, 0.12); },
};
