// Plays the production build in a real browser.   npm run build && npm run e2e
//   - every song and difficulty from start to finish with a scripted thumb (real pointer events)
//   - two-handed maps of a few songs with two scripted thumbs, and genuine touches with two fingers
//   - street fights in some songs, where every note has to beat an enemy
//   - boss battles: won behind the targets and above them, lost on Easy, and lost halfway. Every blow has to touch,
//     and every dodge has to clear
//   - the setting for where the boss battle takes place, before and after a reload
//   - a dance and a fight without input, which have to fail
//   - the menus, pause/resume, settings, calibration and a genuine touch in the warm-up, which is where a first tap leads
//   - vibration: what a tap, a drag, a flick and a miss feel like, the warm-up, the switch for it, and none for the scripted thumb
//   - dragging the lists and volume sliders of the menus, with a mouse and with a finger
//   - a first start: one tap to the warm-up, Skip, and the title from then on. Also with a warm-up that can't be loaded
//   - a start with data from before the street was the default: look, mode and hands
//   - levels, gold and the shop: a reward, a new level, trying on, buying, and a locked song
//   - today's song: on the title and in the list, its bonus paid once, and not for a song left untouched
//   - a link to beat a score: shared, copied, opened by a new player and for a locked song, broken ones, and gone once it is over
//   - a video of a run: the replay ends the same and earns nothing, and the file is one that any app plays (needs ffprobe)
//   - the style screen: hair, clothes and colours, and that she still wears them after a reload
//   - a dress: with pants under it, after a reload, and her old clothes when it comes off
//   - the athletic outfit: piece by piece, tucked in and loose, after a reload, under a dress, and in a song
//   - data saved by older versions, and a dancer, a hairstyle or clothes that are slow or fail to download
// Add words to run only the checks with one of them in the name:   npm run e2e -- duo menus
// A word with a minus leaves checks out:   npm run e2e -- -boss -street
// Set E2E_PORT to run it next to another copy of the project.
// Up to MAX_GAMES run at the same time; more would make frames late and fail good maps.
// On a busy computer, lower it with E2E_GAMES=3.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium, type Page } from 'playwright-core';
import { preview } from 'vite';
import type { App } from '../src/app.ts';
import type { audio } from '../src/core/audio.ts';
import type { save } from '../src/core/store.ts';
import { DIFFICULTIES, type Hands } from '../src/charts/types.ts';
import { dayOf } from '../src/meta/daily.ts';
import { xpFor } from '../src/meta/progress.ts';
import { EVERYTHING } from '../src/meta/shop.ts';
import { SONGS, type SongDef } from '../src/songs/index.ts';

declare global {
  interface Window { __gb: { app: App; audio: typeof audio; save: typeof save }; buzzes: VibratePattern[] }
}

const port = Number(process.env.E2E_PORT ?? 5310);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const base = `http://localhost:${port}/`;
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) problems.push(what);
};

/** Somebody who has done the warm-up, and unlocked and bought everything, with her in the clothes of the model sheet: most checks start from there. */
const SETTLED = { defaults: 2, tutorialDone: true, xp: xpFor(20), gold: 500, owned: EVERYTHING, seen: { songs: 20, shop: 20 }, outfit: { hair: 'long', hairColour: 'blonde', worn: { top: 'tee', dress: 'none', bottom: 'pants', shoes: 'sneakers', gloves: 'none' }, under: 'none', colours: { tee: 'light-grey' } } };
/** Data without the mark of the new defaults, and from before there was a shop. */
const UNMARKED = { defaults: undefined, xp: undefined, gold: undefined, owned: undefined, seen: undefined, outfit: undefined };

const open = async (b: Browser, name: string, query: string, size = { width: 360, height: 640 }, saved: object = {}, hasTouch = true) => {
  const ctx = await b.newContext({ viewport: size, hasTouch });
  // Stands in for the motor of a phone, and writes down what it is told.
  await ctx.addInitScript(() => {
    window.buzzes = [];
    navigator.vibrate = (x) => window.buzzes.push(x as VibratePattern) > 0;
  });
  // Low graphics: this suite checks behaviour, and many pages share one GPU.
  await ctx.addInitScript((start) => localStorage.setItem('glidebeat.v1', JSON.stringify({ settings: { quality: 'low' }, ...start, ...JSON.parse(localStorage.getItem('glidebeat.v1') ?? '{}') })), { ...SETTLED, ...saved });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') problems.push(`${name}: console error: ${m.text().slice(0, 200)}`); });
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message.slice(0, 200)}`));
  await p.goto(base + query);
  await p.waitForFunction(() => !!window.__gb);
  return p;
};

/** The style screen in a page of its own, where a failed download is no problem. `blocked`: files that can't be loaded. */
async function wardrobe(b: Browser, name: string, saved: object = {}, ...blocked: string[]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript((start) => localStorage.getItem('glidebeat.v1') ?? localStorage.setItem('glidebeat.v1', JSON.stringify(start)), { settings: { quality: 'low' }, ...SETTLED, ...saved });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message.slice(0, 200)}`));
  for (const file of blocked) await p.route(file, (r) => r.abort());
  await p.goto(base);
  await p.waitForFunction(() => !!window.__gb);
  return p;
}
const toStyle = async (p: Page, tab: string) => {
  await p.tap('[data-act=style]');
  await p.tap(`[data-tab=${tab}]`);
};
const pick = (p: Page, id: string) => p.tap(`[data-act=piece][data-id=${id}]`);
/** Which of her clothes show, with the shapes they have only next to some others, and what the game has saved. Gloves are only named when she has some. */
const clothes = (p: Page) => p.evaluate(() => {
  const { shows } = (window.__gb.app.stage.dancer as unknown as { model: { shows: Set<string> } }).model;
  const pieces = ['cami', 'tee', 'sports', 'sundress', 'shorts', 'pants', 'short_pants', 'skin_shoes', 'sneakers', 'sandals', 'boots', 'gloves'], shapes = ['tee_tucked', 'pants_waist', 'cream_waist', 'boots_slim'];
  return [...pieces, ...shapes].filter((name) => shows.has(name)).join(' ');
});
const saved = (p: Page) => p.evaluate(() => { const { worn, under } = window.__gb.save.outfit; return [worn.top, worn.dress, worn.bottom, worn.shoes, under, worn.gloves].filter((id, i) => i < 5 || id !== 'none').join(' '); });
/** Compares both, once they are as expected or a moment has passed. */
async function expectClothes(p: Page, name: string, shows: string, saves: string) {
  let now = '';
  for (let i = 0; i < 40 && now !== `${shows}, saved ${saves}`; i++) {
    if (i) await p.waitForTimeout(100);
    now = `${await clothes(p)}, saved ${await saved(p)}`;
  }
  check(now === `${shows}, saved ${saves}`, `${name}: ${now} instead of ${shows}, saved ${saves}`);
}

const report = (p: Page) => p.evaluate(() => {
  const { app } = window.__gb;
  const s = app.session!;
  const b = s.logic.board;
  const f = [...app.frameTimes].sort((a, c) => a - c);
  const e = [...s.errors].sort((a, c) => a - c);
  return { ...b.counts, combo: b.maxCombo, total: s.logic.totalJudgements, acc: b.accuracy, rank: b.rank, score: b.score, kos: b.kos, enemies: s.logic.notes.length, hp: b.hp, crowded: s.brawl?.crowded ?? 0, boss: s.duel?.hp ?? null, frame: f[f.length >> 1], worst: s.worstFrame, late: e[e.length >> 1] };
});

async function fullRun(b: Browser, def: SongDef, diff: string, hands: Hands = 1, mode: 'dance' | 'street' = 'dance') {
  const song = def.id;
  const name = `${song} ${diff}${hands === 2 ? ' duo' : ''}${mode === 'dance' ? '' : ' street'}`;
  const p = await open(b, name, `?auto=perfect&song=${song}&diff=${diff}&hands=${hands}&mode=${mode}`);
  await p.waitForSelector('.results', { timeout: ((def.bars * 240) / def.bpm + 45) * 1000 });
  const r = await report(p);
  console.log(`${name.padEnd(22)} ${r.rank}  ${r.combo}/${r.total} combo  ${r.perfect}/${r.great}/${r.good}/${r.miss}  ${(r.acc * 100).toFixed(1)}%  ${r.score} pts  hit +${r.late.toFixed(1)} ms  frame ${r.frame.toFixed(1)} ms, worst ${r.worst.toFixed(0)}`);
  if (mode === 'street') check(r.kos === r.enemies && r.hp === 1 && r.crowded === 0, `${name}: beat ${r.kos} of ${r.enemies} enemies, HP ${r.hp}, ${r.crowded} without a body`);
  check(r.miss === 0 && r.combo === r.total, `${name}: scripted player dropped ${r.miss} judgements (worst frame ${r.worst.toFixed(0)} ms)`);
  await p.context().close();
}

async function failRun(b: Browser, mode: 'dance' | 'street') {
  const p = await open(b, `no input ${mode}`, `?auto=none&song=last-bell&diff=normal&mode=${mode}`);
  await p.waitForSelector('[data-act=retry]', { timeout: 60_000 });
  check((await p.textContent('h2')) === (mode === 'dance' ? 'Out of energy' : 'Knocked out'), `no input ${mode}: fail screen missing`);
  await p.click('.card [data-act=quit]');
  await p.waitForSelector('.select');
  console.log(`no input ${mode.padEnd(13)} fails and returns to song select`);
  await p.context().close();
}

/** She changes out of a dress for a fight, dances in it, and still has it when she comes back. */
async function dressFight(b: Browser) {
  const p = await wardrobe(b, 'dress fight', { mode: 'street', outfit: { hair: 'bob', hairColour: 'blonde', worn: { top: 'tee', dress: 'sundress', bottom: 'pants', shoes: 'sandals', gloves: 'none' }, under: 'none', colours: {} } });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  const wears = async (what: string, when: string) => check((await clothes(p)).split(' ').includes(what) && (await saved(p)).includes('sundress'), `dress fight: ${when} she wears ${await clothes(p)}`);
  for (const [mode, what] of [['street', 'pants'], ['dance', 'sundress'], ['boss', 'tee']]) {
    await p.tap(`[data-m=${mode}]`);
    await wears('sundress', `before ${mode}`);
    await p.tap('[data-act=start]');
    await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 0, undefined, { timeout: 45_000 });
    await wears(what, `in ${mode}`);
    check(await p.evaluate((m) => window.__gb.app.stage.dancer.stance === (m === 'dance' ? 'groove' : 'guard'), mode), `dress fight: wrong stance in ${mode}`);
    await p.tap('[data-act=pause]');
    await p.tap('.card [data-act=quit]');
    await p.waitForSelector('.select');
  }
  await wears('sundress', 'afterwards');
  console.log('dress fight            changes for a fight, and back');
  await p.context().close();
}

/** Dance, street, boss and dance again in one visit: each gets its own stage and leaves nothing behind. */
async function modes(b: Browser) {
  const p = await open(b, 'modes', '', { width: 360, height: 640 }, { best: { 'gold-shoes:easy': { score: 1234, accuracy: 0.9, rank: 'A', fullCombo: false } } });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  check((await p.textContent('.kinds .on')) === 'Street', 'modes: does not start with the street');
  const best = () => p.locator('.song .rank').count();
  check((await best()) === 0, 'modes: the street shows a score of a dance');
  await p.tap('[data-m=dance]');
  check((await best()) === 1, 'modes: an old score of a dance is gone');
  for (const mode of ['dance', 'street', 'boss', 'dance'] as const) {
    await p.tap(`[data-m=${mode}]`);
    check((await best()) === (mode === 'dance' ? 1 : 0), `modes: ${mode} shows a score of another mode`);
    await p.tap('[data-act=start]');
    await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 0.5, undefined, { timeout: 45_000 });
    const now = await p.evaluate(() => {
      const { app } = window.__gb, s = app.session!, stage = document.querySelector('#stage')!.getBoundingClientRect();
      return { mode: s.mode, brawl: !!s.brawl, duel: !!s.duel, stance: app.stage.dancer.stance, rail: !!app.stage.dancer.rail, skip: document.querySelector('.hud-skip')!.checkVisibility(), share: stage.height / innerHeight, veil: document.querySelector('#veil')!.classList.contains('on'), gone: app.field.el.classList.contains('gone') };
    });
    const want = { mode, brawl: mode === 'street', duel: mode === 'boss', stance: mode === 'dance' ? 'groove' : 'guard', rail: mode === 'boss', skip: false, veil: mode === 'boss', gone: false };
    for (const [k, v] of Object.entries(want)) check(now[k as keyof typeof now] === v, `modes: ${mode} has ${k} ${now[k as keyof typeof now]}`);
    check(mode === 'dance' ? now.share < 0.6 : now.share === 1, `modes: the stage of ${mode} fills ${now.share.toFixed(2)} of the screen`);
    await p.tap('[data-act=pause]');
    await p.tap('.card [data-act=quit]');
    await p.waitForSelector('.select');
  }
  console.log('modes                  dance, street, boss, dance');
  await p.context().close();
}

/** A whole boss battle, with a pause in the middle. He goes down with the last note. */
async function bossRun(b: Browser, def: SongDef, diff: string, hands: Hands = 1, behind = true) {
  const name = `${def.id} ${diff}${hands === 2 ? ' duo' : ''} boss${behind ? '' : ' above'}`;
  const p = await open(b, name, `?auto=perfect&song=${def.id}&diff=${diff}&hands=${hands}&mode=boss`, undefined, { settings: { quality: 'low', bossBehind: behind } });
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

/** The setting moves the targets of a boss battle, but not those of the other modes, and it is kept. */
async function bossPlace(b: Browser) {
  const p = await open(b, 'boss place', '', { width: 390, height: 844 }, { bossMet: true });
  const start = async (mode: string) => {
    await p.tap(`[data-m=${mode}]`);
    await p.tap('[data-act=start]');
    await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 0.5, undefined, { timeout: 45_000 });
    const at = await p.evaluate(() => {
      const { stage, field } = window.__gb.app;
      return { top: field.layout.top / innerHeight, line: (stage as unknown as { director: { line: number } }).director.line, scissor: (stage as unknown as { renderer: { getScissorTest(): boolean } }).renderer.getScissorTest() };
    });
    await p.tap('[data-act=pause]');
    await p.tap('.card [data-act=quit]');
    await p.waitForSelector('.select');
    return at;
  };
  const is = (at: Awaited<ReturnType<typeof start>>, behind: boolean, when: string) =>
    check(Math.abs(at.top - (behind ? 0.4 : 0.5)) < 0.01 && at.line > 0.6 === behind && at.scissor === !behind, `boss place: ${when}: ${JSON.stringify(at)}`);
  const enter = async () => {
    await p.tap('[data-act=enter]');
    await p.tap('[data-act=play-menu]');
  };
  await enter();
  is(await start('boss'), true, 'at first');
  await p.tap('[data-act=settings]');
  await p.tap('[data-set=bossBehind]');
  await p.tap('[data-act=close-settings]');
  is(await start('boss'), false, 'switched off');
  check(Math.abs((await start('street')).top - 0.4) < 0.01, 'boss place: the street moved as well');
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await enter();
  is(await start('boss'), false, 'after a reload');
  console.log('boss place             behind the targets, above them, still above them after a reload');
  await p.context().close();
}

async function bossLost(b: Browser) {
  // On Easy nobody is knocked out, but the boss still has to be beaten.
  const p = await open(b, 'boss lost', '?auto=none&song=gold-shoes&diff=easy&mode=boss&from=80');
  await p.waitForSelector('.results', { timeout: 60_000 });
  check((await p.textContent('.badge'))!.includes('BOSS WINS'), 'boss lost: results show a win');
  await p.tap('[data-act=retry]');
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play' && window.__gb.app.session.duel?.hp === 1, undefined, { timeout: 30_000 });
  await p.context().close();
  const q = await open(b, 'boss lost', '?auto=none&song=last-bell&diff=hard&mode=boss');
  await q.waitForSelector('h2.bad', { timeout: 60_000 });
  check(await q.evaluate(() => window.__gb.app.session!.duel!.her.pose.startsWith('down')), 'boss lost: she is still standing');
  await q.tap('.card [data-act=quit]');
  await q.waitForSelector('.select');
  check(Object.keys(await q.evaluate(() => window.__gb.save.best)).length === 0, 'boss lost: saved as a best score');
  console.log('boss lost              boss wins on Easy, knocks her out on Hard');
  await q.context().close();
}

/** Plays the first pair of a song for two hands with two real fingers at once. The menu doesn't offer two hands for now, the address does. */
async function twoFingers(b: Browser) {
  const p = await open(b, 'two fingers', '?hands=2', { width: 390, height: 844 });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  await p.tap('[data-m=street]');
  check(await p.evaluate(() => window.__gb.save.mode === 'street'), 'two fingers: street was not selected');
  await p.tap('[data-m=boss]');
  check(await p.evaluate(() => window.__gb.save.mode === 'boss' && window.__gb.app.field.layout.hands === 2), 'two fingers: mode was not selected');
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
  const p = await open(b, 'menus', '', { width: 390, height: 844 }, { tutorialDone: false });
  // The first start downloads and decodes the theme while the other games are loading, so allow for that.
  const themePlaying = () => p.waitForFunction(() => !!(window.__gb.app as unknown as { menu: unknown }).menu && window.__gb.audio.songTime() > 0.3, undefined, { timeout: 30_000 });
  await p.tap('[data-act=enter]');
  await p.waitForFunction(() => window.__gb.app.session?.song.tutorial && window.__gb.app.session.time > 1, undefined, { timeout: 30_000 });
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
  await p.tap('.card [data-act=quit]');
  await p.waitForSelector('.select');

  // The theme belongs to the title screen only.
  check(await p.evaluate(() => !(window.__gb.app as unknown as { menu: unknown }).menu), 'menu theme: still playing on song select');
  await p.tap('[data-act=home]');
  await themePlaying();
  await p.tap('[data-act=tutorial]');
  await p.waitForFunction(() => window.__gb.app.session?.song.tutorial, undefined, { timeout: 30_000 });
  await p.tap('.hud-skip');
  await p.waitForSelector('.select');

  // The song list scrolls, and picking the last song keeps it in view.
  const last = p.locator('.song').last();
  await last.scrollIntoViewIfNeeded();
  await last.tap();
  const picked = await p.evaluate(() => {
    const row = document.querySelector('.song.on')!.getBoundingClientRect();
    const list = document.querySelector('.songs')!.getBoundingClientRect();
    return { id: window.__gb.save.lastSong, seen: row.top >= list.top - 1 && row.bottom <= list.bottom + 1 };
  });
  check(picked.id === SONGS.at(-1)!.id && picked.seen, `song list: last song not selected or out of view (${JSON.stringify(picked)})`);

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
  await p.tap('[data-act=enter]');
  await themePlaying();
  check(await p.locator('.title [data-act=play-menu]').isVisible(), 'menus: a second visit does not start with the title');
  console.log(`menus                  touch ${first.judge} (${first.err?.toFixed(0)} ms), calibration ${offset} ms, settings kept`);
  await p.context().close();
}

/** Hits and misses can be felt on a phone, unless the player switches that off. */
async function vibration(b: Browser) {
  const p = await open(b, 'vibration', '');
  const cdp = await p.context().newCDPSession(p);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  /** What the phone was told since the last time. */
  const felt = async (what: string, ...want: VibratePattern[]) => {
    const got = JSON.stringify(await p.evaluate(() => window.buzzes.splice(0)));
    check(got === JSON.stringify(want), `vibration: ${what} felt like ${got} instead of ${JSON.stringify(want)}`);
  };
  const due = (t: number) => p.waitForFunction((t) => window.__gb.app.session!.time >= t, t, { polling: 4, timeout: 30_000 });
  /** A note, and where its ball is by now. */
  const note = (i: number) => p.evaluate((i) => {
    const { logic, time } = window.__gb.app.session!, l = logic.notes[i], [x, y] = logic.ball(l, time);
    return { x, y, time, t: l.n.t, end: l.n.end, dir: l.n.dir ?? 0, judge: l.judge, type: l.n.type };
  }, i);
  const first = (type: string) => p.evaluate((type) => window.__gb.app.session!.logic.notes.findIndex((l) => l.n.type === type), type);
  /** Taps a note and returns what that should feel like. */
  const tap = async (i: number) => {
    const { x, y, t } = await note(i);
    await due(t - 0.03);
    await touch('touchStart', { x, y });
    await touch('touchEnd');
    const { judge } = await note(i);
    check(!!judge && judge !== 'miss', `vibration: note ${i} was ${judge}`);
    return judge === 'perfect' ? 18 : 12;
  };
  const enter = async (to: string) => {
    await p.tap('[data-act=enter]');
    await p.tap(`[data-act=${to}]`);
  };
  const playing = () => p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 30_000 });
  const flip = '[data-set=vibration]', on = () => p.isChecked(flip);

  await enter('tutorial');
  await playing();
  await felt('the menu');
  await felt('a tap in the warm-up', await tap(0));
  await p.tap('.hud-skip');
  await p.waitForSelector('.select');
  await felt('Skip', 0);

  await p.tap('.d-easy');
  await p.tap('[data-act=start]');
  await playing();
  await felt('a tap', await tap(0));
  await due((await note(1)).t + 0.25);
  await felt('a miss', [24, 50, 24]);

  const drag = await first('slider'), track = await note(drag);
  await due(track.t - 0.03);
  await touch('touchStart', track);
  const head = (await note(drag)).judge === 'perfect' ? 18 : 12;
  for (let now = await note(drag); now.time < track.end + 0.02; now = await note(drag)) await touch('touchMove', now);
  await touch('touchEnd');
  const tail = await p.evaluate(() => window.__gb.app.session!.logic.board.counts);
  check(tail.miss === 1, `vibration: the drag was dropped (${JSON.stringify(tail)})`);
  await felt('a drag, without its ticks', head, 30);

  const swipe = await first('flick'), arrow = await note(swipe);
  await p.evaluate((t) => window.__gb.app.session!.logic.skipTo(t - 0.001), arrow.t);
  await touch('touchStart', { x: 20, y: 600 });
  await touch('touchEnd');
  await felt('a touch beside everything');
  await due(arrow.t - 0.03);
  await touch('touchStart', arrow);
  await touch('touchMove', { x: arrow.x + Math.cos(arrow.dir) * 60, y: arrow.y + Math.sin(arrow.dir) * 60 });
  await touch('touchEnd');
  await felt('a flick', 30);
  await p.tap('[data-act=pause]');
  await felt('pausing', 0);
  await p.tap('.card [data-act=quit]');
  await p.waitForSelector('.select');
  await felt('quitting', 0);

  await p.tap('[data-act=settings]');
  check(await on(), 'vibration: off at first');
  await p.tap(flip);
  await felt('switching it off');
  await p.tap(flip);
  await felt('switching it on', 30);
  await p.tap(flip);
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await enter('settings');
  check(!(await on()), 'vibration: on again after a reload');
  await p.tap('[data-act=close-settings]');
  await p.tap('[data-act=play-menu]');
  await p.tap('[data-act=start]');
  await playing();
  await tap(0);
  await due((await note(1)).t + 0.25);
  check((await note(1)).judge === 'miss', 'vibration: nothing was missed with it off');
  await p.tap('[data-act=pause]');
  await felt('a song with it off');
  await p.context().close();

  const mouse = await open(b, 'vibration, mouse', '', undefined, {}, false);
  await mouse.click('[data-act=enter]');
  await mouse.click('[data-act=settings]');
  check((await mouse.locator(flip).count()) === 0 && (await mouse.locator('[data-set=noFail]').count()) === 1, 'vibration: a computer has a switch for it');
  await mouse.context().close();

  // The scripted thumb on a phone: one that hits everything, and one that misses everything.
  await Promise.all(['perfect', 'none'].map(async (auto) => {
    const q = await open(b, `vibration, ${auto}`, `?auto=${auto}&song=gold-shoes&diff=easy&from=80`);
    await q.waitForSelector('.results', { timeout: 60_000 });
    const seen = await q.evaluate(() => ({ judged: window.__gb.app.session!.logic.board.judged, buzzes: window.buzzes.length }));
    check(seen.judged > 3 && seen.buzzes === 0, `vibration: the test player (${auto}): ${JSON.stringify(seen)}`);
    await q.context().close();
  }));
  console.log('vibration              taps, drags, flicks and misses, off for good, none for a mouse and the test player');
}

/** Lists and volume sliders follow a held mouse button and a finger, and a drag never presses what is under it. */
async function drags(b: Browser) {
  const p = await open(b, 'drags', '', undefined, { settings: { quality: 'low', music: 0.5, sfx: 0.5 } });
  const cdp = await p.context().newCDPSession(p);
  type Point = { x: number; y: number };
  /** `wait`: how long to hold still before letting go. After a while there is no glide. */
  const mouse = async (from: Point, dx: number, dy: number, wait = 0) => {
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
    if (wait) await p.waitForTimeout(wait);
    await p.mouse.up();
  };
  const finger = async (from: Point, dx: number, dy: number) => {
    const at = (u: number) => [{ x: from.x + dx * u, y: from.y + dy * u }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const middle = async (selector: string): Promise<Point> => {
    const r = (await p.locator(selector).boundingBox())!;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const scrolled = (selector: string) => p.evaluate((s) => { const el = document.querySelector(s)!; return el.scrollTop + el.scrollLeft; }, selector);
  const moves = async (what: string, selector: string, by: number) => {
    await p.waitForTimeout(200);
    const now = await scrolled(selector);
    check(now >= by, `drags: ${what} moved by ${now} px instead of ${by} or more`);
  };
  /** Back to the start, once a glide is over. */
  const rewind = async (selector: string) => {
    for (let before = -1, now = await scrolled(selector); now !== before; now = await scrolled(selector)) {
      before = now;
      await p.waitForTimeout(150);
    }
    await p.evaluate((s) => document.querySelector(s)!.scrollTo(0, 0), selector);
  };

  await p.tap('[data-act=enter]');
  await p.tap('[data-act=settings]');
  const volume = () => p.evaluate(() => window.__gb.save.settings.music);
  const slider = await middle('[data-set=music]');
  // From the upper edge of the row, not from the knob.
  await mouse({ x: slider.x, y: slider.y - 25 }, 40, 0);
  const loud = await volume();
  check(loud > 0.6, `drags: the mouse set the volume to ${loud}`);
  await finger({ x: slider.x + 40, y: slider.y }, -40, 120);
  const quiet = await volume();
  check(quiet < loud - 0.1 && (await scrolled('.settings .list')) === 0, `drags: a steep drag set the volume from ${loud} to ${quiet} and scrolled by ${await scrolled('.settings .list')} px`);
  // This one starts on a switch.
  const settings = () => p.evaluate(() => JSON.stringify(window.__gb.save.settings));
  const before = await settings();
  await mouse(await middle('[data-set=noFail]'), 0, -60);
  await moves('settings by mouse', '.settings .list', 50);
  check((await settings()) === before, 'drags: dragging the settings changed one');
  await p.tap('[data-act=close-settings]');

  await p.tap('[data-act=play-menu]');
  const song = () => p.evaluate(() => (document.querySelector('.song.on') as HTMLElement).dataset.i);
  await rewind('.songs');
  const first = await song(), list = await middle('.songs');
  await mouse(list, 0, -90);
  await moves('song list by mouse', '.songs', 80);
  check((await song()) === first, 'drags: dragging the list picked a song');
  await rewind('.songs');
  await mouse(list, 0, -90, 150);
  check(Math.abs((await scrolled('.songs')) - 90) < 2, `drags: the list is ${await scrolled('.songs')} px down after a drag of 90`);
  // A click right after a drag counts.
  await p.mouse.click(list.x, list.y);
  await p.waitForTimeout(100);
  check((await song()) !== first, 'drags: a click after a drag did not pick a song');
  await rewind('.songs');
  await finger(list, 0, -90);
  await moves('song list by finger', '.songs', 50);
  await p.tap('[data-act=home]');

  await p.tap('[data-act=style]');
  const look = () => p.evaluate(() => JSON.stringify([window.__gb.save.outfit, (window.__gb.app as unknown as { trial: unknown }).trial]));
  for (const row of ['#pieces', '#colours']) {
    await rewind(row);
    const had = await look();
    await mouse(await middle(row), -100, 0);
    await moves(`${row} by mouse`, row, 80);
    check((await look()) === had, `drags: dragging ${row} changed her look`);
  }
  console.log('drags                  lists and sliders follow the mouse and a finger');
  await p.context().close();
}

/** New players get from one tap to the warm-up and can skip it. They start on the street, with one hand and the new look. Whoever played before is moved there once, and can go back. */
async function firstStart(b: Browser) {
  const list = async (p: Page, when: string, mode: string) => {
    await p.waitForSelector('.select');
    const at = await p.evaluate(() => ({ mode: document.querySelector('.kinds .on')!.textContent, offers: document.querySelectorAll('[data-act=hands]').length, hands: window.__gb.app.field.layout.hands, fits: [...document.querySelectorAll('.kinds button')].every((x) => x.scrollWidth <= x.clientWidth) }));
    check(JSON.stringify(at) === JSON.stringify({ mode, offers: 0, hands: 1, fits: true }), `first start, ${when}: ${JSON.stringify(at)}`);
  };
  const start = async (p: Page, when: string, mode: string) => {
    await p.tap('[data-act=enter]');
    await p.tap('[data-act=play-menu]');
    await list(p, when, mode);
  };
  const look = async (p: Page, when: string) => {
    await expectClothes(p, `first start, ${when}`, 'tee short_pants sneakers gloves tee_tucked', 'tee none shorts sneakers none gloves');
    const seen = await p.evaluate(() => {
      const { model } = window.__gb.app.stage.dancer as unknown as { model: { dyes: Map<string, { uMain: { value: { getHexString(): string } } }> } };
      const { outfit } = window.__gb.save;
      return [outfit.hair, outfit.hairColour, ...['tee', 'shorts', 'gloves'].map((n) => model.dyes.get(n)!.uMain.value.getHexString())].join(' ');
    });
    check(seen === 'bob black f5e08a 5b7eae 45434a', `first start, ${when}: she looks like ${seen}`);
  };
  const p = await open(b, 'first start', '', { width: 320, height: 568 }, { ...UNMARKED, tutorialDone: false });
  await look(p, 'new');
  await p.tap('[data-act=enter]');
  await p.waitForFunction(() => window.__gb.app.session?.song.tutorial && document.querySelector('.hud-caption.on'), undefined, { timeout: 30_000 });
  const skip = await p.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect(), b = box('.hud-skip');
    // Touches on the field count as playing.
    window.__gb.app.field.el.addEventListener('pointerdown', () => { document.title = 'played'; });
    return { size: Math.min(b.width, b.height), inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0, covers: ['.hp', '.hud-top [data-act=pause]', '.hud-caption'].filter((s) => { const o = box(s); return b.left < o.right && o.left < b.right && b.top < o.bottom && o.top < b.bottom; }) };
  });
  check(skip.size >= 44 && skip.inside && !skip.covers.length, `first start: the Skip button: ${JSON.stringify(skip)}`);
  await p.tap('.hud-skip');
  await list(p, 'skipped', 'Street');
  check((await p.title()) !== 'played', 'first start: a tap on Skip was played');
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await start(p, 'second visit', 'Street');
  await p.context().close();

  const best = { 'gold-shoes:easy:duo': { score: 5, rank: 'B', accuracy: 0.8, fullCombo: false } };
  const q = await open(b, 'first start', '', undefined, { ...UNMARKED, outfit: { ...SETTLED.outfit, hair: 'braid' }, tutorialDone: true, mode: 'dance', hands: 2, best });
  await look(q, 'played before');
  await start(q, 'played before', 'Street');
  await q.tap('[data-m=dance]');
  await q.reload();
  await q.waitForFunction(() => !!window.__gb);
  await start(q, 'back to dancing', 'Dance');
  check(await q.evaluate(() => window.__gb.save.best['gold-shoes:easy:duo']?.score === 5), 'first start: a score for two hands is gone');
  console.log('first start            one tap to the warm-up, skipped for good, street, one hand and the new look, once');
  await q.context().close();
}

/** A new player whose warm-up can't be fetched: early, which nobody may notice, and after the tap, which needs a message and a way on. */
async function failedFirst(b: Browser) {
  const warmUp = '**/songs/warm-up/*', name = 'failed first start';
  const playing = (p: Page) => p.waitForFunction(() => window.__gb.app.session?.song.tutorial && window.__gb.app.session.time > 0, undefined, { timeout: 30_000 });
  const p = await wardrobe(b, name, { tutorialDone: false }, warmUp);
  await p.waitForTimeout(500);
  check(!(await p.locator('#toast.on').count()), `${name}: a message about the early download`);
  await p.unroute(warmUp);
  await p.tap('[data-act=enter]');
  await playing(p);
  await p.context().close();

  const q = await wardrobe(b, name, { tutorialDone: false }, '**/songs/**');
  const enter = async () => {
    await q.tap('[data-act=enter]');
    await q.waitForSelector('.title [data-act=play-menu]', { timeout: 30_000 });
    // The theme fails as well, but the message is about the warm-up.
    await q.waitForTimeout(300);
    const text = await q.textContent('#toast.on', { timeout: 1000 }).catch(() => '');
    check(text === 'The warm-up could not be loaded. Check the connection and try again.' && !(await q.locator('#hud').isVisible()), `${name}: the message is "${text}"`);
  };
  await enter();
  await q.reload();
  await q.waitForFunction(() => !!window.__gb);
  // Nobody has skipped anything, so the warm-up is still the first thing to come.
  await enter();
  await q.unroute('**/songs/**');
  await q.tap('[data-act=tutorial]');
  await playing(q);
  await q.tap('.hud-skip');
  await q.waitForSelector('.select');
  await q.tap('[data-act=home]');
  check(await q.locator('.title .daily').isVisible(), `${name}: the title still treats them as new`);
  await q.context().close();
  console.log('failed first start     early failure unnoticed, later one leads to the title, second try works');
}

/** Dresses her, and expects to find her like that after a reload. */
async function style(b: Browser) {
  // In the menus of a fight she boxes, and may never face the front for long.
  const p = await open(b, 'style', '', { width: 390, height: 844 }, { mode: 'dance' });
  /** Meshes on show, and the bones of her hairstyle. */
  const look = () => p.evaluate(() => {
    const { model } = window.__gb.app.stage.dancer as unknown as { model: { shows: Set<string>; bones: Map<string, unknown>; dyes: Map<string, { uMain: { value: { getHexString(): string } } }> } };
    return { on: [...model.shows], bones: [...model.bones.keys()], tee: model.dyes.get('tee')!.uMain.value.getHexString() };
  });
  const wears = async (when: string) => {
    const l = await look();
    check(l.bones.some((n) => n.startsWith('pony')), `style, ${when}: no ponytail`);
    check(l.on.includes('tee') && !l.on.includes('cami') && l.on.includes('skin_shoes') && !l.on.includes('sneakers'), `style, ${when}: shows ${l.on}`);
    check(l.tee === 'ee8a78', `style, ${when}: the T-shirt is #${l.tee}`);
  };
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=style]');
  await p.tap('[data-act=piece][data-id=ponytail]');
  await p.waitForFunction(() => window.__gb.save.outfit.hair === 'ponytail');
  await p.tap('[data-act=colour][data-id=mint]');
  await p.tap('[data-tab=top]');
  await p.tap('[data-act=colour][data-id=coral]');
  await p.tap('[data-tab=shoes]');
  await p.tap('[data-act=piece][data-id=none]');
  check((await p.locator('.rack .on').count()) === 1 && (await p.locator('#colours button').count()) === 0, 'style: bare feet still offer colours');
  await wears('at once');
  // Dragging beside the rows turns her.
  await p.mouse.move(150, 300);
  await p.mouse.down();
  await p.mouse.move(250, 300, { steps: 4 });
  await p.mouse.up();
  check(await p.evaluate(() => Math.abs(window.__gb.app.stage.dancer.facing - 1.2) < 0.01), 'style: dragging did not turn her');
  await p.tap('[data-act=close-style]');
  await p.waitForFunction(() => Math.abs(window.__gb.app.stage.dancer.facing) < 0.01, undefined, { timeout: 8000 });
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await wears('after a reload');
  const kept = await p.evaluate(() => window.__gb.save.outfit);
  check(kept.hairColour === 'mint' && kept.worn.bottom === 'pants', `style: not kept after a reload (${JSON.stringify(kept)})`);
  console.log('style                  hair, clothes and colours kept');
  await p.context().close();
}

/** A hairstyle that fails to download: she keeps hers, and the next try works. */
async function failedHair(b: Browser) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript((start) => localStorage.getItem('glidebeat.v1') ?? localStorage.setItem('glidebeat.v1', JSON.stringify(start)), { ...SETTLED, outfit: undefined });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`failed hair: ${e.message.slice(0, 200)}`));
  await p.goto(base);
  await p.waitForSelector('[data-act=enter]');
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=style]');
  await p.route('**/ponytail*.glb', (r) => r.abort());
  await p.tap('[data-act=piece][data-id=ponytail]');
  await p.waitForSelector('#toast.on');
  const chosen = () => p.evaluate(() => [window.__gb.save.outfit.hair, document.querySelector<HTMLElement>('#pieces .on')!.dataset.id].join());
  check((await chosen()) === 'bob,bob', `failed hair: ${await chosen()} chosen`);
  await p.unroute('**/ponytail*.glb');
  await p.tap('[data-act=piece][data-id=ponytail]');
  await p.waitForFunction(() => window.__gb.save.outfit.hair === 'ponytail');
  check((await chosen()) === 'ponytail,ponytail', `failed hair, second try: ${await chosen()} chosen`);
  console.log('failed hair            she keeps hers, second try works');
  await ctx.close();
}

/** A dress from the first tap to the last: it takes pants and T-shirt off, stays after a reload, and gives them back. */
async function dress(b: Browser) {
  const p = await open(b, 'dress', '', { width: 360, height: 640 });
  const is = (when: string, shows: string, saves: string) => expectClothes(p, `dress, ${when}`, shows, saves);
  await p.tap('[data-act=enter]');
  await toStyle(p, 'dress');
  check(await p.evaluate(() => { const t = document.querySelector('.tabs')!; return t.scrollWidth <= t.clientWidth && [...t.children].every((c) => c.scrollWidth <= c.clientWidth); }), 'dress: the tabs do not fit a small phone');
  await pick(p, 'sundress');
  await is('put on', 'sundress shorts sneakers', 'tee sundress pants sneakers none');
  await p.tap('[data-act=colour][data-id=navy]');
  await p.tap('[data-tab=top]');
  check((await p.locator('.rack .on').count()) === 0, 'dress: a top is marked too');
  await p.tap('[data-tab=bottom]');
  await pick(p, 'pants');
  await p.tap('[data-tab=shoes]');
  await pick(p, 'sandals');
  await is('with pants', 'sundress pants sandals', 'tee sundress pants sandals pants');
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await is('after a reload', 'sundress pants sandals', 'tee sundress pants sandals pants');
  check(await p.evaluate(() => window.__gb.save.outfit.colours.sundress === 'navy'), 'dress: colour not kept after a reload');
  await p.tap('[data-act=enter]');
  // The keyboard does the rest, and keeps its place.
  await toStyle(p, 'bottom');
  await p.focus('[data-act=piece][data-id=none]');
  await p.keyboard.press('Enter');
  await is('without pants', 'sundress shorts sandals', 'tee sundress pants sandals none');
  await p.focus('[data-tab=dress]');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Shift+Tab');
  await p.focus('[data-act=piece][data-id=none]');
  await p.keyboard.press('Space');
  await is('taken off', 'tee pants sandals', 'tee none pants sandals none');
  check(await p.evaluate(() => document.activeElement?.matches('[data-act=piece][data-id=none].on') ?? false), 'dress: the focus was lost');
  await pick(p, 'sundress');
  await is('put on again', 'sundress shorts sandals', 'tee sundress pants sandals none');
  await p.tap('[data-tab=top]');
  await pick(p, 'none');
  await is('taken off for a top', 'cami pants sandals', 'none none pants sandals none');
  console.log('dress                  on, with pants, after a reload, and off again');
  await p.context().close();
}

const CLOTHES = (id: string) => `**/${id}*.glb`;
const ATHLETIC = { worn: { top: 'sports', dress: 'none', bottom: 'shorts', shoes: 'boots', gloves: 'gloves' }, under: 'none', colours: { shorts: 'denim', gloves: 'sky' } };

/** The athletic outfit piece by piece, what the pieces do to each other, and a dress over it. */
async function athletic(b: Browser) {
  const p = await open(b, 'athletic', '', { width: 360, height: 740 });
  const is = (when: string, shows: string, saves: string) => expectClothes(p, `athletic, ${when}`, shows, saves);
  const choose = async (tab: string, id: string) => {
    await p.tap(`[data-tab=${tab}]`);
    await pick(p, id);
  };
  await p.tap('[data-act=enter]');
  await toStyle(p, 'gloves');
  check(await p.evaluate(() => [...document.querySelectorAll('.tabs button')].every((c) => { const { width, height } = c.getBoundingClientRect(); return width >= 43.9 && height >= 43.9 && c.scrollWidth <= c.clientWidth; })), 'athletic: a tab is too small');
  await is('at first', 'tee pants sneakers', 'tee none pants sneakers none');
  await choose('bottom', 'shorts');
  await is('T-shirt with shorts', 'tee short_pants sneakers tee_tucked', 'tee none shorts sneakers none');
  await choose('bottom', 'pants');
  await is('T-shirt with long pants', 'tee pants sneakers', 'tee none pants sneakers none');
  await choose('top', 'sports');
  await is('sports top with long pants', 'sports pants sneakers pants_waist', 'sports none pants sneakers none');
  await choose('shoes', 'boots');
  await is('boots under long pants', 'sports pants boots pants_waist boots_slim', 'sports none pants boots none');
  await choose('bottom', 'shorts');
  await p.tap('[data-act=colour][data-id=denim]');
  await choose('gloves', 'gloves');
  await p.tap('[data-act=colour][data-id=sky]');
  const whole = ['sports short_pants boots gloves', 'sports none shorts boots none gloves'] as const;
  await is('all of it', ...whole);
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await is('after a reload', ...whole);
  const colours = await p.evaluate(() => { const { shorts, gloves } = window.__gb.save.outfit.colours; return `${shorts} ${gloves}`; });
  check(colours === 'denim sky', `athletic: colours ${colours} after a reload`);
  await p.tap('[data-act=enter]');
  await toStyle(p, 'dress');
  await pick(p, 'sundress');
  await is('dress on', 'sundress shorts boots gloves', 'sports sundress shorts boots none gloves');
  await p.tap('[data-tab=bottom]');
  const offered = (await p.locator('#pieces button').allTextContents()).join();
  check(offered === 'None,Pants', `athletic: ${offered} offered under a dress`);
  await pick(p, 'pants');
  await is('pants under the dress', 'sundress pants boots gloves boots_slim', 'sports sundress shorts boots pants gloves');
  await choose('dress', 'none');
  await is('dress off', 'sports short_pants boots gloves', 'sports none shorts boots pants gloves');
  await choose('gloves', 'none');
  await is('gloves off', 'sports short_pants boots', 'sports none shorts boots pants');
  await choose('gloves', 'gloves');
  await is('gloves on again', 'sports short_pants boots gloves', 'sports none shorts boots pants gloves');
  await p.tap('[data-act=close-style]');
  await p.tap('[data-act=play-menu]');
  await p.tap('[data-act=start]');
  await p.waitForFunction(() => (window.__gb.app.session?.time ?? -9) > 1, undefined, { timeout: 30_000 });
  await is('in a song', 'sports short_pants boots gloves', 'sports none shorts boots pants gloves');
  console.log('athletic               piece by piece, tucked and loose, after a reload, under a dress, in a song');
  await p.context().close();
}

/** Several pieces on their way at once: each tab waits for its own, and the newest choice in it counts. */
async function slowClothes(b: Browser) {
  const p = await wardrobe(b, 'slow clothes'), arrive: Record<string, () => void> = {};
  for (const id of ['sports', 'shorts', 'boots', 'gloves']) {
    const gate = new Promise<void>((r) => { arrive[id] = r; });
    await p.route(CLOTHES(id), async (r) => { await gate; await r.continue(); });
  }
  const is = (when: string, shows: string, saves: string) => expectClothes(p, `slow clothes, ${when}`, shows, saves);
  const busy = () => p.evaluate(() => document.querySelector<HTMLElement>('#pieces [aria-busy]')?.dataset.id ?? '');
  await p.tap('[data-act=enter]');
  await toStyle(p, 'gloves');
  await pick(p, 'gloves');
  await p.tap('[data-tab=top]');
  await pick(p, 'sports');
  await p.tap('[data-tab=shoes]');
  await pick(p, 'boots');
  for (const [tab, id] of [['gloves', 'gloves'], ['top', 'sports'], ['shoes', 'boots']]) {
    await p.tap(`[data-tab=${tab}]`);
    check((await busy()) === id, `slow clothes: ${await busy() || 'nothing'} is on its way in ${tab}`);
  }
  await is('at first', 'tee pants sneakers', 'tee none pants sneakers none');
  // Another pair of shoes instead, which is there at once. The rest still comes, in any order.
  await pick(p, 'none');
  arrive.boots();
  arrive.sports();
  await is('top arrived', 'sports pants skin_shoes pants_waist', 'sports none pants none none');
  arrive.gloves();
  await is('gloves arrived', 'sports pants skin_shoes gloves pants_waist', 'sports none pants none none gloves');
  // Shorts chosen before a dress arrive while she wears it, and are hers when it comes off.
  await p.tap('[data-tab=bottom]');
  await pick(p, 'shorts');
  await p.tap('[data-tab=dress]');
  await pick(p, 'sundress');
  await is('dress before the shorts', 'sundress shorts skin_shoes gloves', 'sports sundress pants none none gloves');
  arrive.shorts();
  await is('shorts arrived', 'sundress shorts skin_shoes gloves', 'sports sundress shorts none none gloves');
  await pick(p, 'none');
  await is('dress off', 'sports short_pants skin_shoes gloves', 'sports none shorts none none gloves');
  console.log('slow clothes           every tab waits for its own piece, the newest choice counts');
  await p.context().close();
}

/** Clothes that fail to download, one at a time and all of them at the start of the game. */
async function failedClothes(b: Browser) {
  const files = ['sports', 'shorts', 'boots', 'gloves'].map(CLOTHES);
  let p = await wardrobe(b, 'failed clothes', {}, ...files);
  await p.tap('[data-act=enter]');
  for (const [tab, id] of [['top', 'sports'], ['bottom', 'shorts'], ['shoes', 'boots'], ['gloves', 'gloves']]) {
    await (id === 'sports' ? toStyle(p, tab) : p.tap(`[data-tab=${tab}]`));
    const before = await p.getAttribute('#pieces .on', 'data-id'), name = await p.locator(`[data-act=piece][data-id=${id}]`).textContent();
    await pick(p, id);
    await p.waitForFunction((n) => document.querySelector('#toast.on')?.textContent?.startsWith(`${n} could not be loaded`), name, { timeout: 8000 });
    await expectClothes(p, `failed ${id}`, 'tee pants sneakers', 'tee none pants sneakers none');
    check((await p.getAttribute('#pieces .on', 'data-id')) === before, `failed ${id}: still marked as chosen`);
  }
  // The end of the pants under a sports top is in the file of the top.
  await p.unroute(files[0]);
  await p.tap('[data-tab=top]');
  await pick(p, 'sports');
  await expectClothes(p, 'failed clothes, second try', 'sports pants sneakers pants_waist', 'sports none pants sneakers none');
  await p.context().close();

  p = await wardrobe(b, 'failed clothes at the start', { outfit: ATHLETIC }, ...files);
  await p.waitForSelector('#toast.on');
  const said = await p.textContent('#toast');
  check(!!said?.startsWith('Sports top, Shorts, Boots and Gloves could not'), `failed clothes at the start: "${said}"`);
  await expectClothes(p, 'failed clothes at the start', 'cami shorts skin_shoes', 'sports none shorts boots none gloves');
  await p.tap('[data-act=enter]');
  for (const file of files) await p.unroute(file);
  await toStyle(p, 'top');
  await expectClothes(p, 'failed clothes at the start, second try', 'sports short_pants boots gloves', 'sports none shorts boots none gloves');
  await p.context().close();

  for (const [id, shows] of [['sports', 'cami pants boots gloves boots_slim'], ['boots', 'sports pants skin_shoes gloves pants_waist']]) {
    p = await wardrobe(b, `no ${id} at the start`, { outfit: { ...ATHLETIC, worn: { ...ATHLETIC.worn, bottom: 'pants' } } }, CLOTHES(id));
    await expectClothes(p, `no ${id} at the start`, shows, 'sports none pants boots none gloves');
    await p.context().close();
  }
  console.log('failed clothes         she keeps what she has on, and starts in what is there');
}

/** What she chooses while a dress is still on its way. */
async function slowDress(b: Browser) {
  let arrive = () => {};
  const visit = async (name: string) => {
    const p = await wardrobe(b, `slow dress, ${name}`), gate = new Promise<void>((r) => { arrive = r; });
    await p.route('**/sundress*.glb', async (r) => { await gate; await r.continue(); });
    await p.tap('[data-act=enter]');
    await toStyle(p, 'dress');
    await pick(p, 'sundress');
    check((await p.getAttribute('#pieces .on', 'aria-busy')) === 'true', `slow dress, ${name}: nothing says that it is on its way`);
    await expectClothes(p, `slow dress, ${name}, at first`, 'tee pants sneakers', 'tee none pants sneakers none');
    return { p, is: (shows: string, saves: string) => expectClothes(p, `slow dress, ${name}`, shows, saves) };
  };
  {
    const { p, is } = await visit('then shoes');
    await p.tap('[data-tab=shoes]');
    await pick(p, 'sandals');
    await is('tee pants sandals', 'tee none pants sandals none');
    await p.tap('[data-tab=bottom]');
    arrive();
    await is('sundress shorts sandals', 'tee sundress pants sandals none');
    check((await p.getAttribute('#pieces .on', 'data-id')) === 'none', 'slow dress, then shoes: the open tab still shows the old bottom');
    await p.context().close();
  }
  {
    const { p, is } = await visit('then a top');
    await p.tap('[data-tab=top]');
    await pick(p, 'none');
    arrive();
    await p.waitForTimeout(1200);
    await is('cami pants sneakers', 'none none pants sneakers none');
    await p.context().close();
  }
  {
    // She doesn't change in the middle of a song, where that would cost a few frames.
    const { p, is } = await visit('then a song');
    await p.tap('[data-act=close-style]');
    await p.tap('[data-act=play-menu]');
    await p.tap('[data-act=start]');
    await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 30_000 });
    arrive();
    await p.waitForTimeout(1200);
    await is('tee pants sneakers', 'tee none pants sneakers none');
    await p.tap('[data-act=pause]');
    await p.tap('.card [data-act=quit]');
    await is('sundress shorts sneakers', 'tee sundress pants sneakers none');
    await p.context().close();
  }
  console.log('slow dress             arrives after shoes and after a song, not after a top');
}

/** A dress that fails to download, on the style screen and at the start of the game. */
async function failedDress(b: Browser) {
  const file = '**/sundress*.glb';
  let p = await wardrobe(b, 'failed dress', {}, file);
  await p.tap('[data-act=enter]');
  await toStyle(p, 'dress');
  await pick(p, 'sundress');
  await p.waitForSelector('#toast.on');
  await expectClothes(p, 'failed dress', 'tee pants sneakers', 'tee none pants sneakers none');
  check((await p.getAttribute('#pieces .on', 'data-id')) === 'none', 'failed dress: still marked as chosen');
  await p.unroute(file);
  await pick(p, 'sundress');
  await expectClothes(p, 'failed dress, second try', 'sundress shorts sneakers', 'tee sundress pants sneakers none');
  await p.context().close();

  // She starts in what she wore before, and gets the dress on the style screen.
  p = await wardrobe(b, 'failed dress at the start', { outfit: { worn: { top: 'none', dress: 'sundress', bottom: 'pants', shoes: 'sneakers' }, under: 'pants' } }, file);
  await p.waitForSelector('#toast.on');
  await expectClothes(p, 'failed dress at the start', 'cami pants sneakers', 'none sundress pants sneakers pants');
  await p.tap('[data-act=enter]');
  await p.unroute(file);
  await toStyle(p, 'dress');
  await expectClothes(p, 'failed dress at the start, second try', 'sundress pants sneakers', 'none sundress pants sneakers pants');
  await p.context().close();
  console.log('failed dress           she keeps her clothes, second try works, also after a start without it');
}

/** Data from before there was a shop: everybody starts with the first look, and scores and settings stay. */
async function oldSave(b: Browser) {
  const best = { score: 812345, rank: 'A', accuracy: 0.93, fullCombo: true };
  const p = await open(b, 'old save', '', undefined, { ...UNMARKED, style: { hair: 'bob', topColor: 'cherry' }, outfit: { hair: 'mohawk', worn: { top: 'none', shoes: 7 } }, best: { 'last-bell:hard': best }, settings: { quality: 'low', offset: 25 }, lastSong: 9, lastDifficulty: 'hard', tutorialDone: true });
  const kept = await p.evaluate(() => window.__gb.save);
  check(JSON.stringify([kept.outfit.hair, kept.outfit.worn, kept.xp, kept.gold, kept.owned]) === '["bob",{"top":"tee","dress":"none","bottom":"shorts","shoes":"sneakers","gloves":"gloves"},0,0,[]]', `old save: ${JSON.stringify(kept)}`);
  check(!('style' in kept) && JSON.stringify(kept.best['last-bell:hard']) === JSON.stringify(best) && kept.settings.offset === 25 && kept.lastDifficulty === 'hard', `old save: ${JSON.stringify(kept)}`);
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  await p.waitForSelector('.select');
  check((await p.textContent('.kinds .on')) === 'Street', 'old save: does not start with the street');
  // Its scores are from dances, so they are listed there.
  await p.tap('[data-m=dance]');
  // The last song used to be saved by its place in a list that has changed since.
  const [on, rank] = [await p.textContent('.song.on b'), await p.textContent('.song.on .rank')];
  check(kept.lastSong === 'last-bell' && on === 'Last Bell' && rank === 'A', `old save: ${kept.lastSong} was picked, the list shows ${on} with rank ${rank}`);
  await p.context().close();
  console.log('old save               scores and settings kept, a fresh start for the rest');
}

/** From a reward to a new pair of trousers: XP and gold, a new level, trying on, buying, and what stays locked. */
async function progress(b: Browser) {
  const p = await open(b, 'progress', '', { width: 360, height: 640 }, { ...UNMARKED, defaults: 2, xp: 100, gold: 180 });
  const has = () => p.evaluate(() => { const { xp, gold, owned, outfit } = window.__gb.save; return { xp, gold, owned: owned.join(), hair: outfit.hair, bottom: outfit.worn.bottom }; });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=play-menu]');
  // A locked song can be heard, but not played.
  await p.locator('.song.locked').first().tap();
  check((await p.locator('.song.locked').count()) === SONGS.length - 3 && (await p.locator('[data-act=start]').count()) === 0, 'progress: locked songs can be started');
  await p.evaluate(() => (window.__gb.app as unknown as { act(a: string, el: HTMLElement): void }).act('start', document.body));
  await p.waitForTimeout(400);
  check(await p.evaluate(() => window.__gb.app.screen === 'select' && window.__gb.save.lastSong === ''), 'progress: a locked song started');

  // The last notes of a song, played by touches that count.
  await p.evaluate((song) => void (window.__gb.app as unknown as { play(s: unknown, d: string, from: number): Promise<void> }).play(song, 'easy', 80), SONGS[0]);
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 45_000 });
  await p.evaluate(() => {
    const { app } = window.__gb, s = app.session!, l = app.field.layout, field = app.field.el, todo = s.logic.notes.filter((n) => n.state === 'idle' && n.n.type === 'tap');
    const timer = setInterval(() => {
      if (!todo.length) return clearInterval(timer);
      if (s.time < todo[0].n.t) return;
      const { n } = todo.shift()!, box = field.getBoundingClientRect(), at = { pointerId: 5, clientX: box.left + l.ox + n.x * l.w, clientY: box.top + l.oy + n.y * l.h, bubbles: true, cancelable: true };
      field.dispatchEvent(new PointerEvent('pointerdown', at));
      field.dispatchEvent(new PointerEvent('pointerup', at));
    }, 4);
  });
  await p.waitForSelector('.results', { timeout: 60_000 });
  const board = await p.evaluate(() => { const { kos, coins } = window.__gb.app.session!.logic.board; return { kos, coins }; });
  const won = await has();
  const lines = await p.locator('.gain').evaluateAll((all) => all.map((x) => ['.x', '.g'].map((c) => Number(x.querySelector(c)!.textContent!.replace(/\D/g, '') || 0))));
  const [xp, gold] = [0, 1].map((k) => lines.reduce((sum, line) => sum + line[k], 0));
  check(board.kos > 3 && lines[0][0] === board.kos && lines[0][1] === board.coins && lines.length > 1, `progress: ${JSON.stringify({ board, lines })}`);
  check(xp >= 20 && won.xp === 100 + xp && won.gold === 180 + gold + 100, `progress: ${JSON.stringify(won)} after ${xp} XP and ${gold} gold`);
  await p.waitForSelector('.levelup', { timeout: 15_000 });
  const shown = await p.evaluate(() => ['level', 'gold'].map((k) => document.querySelector(`#reward [data-r=${k}]`)!.textContent!.replace(',', '')).join());
  check(shown === `2,${won.gold}` && (await p.textContent('.levelup'))!.includes(SONGS[3].title), `progress: the results show ${shown}, ${await p.textContent('.levelup')}`);
  await p.tap('[data-act=close-level]');
  await p.tap('[data-act=to-select]');
  await p.waitForSelector('.select');
  check((await p.locator('.song.new').count()) === 1 && (await p.locator('.song.locked').count()) === SONGS.length - 4, 'progress: the new song is not marked');

  // Enough for the pants, whatever the run brought in.
  await p.evaluate(() => { window.__gb.save.gold = 350; });
  await p.tap('[data-act=home]');
  await toStyle(p, 'bottom');
  await pick(p, 'pants');
  await expectClothes(p, 'progress, trying on', 'tee pants sneakers gloves', 'tee none shorts sneakers none gloves');
  await p.tap('[data-act=close-style]');
  await expectClothes(p, 'progress, not bought', 'tee short_pants sneakers gloves tee_tucked', 'tee none shorts sneakers none gloves');
  await toStyle(p, 'hair');
  await pick(p, 'long');
  await p.waitForSelector('#buy-bar button:disabled');
  await p.tap('[data-act=untry]');
  await p.waitForFunction(() => (window.__gb.app.stage.dancer as unknown as { style: string }).style === 'bob');
  await p.tap('[data-tab=bottom]');
  await pick(p, 'pants');
  await p.tap('[data-act=buy]');
  await expectClothes(p, 'progress, bought', 'tee pants sneakers gloves', 'tee none pants sneakers none gloves');
  // The next colour is more than what is left.
  await p.tap('[data-act=colour][data-id=black]');
  check((await p.textContent('#buy-bar'))!.includes('70 gold short'), `progress: ${await p.textContent('#buy-bar')}`);
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  const end = await has();
  check(JSON.stringify(end) === JSON.stringify({ xp: won.xp, gold: 50, owned: 'piece:pants', hair: 'bob', bottom: 'pants' }), `progress: ${JSON.stringify(end)} after a reload`);
  await expectClothes(p, 'progress, after a reload', 'tee pants sneakers gloves', 'tee none pants sneakers none gloves');
  console.log(`progress               ${xp} XP and ${gold} gold, level 2, pants bought`);
  await p.context().close();
}

/** Today's song: on the title and in the list, paid once when it is played with a C or better, and kept. */
async function daily(b: Browser) {
  const day = dayOf();
  const p = await open(b, 'daily', '', { width: 360, height: 640 }, { daily: { day, song: SONGS[0].id, done: day - 1, streak: 2 } });
  const card = () => p.locator('.daily').innerText().then((t) => t.replace(/\s+/g, ' '));
  const enter = async () => {
    await p.tap('[data-act=enter]');
    await p.waitForSelector('.daily');
  };
  /** The end of today's song, left alone or played by the test player. The app forgets the player, so the run counts. */
  const run = async (bot: 'perfect' | null) => {
    await p.evaluate(([song, bot]) => {
      const app = window.__gb.app as unknown as { bot: unknown; play(s: unknown, d: string, from: number): Promise<void> };
      app.bot = bot;
      void app.play(song, 'easy', 80);
    }, [SONGS[0], bot] as const);
    await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 45_000 });
    await p.evaluate(() => { (window.__gb.app as unknown as { bot: unknown }).bot = null; });
    await p.waitForSelector('.results', { timeout: 60_000 });
    const lines = (await p.locator('.gain').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.startsWith('Daily'));
    return { lines: lines.join(), ...(await p.evaluate(() => window.__gb.save.daily)) };
  };
  const leave = () => p.evaluate(() => (window.__gb.app as unknown as { act(a: string, el: HTMLElement): void }).act('to-select', document.body));

  await enter();
  const before = await card();
  check([SONGS[0].title, '+150', '2 days', 'C or better'].every((x) => before.includes(x)), `daily: the title says "${before}"`);
  await p.tap('.daily');
  await p.waitForSelector('.select');
  check((await p.textContent('.song.on b')) === SONGS[0].title && (await p.textContent('.song.on .today'))!.includes('+150'), 'daily: the list does not mark the song');
  const idle = await run(null);
  check(!idle.lines && idle.done === day - 1 && idle.streak === 2, `daily: untouched, ${JSON.stringify(idle)}`);
  await leave();
  const played = await run('perfect');
  check(played.lines === 'Daily song, day 3 +150' && played.done === day && played.streak === 3, `daily: played, ${JSON.stringify(played)}`);
  await leave();
  const again = await run('perfect');
  check(!again.lines && again.streak === 3, `daily: played again, ${JSON.stringify(again)}`);
  await leave();
  check((await p.locator('.song .today').count()) === 0, 'daily: the list still marks the song');
  await p.reload();
  await p.waitForFunction(() => !!window.__gb);
  await enter();
  const after = await card();
  check(['+175 tomorrow', '3 days'].every((x) => after.includes(x)), `daily: after a reload the title says "${after}"`);
  console.log('daily                  marked, not paid for an untouched run, paid once, kept');
  await p.context().close();
}

/** The end of a song, played by the test player. The app forgets the player, so the run counts. */
async function lateRun(p: Page, song: SongDef, from: number, bot: 'perfect' | 'sloppy', dare = false) {
  await p.evaluate(([song, from, bot, dare]) => {
    const app = window.__gb.app as unknown as { bot: unknown; challenge: unknown; play(s: unknown, d: string, from: number, dare: unknown): Promise<void> };
    app.bot = bot;
    void app.play(song, 'easy', from, dare ? app.challenge : null);
  }, [song, from, bot, dare] as const);
  await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 45_000 });
  await p.evaluate(() => { (window.__gb.app as unknown as { bot: unknown }).bot = null; });
  await p.waitForSelector('.results', { timeout: 60_000 });
}

/** "Beat my score": the ways a link gets out, and what happens to whoever opens it. */
async function challenge(b: Browser) {
  const [easy, locked] = [SONGS[0], SONGS[3]], hasCard = (p: Page) => p.locator('.challenge').isVisible(), query = (p: Page) => p.evaluate(() => location.search);
  const again = async (p: Page) => {
    await p.reload();
    await p.waitForFunction(() => !!window.__gb);
    await p.tap('[data-act=enter]');
  };

  // Out: the share sheet, then without one, then without a clipboard either.
  let p = await open(b, 'challenge', '');
  await p.evaluate(() => {
    const out: unknown[] = [];
    Object.assign(window, { out });
    Object.assign(navigator, { share: (x: ShareData) => (out.push(x), out.length > 1 ? Promise.reject(new DOMException('', 'AbortError')) : Promise.resolve()) });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x: string) => { out.push(x); } } });
  });
  const out = () => p.evaluate(() => (window as unknown as { out: unknown[] }).out);
  await p.tap('[data-act=enter]');
  await lateRun(p, easy, 80, 'perfect');
  await p.tap('[data-act=share]');
  await p.tap('[data-act=send-link]');
  const score = await p.evaluate(() => window.__gb.app.session!.logic.board.score);
  const link = `${base}?beat=${easy.id}.street.easy.${score}`, [sent] = (await out()) as ShareData[];
  check(sent.url === link && sent.text!.includes(easy.title) && sent.text!.includes(score.toLocaleString('en-US')), `challenge: shared ${JSON.stringify(sent)}`);
  await p.tap('[data-act=send-link]');
  check((await out()).length === 2 && !(await p.locator('#toast.on').count()), 'challenge: closing the share sheet did something');
  await p.evaluate(() => { Object.assign(navigator, { share: undefined }); });
  await p.tap('[data-act=send-link]');
  await p.waitForSelector('#toast.on');
  check((await out())[2] === link && (await p.textContent('#toast'))!.includes('copied'), `challenge: copied ${(await out())[2]}`);
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await p.tap('[data-act=send-link]');
  check((await p.inputValue('.link input')) === link, 'challenge: the link is not shown');
  await p.context().close();

  // A new player: first the warm-up, then the challenge, until it is turned down.
  p = await open(b, 'challenge', `?beat=${SONGS.at(-1)!.id}.boss.hard.500000&x=1`, { width: 320, height: 568 }, { ...UNMARKED, defaults: 2, tutorialDone: false });
  await p.tap('[data-act=enter]');
  await p.waitForFunction(() => window.__gb.app.session?.song.tutorial && window.__gb.app.session.time > -1, undefined, { timeout: 30_000 });
  await p.tap('.hud-skip');
  await p.waitForSelector('.challenge');
  const says = (await p.locator('.challenge').innerText()).replace(/\s+/g, ' ');
  check([SONGS.at(-1)!.title, 'Boss · Hard', '500,000'].every((x) => says.includes(x)), `challenge: the card says "${says}"`);
  await again(p);
  check(await hasCard(p), 'challenge: gone after a reload before it was answered');
  await p.tap('[data-act=decline]');
  await p.waitForSelector('.title .daily');
  check((await query(p)) === '?x=1', `challenge: turned down, the address has ${await query(p)}`);
  await again(p);
  check(!(await hasCard(p)), 'challenge: back after it was turned down');
  await p.context().close();

  // A locked song opens for the challenge, also after a pause and once more, and stays locked in the list.
  p = await open(b, 'challenge', `?beat=${locked.id}.dance.easy.500`, undefined, { ...UNMARKED, defaults: 2 });
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=accept]');
  const plays = async (when: string) => {
    await p.waitForFunction(() => window.__gb.app.session?.state === 'play', undefined, { timeout: 45_000 });
    const now = await p.evaluate(() => { const { session: s, field } = window.__gb.app; return `${s!.song.id} ${s!.mode} ${s!.chart.difficulty} ${field.layout.hands}`; });
    check(now === `${locked.id} dance easy 1`, `challenge, ${when}: plays ${now}`);
  };
  await plays('at first');
  await p.tap('[data-act=pause]');
  await p.tap('.card [data-act=retry]');
  await plays('restarted');
  await lateRun(p, locked, 100, 'perfect', true);
  const line = await p.textContent('.dare');
  check(!!line?.startsWith('Challenge beaten by') && (await query(p)) === '', `challenge: the results say "${line}", the address has "${await query(p)}"`);
  await p.locator('.levelup [data-act=close-level]').tap({ timeout: 8000 }).catch(() => {});
  await p.tap('[data-act=retry]');
  await plays('once more');
  await p.tap('[data-act=pause]');
  await p.tap('.card [data-act=quit]');
  await p.waitForSelector('.select');
  const left = await p.evaluate(() => ({ last: window.__gb.save.lastSong, mode: window.__gb.save.mode, best: Object.keys(window.__gb.save.best).join(), on: document.querySelector('.kinds .on')!.textContent, start: !!document.querySelector('[data-act=start]') }));
  check(JSON.stringify(left) === JSON.stringify({ last: '', mode: 'street', best: `${locked.id}:easy`, on: 'Street', start: true }), `challenge: afterwards ${JSON.stringify(left)}`);
  await again(p);
  check(!(await hasCard(p)), 'challenge: back after it was beaten');
  await p.context().close();

  // One that is too hard stays. What isn't one never shows.
  p = await open(b, 'challenge', `?beat=${easy.id}.street.easy.1900000`);
  await p.tap('[data-act=enter]');
  await p.waitForSelector('.challenge');
  await lateRun(p, easy, 92, 'perfect', true);
  check(/^1,8\d\d,\d{3} short of 1,900,000$/.test((await p.textContent('.dare'))!), `challenge: the results say "${await p.textContent('.dare')}"`);
  await again(p);
  check(await hasCard(p), 'challenge: gone before it was beaten');
  for (const bad of ['gold-shoes.street.hard.-1', '<img src=x onerror=document.title="bad">.street.hard.5', 'gold-shoes.street.hard.<svg onload=document.title="bad">', 'warm-up.street.easy.5']) {
    await p.goto(`${base}?beat=${encodeURIComponent(bad)}`);
    await p.waitForFunction(() => !!window.__gb);
    await p.tap('[data-act=enter]');
    await p.waitForSelector('.title .daily');
    check(!(await hasCard(p)) && (await p.title()) === 'GlideBeat' && !(await p.locator('img').count()), `challenge: ${bad} did something`);
  }
  console.log('challenge              shared, copied, shown, after the warm-up, for a locked song, beaten, too hard, and broken');
  await p.context().close();
}

/** Names of the boxes of an MP4, in order. */
function boxes(file: Buffer) {
  const names: string[] = [];
  for (let at = 0; at + 8 <= file.length;) {
    const size = file.readUInt32BE(at);
    names.push(file.toString('latin1', at + 4, at + 8));
    at += size === 1 ? Number(file.readBigUInt64BE(at + 8)) : size || file.length;
  }
  return names.join(' ');
}

/** A run becomes a video. It earns nothing, ends the same, can be cancelled, and leads back to the same results. */
async function video(b: Browser) {
  const p = await open(b, 'video', '', { width: 390, height: 844 }, { best: {}, settings: { quality: 'low', music: 0 } });
  await p.tap('[data-act=enter]');
  await lateRun(p, SONGS[0], 80, 'sloppy');
  /** Everything a replay must not change. */
  const all = () => p.evaluate(() => {
    const { app, save } = window.__gb, { board } = app.session!.logic;
    return JSON.stringify([save, board, board.rank, window.buzzes.length]);
  });
  const shows = () => p.evaluate(() => document.querySelector('.results')!.textContent!.replace(/\s+/g, ' '));
  const film = async () => {
    await p.tap('[data-act=share]');
    await p.tap('[data-act=film]');
    await p.waitForSelector('.filming', { timeout: 15_000 });
  };
  // The first tap shows the rest of the reward, and with it a new level if there is one.
  await p.waitForTimeout(4000);
  const [before, text] = [await all(), await shows()];
  const back = async (when: string) => {
    await p.waitForSelector('.results', { timeout: 5000 });
    check((await all()) === before, `video, ${when}: something changed: ${before} became ${await all()}`);
    check((await shows()) === text, `video, ${when}: the results say "${await shows()}" instead of "${text}"`);
  };
  await film();
  await p.waitForTimeout(1500);
  check(await p.evaluate(() => getComputedStyle(window.__gb.app.field.el).pointerEvents === 'none'), 'video: the replay can be touched');
  await p.tap('[data-act=cancel-film]');
  await back('cancelled');

  // Another tab in front.
  const hide = (hidden: boolean) => p.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await film();
  await p.waitForTimeout(800);
  await hide(true);
  await back('left the tab');
  await hide(false);
  check((await p.textContent('#toast.on', { timeout: 1000 }).catch(() => ''))!.includes('stopped'), 'video: nothing says why it stopped');

  await film();
  await p.waitForFunction(() => window.__gb.app.session!.state === 'over', undefined, { timeout: 60_000 });
  check((await all()) === before, `video: the replay ended differently: ${before} became ${await all()}`);
  await p.waitForSelector('.clip', { timeout: 60_000 });
  const data = await p.evaluate(async () => {
    const { file } = (window.__gb.app as unknown as { clip: { file: File } }).clip;
    const url = await new Promise<string>((r) => {
      const reader = new FileReader();
      reader.onload = () => r(reader.result as string);
      reader.readAsDataURL(file);
    });
    Object.assign(navigator, { share: async ({ files }: ShareData) => { document.title = files![0].name; } });
    return url.slice(url.indexOf(',') + 1);
  });
  const file = Buffer.from(data, 'base64'), dir = mkdtempSync(join(tmpdir(), 'glidebeat-e2e-')), path = join(dir, 'video.mp4');
  writeFileSync(path, file);
  const { streams, format } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path]).toString()) as { streams: { codec_name: string; width?: number; height?: number; nb_frames: string }[]; format: { duration: string } };
  rmSync(dir, { recursive: true });
  const picture = streams.find((s) => s.width)!, seconds = Number(format.duration), fps = Number(picture.nb_frames) / seconds;
  check(boxes(file) === 'ftyp moov mdat', `video: the file is made of ${boxes(file)}`);
  check(streams.map((s) => s.codec_name).sort().join() === 'aac,h264' && picture.width! % 2 === 0 && picture.height! % 2 === 0, `video: ${JSON.stringify(streams)}`);
  // Lead-in, the song from 80 s, the celebration and the last picture.
  check(Math.abs(seconds - 28.3) < 1 && file.length > 1e6 && file.length < 16e6 && fps > 20, `video: ${seconds} s, ${file.length} bytes, ${fps.toFixed(1)} frames per second`);
  if (await p.locator('[data-act=send-video]').count()) {
    await p.tap('[data-act=send-video]');
    check((await p.title()) === `glidebeat-${SONGS[0].id}.mp4`, `video: shared as ${await p.title()}`);
  }
  const [saved] = await Promise.all([p.waitForEvent('download'), p.tap('[data-act=save-video]')]);
  check(saved.suggestedFilename() === `glidebeat-${SONGS[0].id}.mp4`, `video: saved as ${saved.suggestedFilename()}`);
  await p.tap('[data-act=close-clip]');
  await back('done');
  // A browser that can't make one, like Firefox.
  await p.evaluate(() => { MediaRecorder.isTypeSupported = () => false; });
  await p.tap('[data-act=share]');
  check((await p.locator('[data-act=film]').count()) === 0 && (await p.locator('[data-act=send-link]').count()) === 1, 'video: offered by a browser that has no recorder for it');
  console.log(`video                  ${seconds.toFixed(1)} s, ${(file.length / 1e6).toFixed(1)} MB, ${picture.width} x ${picture.height}, ${fps.toFixed(1)} frames per second, same results`);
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
const words = process.argv.slice(2), only = words.filter((w) => !w.startsWith('-')), not = words.filter((w) => w.startsWith('-')).map((w) => w.slice(1));
const guard = async (name: string, job: () => Promise<void>) => {
  if ((only.length && !only.some((word) => name.includes(word))) || not.some((word) => name.includes(word))) return;
  await job().catch((e: Error) => void problems.push(`${name}: ${e.message.split('\n')[0]}`));
};
const MAX_GAMES = Number(process.env.E2E_GAMES ?? 9);
// The unit tests play every two-handed map; here the fastest and busiest ones are enough.
const DUO_SONGS = SONGS.filter((s) => ['last-bell', 'dance-tyrant-dance', 'the-crooked-crown'].includes(s.id));
const BOSSES: [string, string, Hands][] = [['dance-tyrant-dance', 'hard', 1], ['hold-the-bridge', 'normal', 1], ['neon-saloon', 'easy', 1], ['last-bell', 'hard', 2]];
// The unit tests fight through every map; here a few of each kind are enough.
const STREETS: [string, string, Hands][] = [['the-crooked-crown', 'hard', 1], ['dance-tyrant-dance', 'hard', 1], ['last-bell', 'normal', 1], ['gold-shoes', 'easy', 1], ['lanterns-on-the-harbor', 'hard', 1], ['copy-my-move', 'normal', 1], ['lightning-feet', 'hard', 2]];
const song = (id: string) => SONGS.find((s) => s.id === id)!;
const queue = [
  () => guard('menus', () => menus(next())),
  () => guard('vibration', () => vibration(next())),
  () => guard('drags', () => drags(next())),
  () => guard('modes', () => modes(next())),
  () => guard('first start', () => firstStart(next())),
  () => guard('failed first start', () => failedFirst(next())),
  () => guard('dress fight', () => dressFight(next())),
  () => guard('progress', () => progress(next())),
  () => guard('daily', () => daily(next())),
  () => guard('challenge', () => challenge(next())),
  () => guard('video', () => video(next())),
  () => guard('style', () => style(next())),
  () => guard('dress', () => dress(next())),
  () => guard('athletic', () => athletic(next())),
  () => guard('slow clothes', () => slowClothes(next())),
  () => guard('failed clothes', () => failedClothes(next())),
  () => guard('slow dress', () => slowDress(next())),
  () => guard('failed dress', () => failedDress(next())),
  () => guard('failed hair', () => failedHair(next())),
  () => guard('old save', () => oldSave(next())),
  () => guard('failed download', () => failedDownload(next())),
  () => guard('no input dance', () => failRun(next(), 'dance')),
  () => guard('no input street', () => failRun(next(), 'street')),
  () => guard('two fingers', () => twoFingers(next())),
  () => guard('duo keys', () => duoKeys(next())),
  () => guard('boss lost', () => bossLost(next())),
  () => guard('boss place', () => bossPlace(next())),
  () => guard('hold-the-bridge normal boss above', () => bossRun(next(), song('hold-the-bridge'), 'normal', 1, false)),
  ...BOSSES.map(([id, d, h]) => () => guard(`${id} ${d}${h === 2 ? ' duo' : ''} boss`, () => bossRun(next(), song(id), d, h))),
  ...STREETS.map(([id, d, h]) => () => guard(`${id} ${d}${h === 2 ? ' duo' : ''} street`, () => fullRun(next(), song(id), d, h, 'street'))),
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
