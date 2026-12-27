// Checks the rendered files: length, headroom, loudness and beat alignment. Needs ffmpeg.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { drumHits } from '../scripts/analyse.ts';
import { ALL_SONGS } from '../src/songs/index.ts';

const file = (id: string) => fileURLToPath(new URL(`../public/songs/${id}/audio.flac`, import.meta.url));
const hasFfmpeg = !spawnSync('ffmpeg', ['-version']).error;
const SR = 44100;

describe.skipIf(!hasFfmpeg).concurrent.each(ALL_SONGS.map((s) => [s.id, s] as const))('%s', (id, song) => {
  it('exists, has headroom and lands on the beat', () => {
    expect(existsSync(file(id))).toBe(true);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file(id), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
    const st = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
    const x = new Float32Array(st.length / 2);
    for (let i = 0; i < x.length; i++) x[i] = (st[i * 2] + st[i * 2 + 1]) / 2;
    // Loops end on the last bar line; other songs ring out for 3 s more.
    expect(x.length / SR).toBeCloseTo((song.bars * 240) / song.bpm + (song.loop ? 0 : 3), 1);
    let peak = 0;
    for (const v of st) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.4);
    expect(peak).toBeLessThan(0.99);

    if (song.recorded) {
      // No score to compare with: drum hits heard in the finished file have to sit on the 8th notes.
      const step = 30 / song.bpm;
      const off = drumHits(x).hits.map((h) => (h.t - Math.round(h.t / step) * step) * 1000).filter((d) => Math.abs(d) < 40).sort((a, b) => a - b);
      console.log(`${id}: peak ${peak.toFixed(2)}, ${off.length} drum hits, median offset ${off[off.length >> 1].toFixed(1)} ms`);
      expect(off.length).toBeGreaterThan(50);
      expect(Math.abs(off[off.length >> 1])).toBeLessThan(12);
      return;
    }

    // The kick click is a sudden jump in level; find it near each strong kick.
    const spb = 60 / song.bpm;
    const errors: number[] = [];
    for (const k of song.compose().drums.filter((d) => d.name === 'kick' && d.vel > 0.9 && d.beat % 4 === 0 && d.beat > 0)) {
      const c = Math.round(k.beat * spb * SR);
      let best = 0, at = 0;
      for (let i = c - 1300; i < c + 1300; i += 8) {
        let a = 0, b = 0;
        for (let j = 0; j < 90; j++) {
          a += (x[i - j] - x[i - j - 1]) ** 2;
          b += (x[i + j] - x[i + j - 1]) ** 2;
        }
        const jump = b / (a + 0.02);
        if (jump > best) {
          best = jump;
          at = i;
        }
      }
      errors.push(((at - c) / SR) * 1000);
    }
    errors.sort((a, b) => a - b);
    console.log(`${id}: peak ${peak.toFixed(2)}, kick offset ms (min/median/max) ${errors[0].toFixed(1)} / ${errors[errors.length >> 1].toFixed(1)} / ${errors.at(-1)!.toFixed(1)}`);
    expect(errors.length).toBeGreaterThan(5);
    expect(Math.abs(errors[errors.length >> 1])).toBeLessThan(4);
    // All songs share one clock here, so the limit covers the whole list.
  }, 60_000);
});
