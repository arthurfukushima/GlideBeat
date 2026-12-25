// Plays the production build in a real browser.   npm run build && npm run e2e
//   - every song and difficulty from start to finish with a scripted thumb (real pointer events)
//   - two-handed maps of a few songs with two scripted thumbs, and genuine touches with two fingers
//   - a run without input, which has to fail
//   - the menus, pause/resume, settings, calibration and a genuine touch
//   - the style screen: hair, clothes and colours, and that she still wears them after a reload
//   - a dress: with pants under it, after a reload, and her old clothes when it comes off
//   - data saved by an older version, and a dancer, a hairstyle or a dress that is slow or fails to download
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

/** The style screen in a page of its own, where a failed download is no problem. `blocked`: a file that can't be loaded. */
async function wardrobe(b: Browser, name: string, saved: object = {}, blocked = '') {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript((start) => localStorage.getItem('glidebeat.v1') ?? localStorage.setItem('glidebeat.v1', JSON.stringify(start)), { settings: { quality: 'low' }, tutorialDone: true, ...saved });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message.slice(0, 200)}`));
  if (blocked) await p.route(blocked, (r) => r.abort());
  await p.goto(base);
  await p.waitForFunction(() => !!window.__gb);
  return p;
}
const toStyle = async (p: Page, tab: string) => {
  await p.tap('[data-act=style]');
  await p.tap(`[data-tab=${tab}]`);
};
const pick = (p: Page, id: string) => p.tap(`[data-act=piece][data-id=${id}]`);
/** Which of her clothes show, and what the game has saved. */
const clothes = (p: Page) => p.evaluate(() => {
  const { parts } = (window.__gb.app.stage.dancer as unknown as { model: { parts: Map<string, { visible: boolean }[]> } }).model;
  return ['cami', 'tee', 'sundress', 'shorts', 'pants', 'skin_shoes', 'sneakers', 'sandals'].filter((name) => parts.get(name)?.[0].visible).join(' ');
});
const saved = (p: Page) => p.evaluate(() => { const { worn, under } = window.__gb.save.outfit; return `${worn.top} ${worn.dress} ${worn.bottom} ${worn.shoes} ${under}`; });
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

/** Dresses her, and expects to find her like that after a reload. */
async function style(b: Browser) {
  const p = await open(b, 'style', '', { width: 390, height: 844 });
  /** Meshes on show, and the bones of her hairstyle. */
  const look = () => p.evaluate(() => {
    const { model } = window.__gb.app.stage.dancer as unknown as { model: { parts: Map<string, { visible: boolean }[]>; bones: Map<string, unknown>; dyes: Map<string, { uMain: { value: { getHexString(): string } } }> } };
    return { on: [...model.parts].filter(([, [o]]) => o.visible).map(([name]) => name), bones: [...model.bones.keys()], tee: model.dyes.get('tee')!.uMain.value.getHexString() };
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
  check(await p.evaluate(() => Math.abs(window.__gb.app.stage.dancer.turn - 1.2) < 0.01), 'style: dragging did not turn her');
  await p.tap('[data-act=close-style]');
  await p.waitForFunction(() => Math.abs(window.__gb.app.stage.dancer.turn) < 0.01, undefined, { timeout: 8000 });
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
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`failed hair: ${e.message.slice(0, 200)}`));
  await p.goto(base);
  await p.waitForSelector('[data-act=enter]');
  await p.tap('[data-act=enter]');
  await p.tap('[data-act=style]');
  await p.route('**/bob*.glb', (r) => r.abort());
  await p.tap('[data-act=piece][data-id=bob]');
  await p.waitForSelector('#toast.on');
  const chosen = () => p.evaluate(() => [window.__gb.save.outfit.hair, document.querySelector<HTMLElement>('#pieces .on')!.dataset.id].join());
  check((await chosen()) === 'long,long', `failed hair: ${await chosen()} chosen`);
  await p.unroute('**/bob*.glb');
  await p.tap('[data-act=piece][data-id=bob]');
  await p.waitForFunction(() => window.__gb.save.outfit.hair === 'bob');
  check((await chosen()) === 'bob,bob', `failed hair, second try: ${await chosen()} chosen`);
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
    await p.tap('[data-act=quit]');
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

/** Data from the first dancer: her clothes go, the rest stays. An outfit with things that don't exist is repaired. */
async function oldSave(b: Browser) {
  const best = { score: 812345, rank: 'A', accuracy: 0.93, fullCombo: true };
  const p = await open(b, 'old save', '', undefined, { style: { hair: 'bob', topColor: 'cherry' }, outfit: { hair: 'mohawk', worn: { top: 'none', shoes: 7 } }, best: { 'neon-skyline:hard': best }, settings: { quality: 'low', offset: 25 }, lastDifficulty: 'hard', tutorialDone: true });
  const kept = await p.evaluate(() => window.__gb.save);
  check(JSON.stringify([kept.outfit.hair, kept.outfit.worn]) === '["long",{"top":"none","dress":"none","bottom":"pants","shoes":"sneakers"}]', `old save: outfit ${JSON.stringify(kept.outfit)}`);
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
  () => guard('style', () => style(next())),
  () => guard('dress', () => dress(next())),
  () => guard('slow dress', () => slowDress(next())),
  () => guard('failed dress', () => failedDress(next())),
  () => guard('failed hair', () => failedHair(next())),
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
