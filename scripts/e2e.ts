// Plays the production build in a real browser.   npm run build && npm run e2e
//   - every song and difficulty from start to finish with a scripted thumb (real pointer events)
//   - two-handed maps of a few songs with two scripted thumbs, and genuine touches with two fingers
//   - a run without input, which has to fail
//   - the menus, pause/resume, settings, calibration and a genuine touch
//   - data saved by an older version, and a dancer that fails to download
// Add words to run only the checks with one of them in the name:   npm run e2e -- duo menus
// Set E2E_PORT to run it next to another copy of the project.
// Up to MAX_GAMES run at the same time; more would make frames late and fail good maps.
// On a busy computer, lower it with E2E_GAMES=3.

import { type Browser, chromium, type Page } from 'playwright-core';
import { preview } from 'vite';
import type { App } from '../src/app.ts';
import type { audio } from '../src/core/audio.ts';
import type { save } from '../src/core/store.ts';
import { DIFFICULTIES, type Hands } from '../src/charts/types.ts';
import { SONGS, type SongDef } from '../src/songs/index.ts';

declare global {
  interface Window { __gb: { app: App; audio: typeof audio; save: typeof save } }
}

const port = Number(process.env.E2E_PORT ?? 5310);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const base = `http://localhost:${port}/`;
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) problems.push(what);
};

const open = async (b: Browser, name: string, query: string, size = { width: 360, height: 640 }, saved: object = {}) => {
  const ctx = await b.newContext({ viewport: size, hasTouch: true });
  // Low graphics: this suite checks behaviour, and many pages share one GPU.
  await ctx.addInitScript((start) => localStorage.setItem('glidebeat.v1', JSON.stringify({ settings: { quality: 'low' }, ...start, ...JSON.parse(localStorage.getItem('glidebeat.v1') ?? '{}') })), saved);
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') problems.push(`${name}: console error: ${m.text().slice(0, 200)}`); });
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message.slice(0, 200)}`));
  await p.goto(base + query);
  await p.waitForFunction(() => !!window.__gb);
  return p;
};

const report = (p: Page) => p.evaluate(() => {
  const { app } = window.__gb;
  const s = app.session!;
  const b = s.logic.board;
  const f = [...app.frameTimes].sort((a, c) => a - c);
  const e = [...s.errors].sort((a, c) => a - c);
  return { ...b.counts, combo: b.maxCombo, total: s.logic.totalJudgements, acc: b.accuracy, rank: b.rank, score: b.score, frame: f[f.length >> 1], worst: s.worstFrame, late: e[e.length >> 1] };
});

async function fullRun(b: Browser, def: SongDef, diff: string, hands: Hands = 1) {
  const song = def.id;
  const name = `${song} ${diff}${hands === 2 ? ' duo' : ''}`;
  const p = await open(b, name, `?auto=perfect&song=${song}&diff=${diff}&hands=${hands}`);
  await p.waitForSelector('.results', { timeout: ((def.bars * 240) / def.bpm + 45) * 1000 });
  const r = await report(p);
  console.log(`${name.padEnd(22)} ${r.rank}  ${r.combo}/${r.total} combo  ${r.perfect}/${r.great}/${r.good}/${r.miss}  ${(r.acc * 100).toFixed(1)}%  ${r.score} pts  hit +${r.late.toFixed(1)} ms  frame ${r.frame.toFixed(1)} ms, worst ${r.worst.toFixed(0)}`);
  check(r.miss === 0 && r.combo === r.total, `${name}: scripted player dropped ${r.miss} judgements (worst frame ${r.worst.toFixed(0)} ms)`);
  await p.context().close();
}

async function failRun(b: Browser) {
  const p = await open(b, 'no input', '?auto=none&song=neon-skyline&diff=normal');
  await p.waitForSelector('[data-act=retry]', { timeout: 60_000 });
  check((await p.textContent('h2')) === 'Out of energy', 'no input: fail screen missing');
  await p.click('[data-act=quit]');
  await p.waitForSelector('.select');
  console.log('no input               fails and returns to song select');
  await p.context().close();
}

/** Picks two hands in the menu, then plays the first pair of a song with two real fingers at once. */
async function twoFingers(b: Browser) {
  const p = await open(b, 'two fingers', '', { width: 390, height: 844 });
  await p.evaluate(() => { window.__gb.save.tutorialDone = true; });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  await p.tap('[data-h="2"]');
  check(await p.evaluate(() => window.__gb.save.hands === 2 && window.__gb.app.field.layout.hands === 2), 'two fingers: mode was not selected');
  await p.tap('.d-hard');
  await p.tap('[data-act=start]');
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 30_000 });
  const pair = await p.evaluate(() => {
    const { app } = window.__gb;
    const s = app.session!;
    const a = s.logic.notes.find((l) => l.twin && l.n.type === 'tap' && l.n.t > 1)!;
    // Notes before the pair would drain the energy, as nobody plays them.
    s.logic.skipTo(a.n.t - 0.001);
    const l = app.field.layout;
    return { i: a.index, t: a.n.t, points: [a, a.twin!].map(({ n }, id) => ({ x: l.ox + n.x * l.w, y: l.oy + n.y * l.h, id })) };
  });
  const cdp = await p.context().newCDPSession(p);
  await p.waitForFunction((t) => window.__gb.app.session!.time >= t - 0.03, pair.t, { polling: 4, timeout: 60_000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pair.points });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(100);
  const judges = await p.evaluate((i) => window.__gb.app.session!.logic.notes.slice(i, i + 2).map((l) => l.judge), pair.i);
  check(judges.every((j) => j && j !== 'miss'), `two fingers: pair was ${judges.join(' and ')}`);
  console.log(`two fingers            pair ${judges.join(' and ')}`);
  await p.context().close();
}

/** The keys that stand in for thumbs on a computer. */
async function duoKeys(b: Browser) {
  const p = await open(b, 'duo keys', '?hands=2');
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=tutorial]');
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 30_000 });
  await p.evaluate(() => new Promise<void>((done) => {
    const s = window.__gb.app.session!;
    const press = (hand: number, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: hand ? 'x' : 'z' }));
    const queues = [0, 1].map((h) => s.logic.notes.filter((l) => l.n.hand === h));
    const held: (number | null)[] = [null, null];
    const timer = setInterval(() => {
      queues.forEach((q, h) => {
        if (held[h] !== null) {
          if (s.time < held[h]) return;
          press(h, false);
          held[h] = null;
        } else if (q.length && s.time >= q[0].n.t) {
          press(h, true);
          held[h] = q.shift()!.n.end + 0.03;
        }
      });
      if (!queues[0].length && !queues[1].length && held.every((x) => x === null)) {
        clearInterval(timer);
        done();
      }
    }, 4);
  }));
  const r = await report(p);
  check(r.miss === 0 && r.combo === r.total, `duo keys: dropped ${r.miss} of ${r.total} (${r.perfect}/${r.great}/${r.good})`);
  console.log(`duo keys               ${r.rank}  ${r.combo}/${r.total} combo`);
  await p.context().close();
}

async function menus(b: Browser) {
  const p = await open(b, 'menus', '', { width: 390, height: 844 });
  // The first start downloads and decodes the theme while the other games are loading, so allow for that.
  const themePlaying = () => p.waitForFunction(() => !!(window.__gb.app as unknown as { menu: unknown }).menu && window.__gb.audio.songTime() > 0.3, undefined, { timeout: 30_000 });
  await p.tap('[data-act=enter]');
  await themePlaying();

  await p.tap('[data-act=play-menu]');
  await p.tap('[data-act=tutorial]');
  await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 1);
  await p.tap('[data-act=pause]');
  const t1 = await p.evaluate(() => window.__gb.app.session!.time);
  await p.waitForTimeout(500);
  const t2 = await p.evaluate(() => window.__gb.app.session!.time);
  check(t1 === t2, 'pause: song time kept moving');
  await p.tap('[data-act=resume]');
  await p.waitForFunction((t) => window.__gb.app.session!.time > t + 0.3, t2, { timeout: 8000 });

  // A genuine touch on the first note.
  const at = await p.evaluate(() => {
    const { app } = window.__gb;
    const n = app.session!.logic.notes[0].n;
    const l = app.field.layout;
    return { x: l.ox + n.x * l.w, y: l.oy + n.y * l.h, t: n.t };
  });
  await p.waitForFunction((t) => window.__gb.app.session!.time >= t - 0.03, at.t, { polling: 4, timeout: 15_000 });
  await p.touchscreen.tap(at.x, at.y);
  await p.waitForTimeout(100);
  const first = await p.evaluate(() => ({ judge: window.__gb.app.session!.logic.notes[0].judge, err: window.__gb.app.session!.errors[0] }));
  check(first.judge !== null && first.judge !== 'miss', `touch: first note was ${first.judge}`);
  await p.tap('[data-act=pause]');
  await p.tap('[data-act=quit]');
  await p.waitForSelector('.select');

  // The theme belongs to the title screen only.
  check(await p.evaluate(() => !(window.__gb.app as unknown as { menu: unknown }).menu), 'menu theme: still playing on song select');
  await p.tap('[data-act=home]');
  await themePlaying();
  await p.tap('[data-act=play-menu]');
  await p.waitForSelector('.select');

  // The song list scrolls, and picking the last song keeps it in view.
  const last = p.locator('.song').last();
  await last.scrollIntoViewIfNeeded();
  await last.tap();
  const picked = await p.evaluate(() => {
    const row = document.querySelector('.song.on')!.getBoundingClientRect();
    const list = document.querySelector('.songs')!.getBoundingClientRect();
    return { i: window.__gb.save.lastSong, seen: row.top >= list.top - 1 && row.bottom <= list.bottom + 1 };
  });
  check(picked.i === SONGS.length - 1 && picked.seen, `song list: last song not selected or out of view (${JSON.stringify(picked)})`);

  // Settings survive a reload.
  await p.tap('.d-hard');
  await p.tap('[data-act=settings]');
  await p.tap('[data-set=leftHanded]');
  await p.tap('[data-act=offset][data-v="5"]');
  check(await p.evaluate(() => window.__gb.app.field.layout.mirror), 'settings: left-handed did not mirror the field');

  // Calibration: taps 40 ms late should measure about 40 ms.
  await p.tap('[data-act=calibrate]');
  await p.evaluate(() => new Promise<void>((done) => {
    const { audio, app } = window.__gb;
    const pad = document.querySelector('#cal-pad')!;
    let next = -1;
    const step = () => {
      if (app.screen !== 'calibrate') return done();
      const beat = Math.floor((audio.heardAt() - 0.04 - (app as unknown as { cal: { start: number } }).cal.start) / 0.6);
      if (beat > next) {
        next = beat;
        if (beat >= 0) pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      }
      setTimeout(step, 1);
    };
    step();
  }));
  const offset = await p.evaluate(() => window.__gb.save.settings.offset);
  check(Math.abs(offset - 42) < 12, `calibration: expected about 40 ms, got ${offset}`);
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  const kept = await p.evaluate(() => window.__gb.save);
  check(kept.settings.leftHanded && kept.settings.offset === offset && kept.lastDifficulty === 'hard', 'settings: not kept after reload');
  console.log(`menus                  touch ${first.judge} (${first.err?.toFixed(0)} ms), calibration ${offset} ms, settings kept`);
  await p.context().close();
}

/** Data from when the dancer could still be dressed: the clothes go, the rest stays. */
async function oldSave(b: Browser) {
  const best = { score: 812345, rank: 'A', accuracy: 0.93, fullCombo: true };
  const p = await open(b, 'old save', '', undefined, { style: { hair: 'bob', topColor: 'cherry' }, best: { 'neon-skyline:hard': best }, settings: { quality: 'low', offset: 25 }, lastDifficulty: 'hard', tutorialDone: true });
  const kept = await p.evaluate(() => window.__gb.save);
  check(!('style' in kept) && JSON.stringify(kept.best['neon-skyline:hard']) === JSON.stringify(best) && kept.settings.offset === 25 && kept.lastDifficulty === 'hard', `old save: ${JSON.stringify(kept)}`);
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  await p.waitForSelector('.select');
  console.log('old save               scores and settings kept');
  await p.context().close();
}

/** The dancer fails to download at first: "Try again" has to bring the game up. */
async function failedDownload(b: Browser) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`failed download: ${e.message.slice(0, 200)}`));
  await p.route('**/*.glb', (r) => r.abort());
  await p.goto(base);
  await p.waitForSelector('#boot-retry');
  check(await p.evaluate(() => !window.__gb), 'failed download: the game started without a dancer');
  await p.unroute('**/*.glb');
  await p.tap('#boot-retry');
  await p.waitForSelector('[data-act=enter]');
  console.log('failed download        second try starts the game');
  await ctx.close();
}

// One GPU process cannot keep this many games smooth, so spread them over several browsers.
const browsers = await Promise.all(Array.from({ length: Math.min(6, Number(process.env.E2E_GAMES ?? 6)) }, () => chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', args: ['--enable-gpu', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] })));
let turn = 0;
const next = () => browsers[turn++ % browsers.length];
const only = process.argv.slice(2);
const guard = async (name: string, job: () => Promise<void>) => {
  if (only.length && !only.some((word) => name.includes(word))) return;
  await job().catch((e: Error) => void problems.push(`${name}: ${e.message.split('\n')[0]}`));
};
const MAX_GAMES = Number(process.env.E2E_GAMES ?? 9);
// The unit tests play every two-handed map; here the fastest and busiest ones are enough.
const DUO_SONGS = SONGS.filter((s) => ['hyperglide', 'last-bell', 'neon-skyline'].includes(s.id));
const queue = [
  () => guard('menus', () => menus(next())),
  () => guard('old save', () => oldSave(next())),
  () => guard('failed download', () => failedDownload(next())),
  () => guard('no input', () => failRun(next())),
  () => guard('two fingers', () => twoFingers(next())),
  () => guard('duo keys', () => duoKeys(next())),
  ...DUO_SONGS.flatMap((s) => DIFFICULTIES.map((d) => () => guard(`${s.id} ${d} duo`, () => fullRun(next(), s, d, 2)))),
  ...SONGS.flatMap((s) => DIFFICULTIES.map((d) => () => guard(`${s.id} ${d}`, () => fullRun(next(), s, d)))),
];
await Promise.all(Array.from({ length: MAX_GAMES }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await job();
}));
await Promise.all(browsers.map((b) => b.close()));
await server.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
