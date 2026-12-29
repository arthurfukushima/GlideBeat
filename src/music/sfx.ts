// Every sound of the game that isn't music, made from the same instruments.

import { drum, fm, SR, type Stereo } from './dsp.ts';

export type Sfx =
  | 'tap' | 'flick' | 'slide' | 'end' | 'miss'
  | 'punch' | 'light' | 'heavy' | 'block' | 'dodge' | 'hurt' | 'ui' | 'back' | 'fever' | 'count' | 'go' | 'cheer' | 'star' | 'tick'
  // The reward after a song, and the shop.
  | 'coin' | 'xp' | 'level' | 'buy'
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
/** A short, dull knock around a pitch in Hz: what every hit is made of. It eases in, so there is no click, and stays out of the treble,
 *  where the voices and cymbals of a song are. High enough for the speaker of a phone. */
function knock(b: Stereo, f: number, seconds: number, gain: number) {
  const n = Math.min(b.L.length, Math.round(seconds * SR));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = t / seconds;
    ph += (f * (1 + 0.45 * Math.exp(-t * 90))) / SR;
    const v = Math.sin(ph * Math.PI * 2) * (1 - u) ** 3 * gain * Math.sin(Math.min(1, t / 0.004) * (Math.PI / 2)) ** 2;
    b.L[i] += v;
    b.R[i] += v;
  }
}

/** Only made for a boss battle: they take a while. */
export const POWERS: readonly Sfx[] = ['zap', 'burst', 'shield', 'beam', 'launch', 'dive', 'crash', 'shatter', 'rise', 'gone'];
/** Length of the ones that last longer than half a second. */
export const SECONDS: Partial<Record<Sfx, number>> = { cheer: 2.2, fever: 1.4, level: 2, buy: 0.9, burst: 0.9, beam: 0.8, launch: 1.3, dive: 1.2, crash: 1.5, shatter: 1.7, rise: 1.7, gone: 1.6 };

export const SFX: Record<Sfx, (b: Stereo) => void> = {
  // Hits and misses are for the thumb, not for the ear: the music has the stage. They stay 15 dB and more below it.
  tap: (b) => knock(b, 520, 0.09, 0.16),
  flick: (b) => { knock(b, 640, 0.1, 0.13); knock(b, 960, 0.07, 0.04); },
  slide: (b) => knock(b, 700, 0.05, 0.08),
  end: (b) => knock(b, 440, 0.12, 0.17),
  miss: (b) => knock(b, 130, 0.14, 0.2),
  // Blows have some weight under the knock.
  punch: (b) => { knock(b, 430, 0.09, 0.14); knock(b, 120, 0.12, 0.1); },
  light: (b) => knock(b, 560, 0.06, 0.1),
  heavy: (b) => { knock(b, 340, 0.12, 0.14); knock(b, 95, 0.18, 0.1); },
  // Forearm against fist: duller than a punch that lands. A dodge is mostly air.
  block: (b) => { knock(b, 290, 0.09, 0.17); knock(b, 610, 0.05, 0.04); },
  dodge: (b) => { knock(b, 600, 0.07, 0.09); rush(b, 0, 0.16, 1400, 500, 0.03, 0.2); },
  hurt: (b) => { knock(b, 150, 0.16, 0.14); knock(b, 85, 0.2, 0.07); },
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
  coin: (b) => [95, 100].forEach((m, i) => fm(b, i * 0.05, 0.03, m, 0.7, 0, { ratio: 3, index: 0.5, decay: 0.12 + i * 0.1, gain: 0.13 })),
  xp: (b) => fm(b, 0, 0.03, 79, 0.7, 0, { ratio: 2, index: 1, decay: 0.12, gain: 0.2 }),
  // Up a chord, and then the whole of it.
  level: (b) => {
    [60, 64, 67, 72].forEach((m, i) => fm(b, i * 0.09, 0.08, m, 0.8, 0, { ratio: 2, index: 1.6, decay: 0.25, gain: 0.24 }));
    for (const [i, m] of [60, 67, 72, 76, 79, 84].entries()) fm(b, 0.38, 0.5, m, 0.8, (i % 2) * 0.8 - 0.4, { ratio: 2, index: 1.4, decay: 1.1, gain: 0.15 });
    drum(b, 'crash', 0.38, 0.5);
    drum(b, 'kick', 0.38, 0.6);
  },
  buy: (b) => {
    [95, 100].forEach((m, i) => fm(b, i * 0.06, 0.03, m, 0.7, 0, { ratio: 3, index: 0.5, decay: 0.2, gain: 0.15 }));
    [72, 76, 79, 84].forEach((m, i) => fm(b, 0.12 + i * 0.06, 0.1, m, 0.7, i * 0.3 - 0.45, { ratio: 2, index: 1, decay: 0.4, gain: 0.16 }));
  },
  // Spells come on the beat as well, so they are as soft as blows, only longer.
  zap: (b) => { knock(b, 520, 0.09, 0.1); drop(b, 0, 0.16, 900, 240, 0.07); rush(b, 0, 0.2, 1500, 500, 0.05, 0.1); },
  burst: (b) => { knock(b, 380, 0.1, 0.1); drop(b, 0, 0.5, 130, 45, 0.1); rush(b, 0, 0.5, 900, 110, 0.09, 0.05); },
  // A forearm would thud. A shield rings.
  shield: (b) => {
    knock(b, 290, 0.09, 0.12);
    for (const [m, g] of [[62, 0.05], [69, 0.03]]) fm(b, 0, 0.02, m, 0.8, 0, { ratio: 1.41, index: 0.7, decay: 0.16, gain: g });
  },
  beam: (b) => { knock(b, 380, 0.1, 0.08); drop(b, 0, 0.6, 190, 70, 0.09); rush(b, 0, 0.7, 400, 1100, 0.07, 0.15, 0.5); },
  launch: (b) => { drum(b, 'kick', 0, 0.8); drop(b, 0, 0.5, 170, 38, 0.55); rush(b, 0, 1.25, 260, 4200, 0.5, 0.25); },
  dive: (b) => rush(b, 0, 1.15, 4600, 190, 0.55, 0.55),
  crash: (b) => { drum(b, 'impact', 0, 0.5); drum(b, 'kick', 0, 0.55); drop(b, 0, 1, 110, 28, 0.4); rush(b, 0, 1.3, 900, 70, 0.5, 0.02); shards(b, 0.08, 0.9, 16, 52, 0.04); },
  shatter: (b) => { drum(b, 'crash', 0, 0.6); drop(b, 0, 0.8, 140, 30, 0.45); shards(b, 0, 1.4, 34, 84, 0.17); rush(b, 0, 0.9, 6000, 700, 0.3, 0.02); },
  rise: (b) => { drop(b, 0, 1.6, 46, 38, 0.6); rush(b, 0, 1.6, 90, 420, 0.8, 0.55, 0.5); drum(b, 'tom', 0, 0.6, 33); },
  gone: (b) => { rush(b, 0, 1.4, 800, 6500, 0.3, 0.3); shards(b, 0, 1.3, 24, 78, 0.12); },
};
