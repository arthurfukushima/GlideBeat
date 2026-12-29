// Records the game playing itself, as an MP4 with sound.   npm run record -- last-bell --mode boss --diff normal
// Options:
//   <song>              id from src/songs (gold-shoes)
//   --mode              dance, street or boss (street)
//   --diff              easy, normal or hard (hard)
//   --from <seconds>    where in the song to start (0)
//   --seconds <n>       how much to record (the whole song and its results)
//   --fps <n>           (60)
//   --root <folder>     another copy of the project to record, such as a worktree
//   --out <file>        (recordings/<song>-<mode>-<diff>.mp4)
//
// Nothing here runs live. The page gets a clock that only moves when told to: one frame of the game is drawn, its
// sound is rendered, a picture is taken, and so on. So no frame is ever dropped and sound and picture always match,
// however busy the computer is. It only takes longer. Needs ffmpeg.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import type { SongDef } from '../src/songs/index.ts';

const RATE = 44100;
/** Phone-shaped. The canvases are never drawn at more than two pixels per point, so this is as sharp as they get. */
const SIZE = { width: 540, height: 960 }, SCALE = 2;
/** Seconds of the results at the end. */
const RESULTS = 4;
/** Seconds of sound set aside for loading before a song, and for its end. */
const SPARE = 120;

interface Status { screen: string; time: number; misses: number; accuracy: number }
interface Recorder {
  /** Loads at normal speed until the song starts. */
  load(): Promise<void>;
  /** Moves the clock forward and draws one frame. */
  step(ms: number): Promise<Status>;
  /** The sound since `load`, as 16-bit stereo in base64. */
  sound(seconds: number): Promise<string>;
}
declare global {
  interface Window { __rec: Recorder }
}

// ---------------------------------------------------------------- options

const fail = (text: string): never => {
  console.error(text);
  process.exit(1);
};

const options = {
  mode: { type: 'string', default: 'street' }, diff: { type: 'string', default: 'hard' }, from: { type: 'string', default: '0' }, seconds: { type: 'string' },
  fps: { type: 'string', default: '60' }, root: { type: 'string', default: resolve(import.meta.dirname, '..') }, out: { type: 'string' },
} as const;
const { values: o, positionals } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options });
  } catch (e) {
    return fail((e as Error).message);
  }
})();
const oneOf = (what: string, v: string, all: readonly string[]) => all.includes(v) || fail(`Unknown ${what} "${v}". Choose from: ${all.join(', ')}`);
const number = (what: string, v: string, min: number) => (Number(v) >= min ? Number(v) : fail(`--${what} has to be a number from ${min}`));

const root = resolve(o.root);
if (!existsSync(join(root, 'src/songs/index.ts'))) fail(`No copy of the game in ${root}`);
const { SONGS, TUTORIAL } = (await import(pathToFileURL(join(root, 'src/songs/index.ts')).href)) as { SONGS: SongDef[]; TUTORIAL: SongDef };
const songs = [...SONGS, TUTORIAL];
const id = positionals[0] ?? 'gold-shoes';
oneOf('song', id, songs.map((s) => s.id));
oneOf('mode', o.mode, ['dance', 'street', 'boss']);
oneOf('difficulty', o.diff, ['easy', 'normal', 'hard']);
const song = songs.find((s) => s.id === id)!;
if (song.tutorial) o.diff = 'easy';
const fps = number('fps', o.fps, 1), from = number('from', o.from, 0);
const limit = o.seconds === undefined ? Infinity : number('seconds', o.seconds, 0.1);
const length = (song.bars * 240) / song.bpm;
if (from >= length) fail(`${song.title} is only ${Math.floor(length)} seconds long`);
const out = resolve(o.out ?? join(import.meta.dirname, '../recordings', `${id}-${o.mode}-${o.diff}.mp4`));

// ---------------------------------------------------------------- in the page

/** Runs before the game does, and replaces everything it could tell the time by. */
function takeOver({ rate, seconds }: { rate: number; seconds: number }) {
  let now = 0;
  const real = { now: performance.now.bind(performance), wait: window.setTimeout.bind(window) };
  const epoch = Date.now();

  // Timers and frames.
  let ids = 0;
  const timers = new Map<number, { at: number; every: number; run: () => void }>();
  let frames = new Map<number, FrameRequestCallback>();
  const timer = (repeat: boolean) => (run: (...a: unknown[]) => void, ms = 0, ...args: unknown[]) => {
    const every = Math.max(1, Number(ms) || 0);
    timers.set(++ids, { at: now + every, every: repeat ? every : 0, run: () => run(...args) });
    return ids;
  };
  const clear = (id?: number) => void timers.delete(id!);
  Object.assign(window, {
    setTimeout: timer(false), setInterval: timer(true), clearTimeout: clear, clearInterval: clear,
    requestAnimationFrame: (f: FrameRequestCallback) => (frames.set(++ids, f), ids),
    cancelAnimationFrame: (id: number) => void frames.delete(id),
  });
  performance.now = () => now;
  Date.now = () => epoch + now;
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now });

  // The same sparks and confetti every time.
  let seed = 1;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };

  // Sound that is rendered piece by piece, up to the current frame. The game takes it for a normal AudioContext.
  const BLOCK = 128;
  let sound: Sound | null = null;
  class Sound extends OfflineAudioContext {
    readonly zero = now;
    private block = 0;
    private readonly waiting: Promise<void>;
    private readonly done: Promise<AudioBuffer>;
    constructor() {
      super(2, rate * seconds, rate);
      this.waiting = super.suspend(0);
      this.done = super.startRendering();
      sound = this;
    }
    override get currentTime() {
      return (now - this.zero) / 1000;
    }
    override get state(): AudioContextState {
      return 'running';
    }
    override async resume() {}
    async renderTo(ms: number) {
      await this.waiting;
      const block = Math.ceil((((ms - this.zero) / 1000) * rate) / BLOCK);
      if (block <= this.block) return;
      if (block * BLOCK >= this.length) throw new Error('The recording is longer than the sound set aside for it');
      this.block = block;
      // Half a sample more, so that rounding never ends up one block early.
      const there = super.suspend((block * BLOCK + 0.5) / rate);
      void super.resume();
      await there;
    }
    async rest() {
      void super.resume();
      return this.done;
    }
  }
  Object.assign(window, { AudioContext: Sound });
  const { start } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    // "At once" is the time of the game, which may be a little ahead of what has been rendered.
    start.call(this, when || this.context.currentTime, ...rest);
  };

  // Animations and transitions of the style sheet.
  const born = new Map<Animation, number>();
  const animate = () => {
    const all = document.getAnimations();
    for (const a of all) {
      if (!born.has(a)) {
        born.set(a, now);
        a.pause();
      }
      if (a.playState === 'finished') continue;
      const at = now - born.get(a)!, end = Number(a.effect!.getComputedTiming().endTime);
      if (at < end) a.currentTime = at;
      else a.finish();
    }
    const alive = new Set(all);
    for (const a of born.keys()) if (!alive.has(a)) born.delete(a);
  };

  const step = async (ms: number): Promise<Status> => {
    for (;;) {
      let next: [number, { at: number; every: number; run: () => void }] | null = null;
      for (const entry of timers) if (entry[1].at <= ms && (!next || entry[1].at < next[1].at)) next = entry;
      if (!next) break;
      const [id, t] = next;
      now = t.at;
      if (t.every) t.at += t.every;
      else timers.delete(id);
      t.run();
      // Whatever was waiting for this timer goes first.
      await null;
    }
    now = ms;
    await sound?.renderTo(ms);
    const due = frames;
    frames = new Map();
    for (const f of due.values()) f(now);
    animate();
    const app = window.__gb?.app, board = app?.session?.logic.board;
    return { screen: app?.screen ?? '', time: app?.session?.time ?? 0, misses: board?.counts.miss ?? 0, accuracy: board?.accuracy ?? 0 };
  };

  let begin = 0;
  window.__rec = {
    async load() {
      const t0 = real.now();
      while (!window.__gb?.app.session) {
        if (real.now() - t0 > 90_000) throw new Error('The song did not start within 90 seconds');
        await step(Math.max(now, real.now() - t0));
        await new Promise((r) => real.wait(r, 4));
      }
      begin = now;
    },
    step: (ms) => step(begin + ms),
    async sound(length) {
      const buffer = await sound!.rest();
      const first = Math.round(((begin - sound!.zero) / 1000) * rate), n = Math.round(length * rate);
      const pcm = new Int16Array(n * 2);
      for (const ch of [0, 1]) {
        const x = buffer.getChannelData(ch);
        for (let i = 0; i < n; i++) pcm[i * 2 + ch] = Math.max(-1, Math.min(1, x[first + i] ?? 0)) * 32767;
      }
      const url = await new Promise<string>((r) => {
        const reader = new FileReader();
        reader.onload = () => r(reader.result as string);
        reader.readAsDataURL(new Blob([pcm]));
      });
      return url.slice(url.indexOf(',') + 1);
    },
  };
}

// ---------------------------------------------------------------- recording

const problems: string[] = [];
const temp = mkdtempSync(join(tmpdir(), 'glidebeat-record-'));
const ffmpeg = (...args: string[]) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise<void>((ok, no) => {
    p.on('error', (e) => no(new Error(`Could not run ffmpeg: ${e.message}`)));
    p.on('close', (code) => (code ? no(new Error(`ffmpeg stopped with code ${code}`)) : ok()));
  });
  done.catch(() => {});
  // A closed pipe is reported by `done`.
  p.stdin.on('error', () => {});
  return { in: p.stdin, done };
};

async function record() {
  // Its own cache and no reloads, so a dev server or an edit in the meantime does no harm.
  const server = await createServer({ root, cacheDir: join(temp, 'vite'), logLevel: 'error', server: { port: 5390, hmr: false, watch: null, fs: { strict: false } } });
  // Without the forced scale, screenshots come out at one pixel per point.
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', args: ['--enable-gpu', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb', `--force-device-scale-factor=${SCALE}`] });
  try {
    await server.listen();
    const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: SCALE });
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    await page.addInitScript((saved) => localStorage.setItem('glidebeat.v1', saved), JSON.stringify({ defaults: 1, tutorialDone: true, bossMet: true, settings: { quality: 'high' } }));
    await page.addInitScript(takeOver, { rate: RATE, seconds: Math.ceil(length) + SPARE });
    const query = new URLSearchParams({ auto: 'perfect', song: id, diff: o.diff, mode: o.mode, from: String(from) });
    console.log(`Loading ${song.title} (${o.mode}, ${o.diff})`);
    await page.goto(`${server.resolvedUrls!.local[0]}?${query}`);
    await page.evaluate(() => window.__rec.load());

    const cdp = await page.context().newCDPSession(page);
    const silent = join(temp, 'video.mp4');
    const video = ffmpeg('-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', silent);
    const about = Math.min(limit, length - from + 4 + RESULTS), started = performance.now();
    let n = 0, over = Infinity, status: Status;
    for (; ; ) {
      status = await page.evaluate((ms) => window.__rec.step(ms), (n * 1000) / fps);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      const png = Buffer.from(data, 'base64');
      if (n === 0 && (png.readUInt32BE(16) !== SIZE.width * SCALE || png.readUInt32BE(20) !== SIZE.height * SCALE)) throw new Error(`Pictures are ${png.readUInt32BE(16)} × ${png.readUInt32BE(20)} instead of ${SIZE.width * SCALE} × ${SIZE.height * SCALE}`);
      if (!video.in.write(png)) await Promise.race([once(video.in, 'drain'), video.done]);
      n++;
      if (status.screen !== 'play') over = Math.min(over, n);
      if (n >= limit * fps || n >= over + RESULTS * fps) break;
      if (n % Math.round(fps * 10) === 0) {
        const each = (performance.now() - started) / n;
        console.log(`${Math.round(n / fps)} of about ${Math.round(about)} s, ${Math.max(1, Math.round(((about * fps - n) * each) / 60_000))} min left (${Math.round(each)} ms per frame)`);
      }
    }
    video.in.end();
    await video.done;

    const seconds = n / fps, pcm = join(temp, 'sound.pcm');
    writeFileSync(pcm, Buffer.from(await page.evaluate((s) => window.__rec.sound(s), seconds), 'base64'));
    mkdirSync(dirname(out), { recursive: true });
    // The short fade is for clips that end in the middle of a song.
    await ffmpeg('-i', silent, '-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', pcm, '-c:v', 'copy', '-af', `afade=out:st=${Math.max(0, seconds - 0.3)}:d=0.3`, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out).done;

    if (status.misses) problems.push(`${status.misses} missed notes`);
    if (limit === Infinity && !['results', 'ready'].includes(status.screen)) problems.push(`The song ended on the ${status.screen} screen`);
    console.log(`${relative(process.cwd(), out)}: ${seconds.toFixed(1)} s, ${n} frames, ${(statSync(out).size / 1e6).toFixed(1)} MB, accuracy ${(status.accuracy * 100).toFixed(1)}%, ${status.misses} misses, made in ${Math.round((performance.now() - started) / 1000)} s`);
  } finally {
    await browser.close();
    await server.close();
  }
}

await record().catch((e: Error) => problems.push(e.message));
rmSync(temp, { recursive: true, force: true });
if (problems.length) fail(`\n${problems.length} problem(s):\n- ${[...new Set(problems)].join('\n- ')}`);
process.exit(0);
