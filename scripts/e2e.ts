// Plays the production build in a real browser.   npm run build && npm run e2e
//   - every song and difficulty from start to finish with a scripted thumb (real pointer events)
//   - two-handed maps of a few songs with two scripted thumbs, and genuine touches with two fingers
//   - boss battles: won, lost on Easy, and lost halfway. Every blow has to touch, and every dodge has to clear
//   - a run without input, which has to end with the fighter knocked out
//   - the menus, style screen, pause/resume, settings, calibration and a genuine touch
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

const open = async (b: Browser, name: string, query: string, size = { width: 360, height: 640 }) => {
  const ctx = await b.newContext({ viewport: size, hasTouch: true });
  // Low graphics: this suite checks behaviour, and many pages share one GPU.
  await ctx.addInitScript(() => localStorage.setItem('glidebeat.v1', JSON.stringify({ settings: { quality: 'low' }, ...JSON.parse(localStorage.getItem('glidebeat.v1') ?? '{}') })));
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
  return { ...b.counts, combo: b.maxCombo, total: s.logic.totalJudgements, acc: b.accuracy, rank: b.rank, score: b.score, kos: b.kos, enemies: s.logic.notes.length, hp: b.hp, crowded: s.brawl?.crowded ?? 0, boss: s.duel?.hp ?? null, frame: f[f.length >> 1], worst: s.worstFrame, late: e[e.length >> 1] };
});

async function fullRun(b: Browser, def: SongDef, diff: string, hands: Hands = 1) {
  const song = def.id;
  const name = `${song} ${diff}${hands === 2 ? ' duo' : ''}`;
  const p = await open(b, name, `?auto=perfect&song=${song}&diff=${diff}&hands=${hands}&mode=street`);
  await p.waitForSelector('.results', { timeout: ((def.bars * 240) / def.bpm + 45) * 1000 });
  const r = await report(p);
  console.log(`${name.padEnd(22)} ${r.rank}  ${r.combo}/${r.total} combo  ${r.perfect}/${r.great}/${r.good}/${r.miss}  ${(r.acc * 100).toFixed(1)}%  ${r.score} pts  hit +${r.late.toFixed(1)} ms  frame ${r.frame.toFixed(1)} ms, worst ${r.worst.toFixed(0)}`);
  check(r.kos === r.enemies && r.hp === 1 && r.crowded === 0, `${name}: beat ${r.kos} of ${r.enemies} enemies, HP ${r.hp}, ${r.crowded} without a body`);
  check(r.miss === 0 && r.combo === r.total, `${name}: scripted player dropped ${r.miss} judgements (worst frame ${r.worst.toFixed(0)} ms)`);
  await p.context().close();
}

async function failRun(b: Browser) {
  const p = await open(b, 'no input', '?auto=none&song=neon-skyline&diff=normal&mode=street');
  await p.waitForSelector('[data-act=retry]', { timeout: 60_000 });
  check((await p.textContent('h2')) === 'Knocked out', 'no input: fail screen missing');
  await p.click('[data-act=quit]');
  await p.waitForSelector('.select');
  console.log('no input               fails and returns to song select');
  await p.context().close();
}

/** A whole boss battle, with a pause in the middle. He goes down with the last note. */
async function bossRun(b: Browser, def: SongDef, diff: string, hands: Hands = 1) {
  const name = `${def.id} ${diff}${hands === 2 ? ' duo' : ''} boss`;
  const p = await open(b, name, `?auto=perfect&song=${def.id}&diff=${diff}&hands=${hands}&mode=boss`);
  await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 12, undefined, { timeout: 60_000 });
  await p.tap('[data-act=pause]');
  await p.waitForTimeout(400);
  await p.tap('[data-act=resume]');
  await p.waitForFunction(() => window.__gb.app.session?.duel?.beaten, undefined, { timeout: ((def.bars * 240) / def.bpm + 45) * 1000 });
  const early = await p.evaluate(() => !window.__gb.app.session!.logic.finished);
  await p.waitForSelector('.results');
  const r = await report(p);
  const touch = await p.evaluate(() => {
    const all = window.__gb.app.stage.touches;
    const met = all.filter((x) => x.kind !== 'dodge').map((x) => Math.abs(x.gap));
    return { blows: met.length, off: met.filter((x) => x > 0.03).length, worst: Math.max(...met), dodges: all.length - met.length, near: Math.min(9, ...all.filter((x) => x.kind === 'dodge').map((x) => x.gap)) };
  });
  console.log(`${name.padEnd(22)} ${r.rank}  ${r.combo}/${r.total} combo  ${touch.blows} blows, furthest from its mark ${(touch.worst * 100).toFixed(1)} cm  ${touch.dodges} dodges, closest ${(touch.near * 100).toFixed(0)} cm  frame ${r.frame.toFixed(1)} ms`);
  // Pausing lets go of a ribbon, which may cost a note.
  check(r.miss <= 2 && r.boss === 0 && !early, `${name}: ${r.miss} misses, boss has ${r.boss} left, down before the end: ${early}`);
  check(touch.off === 0 && touch.near > 0.05, `${name}: ${touch.off} blows off by up to ${(touch.worst * 100).toFixed(1)} cm, closest dodge ${(touch.near * 100).toFixed(1)} cm`);
  check((await p.textContent('.facts'))!.includes('Boss knocked out'), `${name}: results don't mention the knockout`);
  await p.context().close();
}

async function bossLost(b: Browser) {
  // On Easy nobody is knocked out, but the boss still has to be beaten.
  const p = await open(b, 'boss lost', '?auto=none&song=neon-skyline&diff=easy&mode=boss&from=66');
  await p.waitForSelector('.results', { timeout: 60_000 });
  check((await p.textContent('.badge'))!.includes('BOSS WINS'), 'boss lost: results show a win');
  await p.tap('[data-act=retry]');
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play' && window.__gb.app.session.duel?.hp === 1, undefined, { timeout: 30_000 });
  await p.context().close();
  const q = await open(b, 'boss lost', '?auto=none&song=neon-skyline&diff=hard&mode=boss');
  await q.waitForSelector('h2.bad', { timeout: 60_000 });
  check(await q.evaluate(() => window.__gb.app.session!.duel!.her.pose.startsWith('down')), 'boss lost: she is still standing');
  await q.tap('[data-act=quit]');
  await q.waitForSelector('.select');
  check(Object.keys(await q.evaluate(() => window.__gb.save.best)).length === 0, 'boss lost: saved as a best score');
  console.log('boss lost              boss wins on Easy, knocks her out on Hard');
  await q.context().close();
}

/** Picks two hands in the menu, then plays the first pair of a song with two real fingers at once. */
async function twoFingers(b: Browser) {
  const p = await open(b, 'two fingers', '', { width: 390, height: 844 });
  await p.evaluate(() => { window.__gb.save.tutorialDone = true; });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  await p.tap('[data-h="2"]');
  await p.tap('[data-m=street]');
  check(await p.evaluate(() => window.__gb.save.mode === 'street'), 'two fingers: street was not selected');
  await p.tap('[data-m=boss]');
  check(await p.evaluate(() => window.__gb.save.hands === 2 && window.__gb.save.mode === 'boss' && window.__gb.app.field.layout.hands === 2), 'two fingers: mode was not selected');
  await p.tap('.d-hard');
  await p.tap('[data-act=start]');
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 30_000 });
  const pair = await p.evaluate(() => {
    const { app } = window.__gb;
    const s = app.session!;
    const a = s.logic.notes.find((l) => l.twin && l.n.type === 'tap' && l.n.t > 1)!;
    // Notes before the pair would knock the fighter out, as nobody plays them.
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

  // Style screen: picks show at once, and the theme plays on.
  await p.tap('[data-act=style]');
  await p.tap('[data-slot=hair][data-id=bob]');
  await p.tap('[data-tab=top]');
  await p.tap('[data-slot=topColor][data-id=cherry]');
  check((await p.locator('.rack .on').count()) === 2, 'style: expected one selected item per row');
  await p.tap('[data-act=close-style]');
  await p.waitForSelector('[data-act=play-menu]');
  check(await p.evaluate(() => !!(window.__gb.app as unknown as { menu: unknown }).menu && window.__gb.audio.playing), 'style: menu theme stopped');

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
  check(kept.style.hair === 'bob' && kept.style.topColor === 'cherry' && kept.style.bottom === 'leggings', `style: not kept after reload (${JSON.stringify(kept.style)})`);
  console.log(`menus                  touch ${first.judge} (${first.err?.toFixed(0)} ms), calibration ${offset} ms, settings kept`);
  await p.context().close();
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
const BOSSES: [string, string, Hands][] = [['neon-skyline', 'hard', 1], ['hyperglide', 'normal', 1], ['candy-static', 'easy', 1], ['last-bell', 'hard', 2]];
const queue = [
  () => guard('menus', () => menus(next())),
  () => guard('no input', () => failRun(next())),
  () => guard('two fingers', () => twoFingers(next())),
  () => guard('duo keys', () => duoKeys(next())),
  () => guard('boss lost', () => bossLost(next())),
  ...BOSSES.map(([id, d, h]) => () => guard(`${id} ${d}${h === 2 ? ' duo' : ''} boss`, () => bossRun(next(), SONGS.find((s) => s.id === id)!, d, h))),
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
