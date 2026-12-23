// Renders songs to public/songs/<id>/audio.flac and writes their beat maps to chart.json
// (one thumb) and duo.json (two hands).
//   node scripts/render-songs.ts [--charts-only] [song-id ...]
// Recorded songs are cut from music/<id>/ instead; run scripts/import-song.ts on them first.
// Each song renders in its own process, so the total time is that of the slowest one.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { duoTutorialChart, generateDuoChart, TUTORIAL_RULES } from '../src/charts/duo.ts';
import { generateChart, tutorialChart } from '../src/charts/generate.ts';
import { type Chart, DIFFICULTIES, type DuoFile, type SongFile } from '../src/charts/types.ts';
import { validateChart, validateDuo } from '../src/charts/validate.ts';
import { SR, type Stereo } from '../src/music/dsp.ts';
import { limit, renderMix } from '../src/music/render.ts';
import { ALL_SONGS, type RecordedSong, type SongDef } from '../src/songs/index.ts';
import { decode } from './analyse.ts';
import { musicDir, readAnalysis, songCues } from './cues.ts';

const TARGET_LUFS = -12;
const outDir = fileURLToPath(new URL('../public/songs/', import.meta.url));
const args = process.argv.slice(2);
const chartsOnly = args.includes('--charts-only');
const ids = args.filter((a) => !a.startsWith('--'));
const songs = ids.length ? ALL_SONGS.filter((s) => ids.includes(s.id)) : ALL_SONGS;

/** Seconds rendered past the last bar, so that reverb and delay can ring out. */
const TAIL = 3;
const barsLength = (s: SongDef) => ((s.bars * 4) * 60) / s.bpm;
const songLength = (s: SongDef) => barsLength(s) + (s.loop ? 0 : TAIL);

/** Adds what rings out past the end back onto the start, so the file repeats without a seam. */
function wrapTail(mix: Stereo, length: number): Stereo {
  for (let i = length; i < mix.L.length; i++) {
    mix.L[i - length] += mix.L[i];
    mix.R[i - length] += mix.R[i];
  }
  return { L: mix.L.slice(0, length), R: mix.R.slice(0, length) };
}

/** Limits a loop between two copies of itself, so the limiter's gain also matches across the seam. */
function limitLoop(bus: Stereo, gain: number): Stereo {
  const n = bus.L.length;
  const three = (x: Float32Array) => {
    const out = new Float32Array(n * 3);
    for (let i = 0; i < 3; i++) out.set(x, n * i);
    return out;
  };
  const wide = { L: three(bus.L), R: three(bus.R) };
  limit(wide, gain);
  return { L: wide.L.slice(n, n * 2), R: wide.R.slice(n, n * 2) };
}

/** The part of the recording used in the game, starting on a bar line and fading out over the tail. */
function cutRecording(song: RecordedSong): Stereo {
  const a = readAnalysis(song.id);
  const src = decode(musicDir(song.id) + a.mix);
  const from = Math.round(a.start * SR);
  const body = Math.round(barsLength(song) * SR);
  const n = Math.ceil(songLength(song) * SR);
  const cut = (x: Float32Array) => Float32Array.from({ length: n }, (_, i) => {
    const fadeIn = from > 0 ? Math.min(1, i / (SR * 0.004)) : 1;
    const fadeOut = i < body ? 1 : (1 - (i - body) / (n - body)) ** 2;
    return (x[from + i] ?? 0) * fadeIn * fadeOut;
  });
  return { L: cut(src.L), R: cut(src.R) };
}

function writeCharts(song: SongDef) {
  mkdirSync(outDir + song.id, { recursive: true });
  if (song.loop) return;
  const file: SongFile = { id: song.id, bpm: song.bpm, length: songLength(song), sections: song.sections, charts: {} };
  const duo: DuoFile = { id: song.id, charts: {} };
  const cues = songCues(song);
  const report = (what: string, chart: Chart, problems: string[]) => {
    const n = (t: string) => chart.notes.filter((x) => x.type === t).length;
    const pairs = chart.notes.filter((x, i) => chart.notes[i + 1]?.t === x.t).length;
    console.log(`${song.id.padEnd(17)} ${what.padEnd(10)} ${String(chart.notes.length).padStart(3)} notes  tap ${n('tap')}  slider ${n('slider')}  flick ${n('flick')}${chart.hands ? `  pairs ${pairs}` : ''}  problems ${problems.length}`);
    for (const p of problems.slice(0, 5)) console.log(`   ! ${p}`);
  };
  for (const d of song.tutorial ? (['easy'] as const) : DIFFICULTIES) {
    const chart = song.tutorial ? tutorialChart(song) : generateChart(song, cues, d);
    file.charts[d] = chart;
    report(d, chart, validateChart(chart));
    const two = song.tutorial ? duoTutorialChart(song) : generateDuoChart(song, cues, d);
    duo.charts[d] = two;
    report(`${d} duo`, two, validateDuo(two, song.tutorial ? TUTORIAL_RULES : undefined));
  }
  writeFileSync(`${outDir}${song.id}/chart.json`, JSON.stringify(file));
  writeFileSync(`${outDir}${song.id}/duo.json`, JSON.stringify(duo));
}

function wav(bus: Stereo) {
  const n = bus.L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const dither = (Math.random() - Math.random()) / 32768;
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((bus.L[i] + dither) * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((bus.R[i] + dither) * 32767))), 46 + i * 4);
  }
  return buf;
}

function loudness(file: string) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  if (r.error) throw new Error('ffmpeg is needed to render songs and was not found on PATH');
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(s)?.[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(s)?.[1]) };
}

function renderAudio(song: SongDef) {
  const t0 = performance.now();
  let mix = song.recorded ? cutRecording(song) : renderMix(song.compose(), { bpm: song.bpm, length: barsLength(song) + TAIL, pumpDepth: song.pumpDepth });
  if (song.loop) mix = wrapTail(mix, Math.round(barsLength(song) * SR));
  const n = mix.L.length;
  if (!song.loop && !song.recorded) {
    for (let i = 0; i < SR * 0.8; i++) {
      const g = (i / (SR * 0.8)) ** 1.5;
      mix.L[n - 1 - i] *= g;
      mix.R[n - 1 - i] *= g;
    }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += mix.L[i] ** 2 + mix.R[i] ** 2;
  // First guess from RMS, then correct once using a real loudness measurement.
  let gain = 0.2 / Math.sqrt(sum / (2 * n));
  const base = `${outDir}${song.id}/audio`;
  let m = { lufs: 0, peak: 0 };
  let out = mix;
  for (let pass = 0; pass < 3; pass++) {
    if (song.loop) out = limitLoop(mix, gain);
    else {
      out = { L: mix.L.slice(), R: mix.R.slice() };
      limit(out, gain);
    }
    writeFileSync(`${base}.wav`, wav(out));
    m = loudness(`${base}.wav`);
    if (Math.abs(m.lufs - TARGET_LUFS) < 0.3) break;
    gain *= 10 ** ((TARGET_LUFS - m.lufs) / 20);
  }
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', `${base}.wav`, '-compression_level', '8', `${base}.flac`], { stdio: 'inherit' });
  unlinkSync(`${base}.wav`);
  console.log(`${song.id.padEnd(13)} audio  ${songLength(song).toFixed(1)}s  ${m.lufs} LUFS  peak ${m.peak} dBFS  rendered in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}

if (chartsOnly || songs.length === 1) {
  for (const s of songs) {
    writeCharts(s);
    if (!chartsOnly) renderAudio(s);
  }
} else {
  const codes = await Promise.all(songs.map((s) => new Promise<number>((done) => {
    spawn(process.execPath, [fileURLToPath(import.meta.url), s.id], { stdio: 'inherit' }).on('exit', (c) => done(c ?? 1));
  })));
  process.exitCode = Math.max(...codes);
}
