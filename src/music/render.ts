// Turns a Score into a stereo mix.

import { drum, fm, limit, makeBus, mixInto, type Patch, pingPong, pump, reverb, type Stereo, synth, vox } from './dsp.ts';
import type { Score } from './score.ts';

type BusName = 'bass' | 'music' | 'lead';

interface Instrument {
  bus: BusName;
  rev: number;
  dly: number;
  pan?: number;
  patch?: Patch;
  bell?: { ratio: number; index: number; decay: number; gain: number };
  vox?: number;
}

const INSTRUMENTS: Record<string, Instrument> = {
  // ---- basses
  popBass: { bus: 'bass', rev: 0, dly: 0, patch: { wave: 'square', voices: 1, sub: 0.75, a: 0.003, d: 0.14, s: 0.55, r: 0.05, cutoff: 420, env: 2.1, envDecay: 0.09, res: 0.2, gain: 0.3, drive: 0.25 } },
  houseBass: { bus: 'bass', rev: 0, dly: 0, patch: { wave: 'saw', voices: 2, detune: 10, sub: 0.9, a: 0.003, d: 0.12, s: 0.6, r: 0.04, cutoff: 360, env: 2.4, envDecay: 0.11, res: 0.35, gain: 0.32, drive: 0.4 } },
  reese: { bus: 'bass', rev: 0.02, dly: 0, patch: { wave: 'saw', voices: 3, detune: 34, spread: 0.35, sub: 0.95, a: 0.006, d: 0.3, s: 0.85, r: 0.06, cutoff: 520, env: 0.6, envDecay: 0.3, res: 0.3, gain: 0.3, drive: 0.5, lfoRate: 1.42, lfoDepth: 0.7 } },
  subBass: { bus: 'bass', rev: 0, dly: 0, patch: { wave: 'sine', voices: 1, a: 0.01, d: 0.6, s: 0.8, r: 0.12, cutoff: 900, gain: 0.36, drive: 0.15 } },
  slapBass: { bus: 'bass', rev: 0, dly: 0, patch: { wave: 'saw', voices: 1, sub: 0.7, a: 0.002, d: 0.16, s: 0.4, r: 0.04, cutoff: 420, env: 3, envDecay: 0.06, res: 0.35, gain: 0.32, drive: 0.3 } },
  deepBass: { bus: 'bass', rev: 0, dly: 0, patch: { wave: 'tri', voices: 1, a: 0.004, d: 0.4, s: 0.7, r: 0.08, cutoff: 520, env: 1.2, envDecay: 0.07, gain: 0.42, drive: 0.35 } },
  // ---- chords
  superSaw: { bus: 'music', rev: 0.24, dly: 0.05, patch: { wave: 'saw', voices: 7, detune: 44, spread: 1, a: 0.004, d: 0.35, s: 0.72, r: 0.12, cutoff: 5200, env: 1.1, envDecay: 0.22, res: 0.1, gain: 0.115 } },
  stab: { bus: 'music', rev: 0.3, dly: 0.12, patch: { wave: 'saw', voices: 5, detune: 26, spread: 0.8, a: 0.002, d: 0.11, s: 0.18, r: 0.1, cutoff: 2000, env: 2.1, envDecay: 0.1, res: 0.25, gain: 0.19 } },
  pad: { bus: 'music', rev: 0.5, dly: 0, patch: { wave: 'saw', voices: 5, detune: 30, spread: 1, a: 0.35, d: 1, s: 0.85, r: 0.6, cutoff: 1700, env: 0.6, envDecay: 1.2, res: 0.05, gain: 0.095 } },
  keys: { bus: 'music', rev: 0.22, dly: 0.08, patch: { wave: 'tri', voices: 3, detune: 9, spread: 0.6, a: 0.003, d: 0.4, s: 0.3, r: 0.16, cutoff: 2600, env: 1.2, envDecay: 0.16, gain: 0.17 } },
  organ: { bus: 'music', rev: 0.2, dly: 0.1, patch: { wave: 'square', voices: 2, detune: 8, spread: 0.5, sub: 0.5, a: 0.002, d: 0.12, s: 0.5, r: 0.05, cutoff: 2400, env: 0.9, envDecay: 0.06, gain: 0.12 } },
  piano: { bus: 'music', rev: 0.24, dly: 0.06, bell: { ratio: 1, index: 2.1, decay: 0.38, gain: 0.13 } },
  strings: { bus: 'music', rev: 0.4, dly: 0.06, patch: { wave: 'saw', voices: 5, detune: 24, spread: 0.9, a: 0.05, d: 0.6, s: 0.8, r: 0.2, cutoff: 3400, env: 0.4, envDecay: 0.3, gain: 0.1, vibrato: 9 } },
  orchHit: { bus: 'music', rev: 0.36, dly: 0.06, patch: { wave: 'saw', voices: 7, detune: 30, spread: 1, sub: 0.5, a: 0.002, d: 0.12, s: 0.2, r: 0.14, cutoff: 3600, env: 1.2, envDecay: 0.09, gain: 0.15 } },
  brass: { bus: 'music', rev: 0.24, dly: 0.1, patch: { wave: 'saw', voices: 3, detune: 14, spread: 0.5, a: 0.018, d: 0.25, s: 0.65, r: 0.07, cutoff: 1500, env: 1.7, envDecay: 0.16, res: 0.1, gain: 0.16, vibrato: 8, scoop: -0.7 } },
  // ---- plucks and arps
  guitar: { bus: 'music', rev: 0.28, dly: 0.14, pan: -0.12, patch: { wave: 'saw', voices: 2, detune: 7, spread: 0.3, a: 0.002, d: 0.24, s: 0, r: 0.12, cutoff: 850, env: 2.3, envDecay: 0.1, res: 0.1, gain: 0.3 } },
  chop: { bus: 'music', rev: 0.14, dly: 0.08, pan: 0.3, patch: { wave: 'square', voices: 2, detune: 8, spread: 0.3, a: 0.002, d: 0.05, s: 0.04, r: 0.03, cutoff: 3000, env: 1, envDecay: 0.05, res: 0.35, gain: 0.13 } },
  pluck: { bus: 'music', rev: 0.26, dly: 0.34, patch: { wave: 'saw', voices: 3, detune: 14, spread: 0.7, a: 0.002, d: 0.1, s: 0.05, r: 0.08, cutoff: 1500, env: 2.7, envDecay: 0.08, res: 0.3, gain: 0.26 } },
  chip: { bus: 'music', rev: 0.12, dly: 0.3, pan: 0.25, patch: { wave: 'square', voices: 1, a: 0.002, d: 0.07, s: 0.1, r: 0.05, cutoff: 5200, gain: 0.07 } },
  // ---- leads
  popLead: { bus: 'lead', rev: 0.2, dly: 0.2, patch: { wave: 'square', voices: 3, detune: 16, spread: 0.5, a: 0.004, d: 0.25, s: 0.62, r: 0.09, cutoff: 3600, env: 1, envDecay: 0.12, res: 0.12, gain: 0.17, vibrato: 16, scoop: -1.2 } },
  houseLead: { bus: 'lead', rev: 0.24, dly: 0.24, patch: { wave: 'saw', voices: 5, detune: 28, spread: 0.7, a: 0.003, d: 0.22, s: 0.6, r: 0.09, cutoff: 4300, env: 1.2, envDecay: 0.14, res: 0.18, gain: 0.19, vibrato: 10 } },
  hyperLead: { bus: 'lead', rev: 0.22, dly: 0.22, patch: { wave: 'saw', voices: 5, detune: 34, spread: 0.8, a: 0.003, d: 0.3, s: 0.7, r: 0.08, cutoff: 5200, env: 0.9, envDecay: 0.14, res: 0.15, gain: 0.19, vibrato: 18, scoop: -2 } },
  bell: { bus: 'lead', rev: 0.4, dly: 0.3, pan: -0.15, bell: { ratio: 3.51, index: 1.7, decay: 0.42, gain: 0.2 } },
  glass: { bus: 'music', rev: 0.4, dly: 0.35, pan: 0.2, bell: { ratio: 2.005, index: 1.1, decay: 0.24, gain: 0.12 } },
  vox: { bus: 'lead', rev: 0.28, dly: 0.22, vox: 0.2 },
};

export interface RenderInfo {
  bpm: number;
  /** Song length in seconds, including the tail. */
  length: number;
  /** How hard the music ducks under each kick, 0 to 1. */
  pumpDepth: number;
}

export function renderMix(score: Score, info: RenderInfo): Stereo {
  const spb = 60 / info.bpm;
  const buses: Record<BusName | 'drums' | 'rev' | 'dly' | 'fx', Stereo> = {
    bass: makeBus(info.length), music: makeBus(info.length), lead: makeBus(info.length),
    drums: makeBus(info.length), rev: makeBus(info.length), dly: makeBus(info.length), fx: makeBus(info.length),
  };

  // Each instrument is rendered to its own scratch bus so its effect sends can be tapped.
  const byInst = Map.groupBy(score.notes, (n) => n.inst);
  for (const [name, notes] of byInst) {
    const ins = INSTRUMENTS[name];
    if (!ins) throw new Error(`Unknown instrument "${name}"`);
    const tmp = makeBus(info.length);
    for (const n of notes) {
      const t = n.beat * spb;
      const dur = n.dur * spb;
      if (ins.patch) synth(tmp, t, dur, n.midi, n.vel, ins.pan ?? 0, ins.patch);
      else if (ins.bell) fm(tmp, t, dur, n.midi, n.vel, ins.pan ?? 0, ins.bell);
      else if (ins.vox) vox(tmp, t, dur, n.midi, n.vel, ins.pan ?? 0, n.vowel ?? 'ah', ins.vox);
    }
    mixInto(buses[ins.bus], tmp, 1);
    if (ins.rev) mixInto(buses.rev, tmp, ins.rev);
    if (ins.dly) mixInto(buses.dly, tmp, ins.dly);
  }

  for (const d of score.drums) {
    const dry = d.name !== 'crash' && d.name !== 'riser' && d.name !== 'reverse';
    drum(dry ? buses.drums : buses.fx, d.name, d.beat * spb, d.vel, d.param);
    if (d.name === 'clap' || d.name === 'snare') drum(buses.rev, d.name, d.beat * spb, d.vel * 0.22);
  }

  const kicks = score.drums.filter((d) => d.name === 'kick' && d.vel > 0.5).map((d) => d.beat * spb).sort((a, b) => a - b);
  const wet = makeBus(info.length);
  pingPong(buses.dly, wet, spb * 0.75, 0.42, 0.55);
  mixInto(buses.rev, wet, 0.25);
  reverb(buses.rev, wet);

  const recover = Math.min(0.3, spb * 0.72);
  pump(buses.bass, kicks, Math.min(0.85, info.pumpDepth + 0.25), recover * 0.8);
  pump(buses.music, kicks, info.pumpDepth, recover);
  pump(buses.lead, kicks, info.pumpDepth * 0.35, recover);
  pump(wet, kicks, info.pumpDepth * 0.7, recover);

  const mix = makeBus(info.length);
  mixInto(mix, buses.drums, 0.74);
  mixInto(mix, buses.fx, 0.55);
  mixInto(mix, buses.bass, 0.58);
  mixInto(mix, buses.music, 1.25);
  mixInto(mix, buses.lead, 1.35);
  mixInto(mix, wet, 0.95);

  // Remove sub-rumble, add a little top-end air.
  for (const ch of [mix.L, mix.R]) {
    let lo = 0, lp = 0;
    for (let i = 0; i < ch.length; i++) {
      lo += (ch[i] - lo) * 0.0032;
      const x = ch[i] - lo;
      lp += (x - lp) * 0.24;
      ch[i] = x + (x - lp) * 0.95;
    }
  }
  return mix;
}

export { limit };
