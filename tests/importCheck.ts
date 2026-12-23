// Checks the song importer against songs whose tempo, bar lines and notes are known exactly.
// Used by the import-*.test.ts files: one per song, so that they run in parallel.

import { beforeAll, describe, expect, it } from 'vitest';
import { findCues, findGrid, mono } from '../scripts/analyse.ts';
import { makeBus, mixInto, SR } from '../src/music/dsp.ts';
import { renderMix } from '../src/music/render.ts';
import type { ComposedSong } from '../src/songs/types.ts';

const LEAD_IN = 1.234;
const BARS = 24;

export const checkImport = (song: ComposedSong) => describe(`importing ${song.id}`, () => {
  const score = song.compose();
  const length = (BARS * 240) / song.bpm;
  const render = (part: Partial<typeof score>) => {
    const bus = makeBus(length + LEAD_IN);
    const out = renderMix(Object.assign(song.compose(), part), { bpm: song.bpm, length, pumpDepth: 0 });
    const n = Math.round(LEAD_IN * SR);
    const late = makeBus(length + LEAD_IN);
    late.L.set(out.L.subarray(0, late.L.length - n), n);
    late.R.set(out.R.subarray(0, late.R.length - n), n);
    mixInto(bus, late, 0.4);
    return mono(bus);
  };
  let drums: Float32Array, vocals: Float32Array, mix: Float32Array;
  beforeAll(() => {
    drums = render({ notes: [] });
    vocals = render({ notes: score.notes.filter((n) => n.inst === 'vox'), drums: [] });
    mix = render({});
  }, 120_000);
  const bar = 240 / song.bpm;

  it.each(['with stems', 'from the mix alone'])('finds tempo and bar lines %s', (what) => {
    const g = findGrid(what === 'with stems' ? drums : mix, mix, Math.round(song.bpm * 1.02));
    const late = ((((g.start - LEAD_IN) % bar) + bar * 1.5) % bar) - bar / 2;
    console.log(`${song.id} ${what}: ${g.bpm} BPM, bar line ${(late * 1000).toFixed(1)} ms, drift ${g.drift.toFixed(1)}, fit ${g.fit.toFixed(2)}, swing ${g.swing.toFixed(2)}, downbeat ${g.downbeat.map((v) => v.toFixed(1))}`);
    expect(Math.abs(g.bpm - song.bpm)).toBeLessThan(0.05);
    expect(Math.abs(late)).toBeLessThan(0.01);
    expect(g.drift).toBeLessThan(20);
    expect(g.fit).toBeGreaterThan(0.75);
  }, 60_000);

  it('finds the sung notes', () => {
    const sung = score.notes.filter((n) => n.inst === 'vox' && n.beat < BARS * 4 - 1).map((n) => Math.round(n.beat * 4));
    const cues = findCues({ mix, vocals, drums }, { bpm: song.bpm, start: LEAD_IN, bars: BARS, swing: score.swing });
    const found = new Set(cues.filter((c) => c.midi === 60).map((c) => Math.round(c.beat * 4)));
    const hit = sung.filter((k) => found.has(k)).length;
    const wrong = [...found].filter((k) => !sung.includes(k)).length;
    console.log(`${song.id}: ${hit}/${sung.length} sung notes found, ${wrong} extra`);
    if (!sung.length) return;
    expect(hit / sung.length).toBeGreaterThan(0.85);
    expect(wrong / found.size).toBeLessThan(0.15);
  }, 60_000);
});
