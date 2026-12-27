import type { Difficulty, DuoFile, Hands, SongFile } from './charts/types.ts';
import { DIFFICULTIES } from './charts/types.ts';
import { audio } from './core/audio.ts';
import { type Mode, persist, recordBest, save, type Settings } from './core/store.ts';
import type { BotMode } from './game/bot.ts';
import { makeLayout } from './game/layout.ts';
import { GameLogic } from './game/logic.ts';
import { Playfield } from './game/playfield.ts';
import { Session } from './game/session.ts';
import { hasItem, isUnlocked, type Slot } from './dancer/wardrobe.ts';
import { planStrikes } from './fight/strikes.ts';
import type { Section } from './music/score.ts';
import { MENU, SONGS, type SongDef, TUTORIAL } from './songs/index.ts';
import { type Shot, Stage } from './stage/stage.ts';
import { Hud } from './ui/hud.ts';
import * as ui from './ui/screens.ts';

type ScreenName = 'splash' | 'title' | 'first' | 'select' | 'loading' | 'play' | 'pause' | 'fail' | 'results' | 'ready' | 'settings' | 'calibrate' | 'style';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const IDLE_MOVES = ['jabL', 'crossL', 'roundhouseR', 'hookL', 'uppercutL', 'frontKickR', 'jabR', 'elbowStrikeL', 'spinKickR', 'kneeL', 'crossR', 'risingBlowL'];

export class App {
  readonly stage: Stage;
  readonly field: Playfield;
  readonly hud: Hud;
  session: Session | null = null;
  screen: ScreenName = 'title';
  private readonly frameEl = $('#app');
  private readonly stageEl = $<HTMLCanvasElement>('#stage');
  private readonly fieldEl = $<HTMLCanvasElement>('#field');
  private readonly screens = $('#screens');
  private readonly shade = $('#shade');
  private song = Math.min(SONGS.length - 1, save.lastSong);
  private diff: Difficulty = save.lastDifficulty;
  private hands: Hands = save.hands;
  private mode: Mode = save.mode;
  /** Where the current song is fought: the warm-up is always on the street. */
  private arena: Mode = save.mode;
  private readonly files = new Map<string, Promise<unknown>>();
  private before: ScreenName = 'title';
  private styleTab = ui.STYLE_TABS[0].id;
  private last = performance.now();
  private idleT = 0;
  private idleBeat = -1;
  private preview: { song: SongDef; file: SongFile; blows: string[]; from: number; to: number; next: number; buffer: AudioBuffer } | null = null;
  private previewJob = 0;
  /** Set while the menu theme is the current music. */
  private menu: AudioBuffer | null = null;
  private menuStep = -1;
  private menuSection: Section | null = null;
  private startJob = 0;
  private shot: Shot = 'title';
  private box = { left: 0, top: 0 };
  private mouse: [number, number] = [0, 0];
  private cal: { ticks: number[]; taps: number[]; start: number } | null = null;
  private wake: { release(): Promise<void> } | null = null;
  private readonly bot: BotMode | null;
  /** Frames left of hidden effect warm-up, done once behind the first loading card. */
  private warmFrames = 45;
  private warmGame: GameLogic | null = null;
  readonly frameTimes: number[] = [];

  constructor() {
    const q = new URLSearchParams(location.search);
    const auto = q.get('auto');
    this.bot = auto === 'perfect' || auto === 'sloppy' || auto === 'none' ? auto : null;
    if (q.has('hands')) this.hands = q.get('hands') === '2' ? 2 : 1;
    const mode = q.get('mode');
    if (mode === 'street' || mode === 'boss') this.mode = this.arena = mode;
    this.stage = new Stage(this.stageEl);
    this.stage.dancer.wear(save.style);
    this.field = new Playfield(this.fieldEl);
    this.hud = new Hud($('#hud'));
    this.field.onOrb = (p) => {
      if (!this.session?.duel) this.stage.dancer.pulse(0.5 + p * 0.5);
      this.stage.hit(0.2 * p);
    };
    this.applySettings();
    this.resize();
    this.bind();
    // Test entry: /?auto=perfect&song=neon-skyline&diff=hard&hands=2&from=40 starts a run at once.
    const want = SONGS.find((s) => s.id === q.get('song')) ?? (q.get('song') === TUTORIAL.id ? TUTORIAL : null);
    const d = DIFFICULTIES.find((x) => x === q.get('diff'));
    // Browsers block sound until a tap, so the menu music starts from a splash screen.
    this.show(this.bot && want ? 'title' : 'splash');
    if (this.bot && want) void audio.unlock().then(() => this.play(want, d ?? 'easy', Number(q.get('from') ?? 0)));
    requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- layout

  private resize = () => {
    const r = this.frameEl.getBoundingClientRect();
    this.box = { left: r.left, top: r.top };
    const safe = parseFloat(getComputedStyle(this.frameEl).getPropertyValue('--sab')) || 0;
    const layout = makeLayout(r.width, r.height, save.settings.leftHanded, safe, this.hands, this.arena);
    this.stage.split = layout.top / r.height;
    this.frameEl.style.setProperty('--split', `${(layout.top / r.height) * 100}%`);
    this.field.resize(r.width, r.height, layout);
    if (this.session) this.session.logic.layout = layout;
    this.sizeStage();
  };

  private sizeStage() {
    const r = this.frameEl.getBoundingClientRect();
    this.stageEl.style.width = `${r.width}px`;
    this.stageEl.style.height = `${r.height}px`;
    this.stage.resize(r.width, r.height);
  }

  private setShot(shot: Shot) {
    const swap = (this.shot === 'play') !== (shot === 'play');
    this.shot = shot;
    this.stage.setShot(shot);
    this.shade.classList.toggle('on', shot === 'select' || shot === 'results');
    if (!swap) return;
    this.stageEl.classList.add('swap');
    requestAnimationFrame(() => requestAnimationFrame(() => this.stageEl.classList.remove('swap')));
  }

  private applySettings() {
    const s = save.settings;
    this.stage.calm = this.field.calm = s.reducedFlash;
    audio.applyVolume();
  }

  // ---------------------------------------------------------------- screens

  private show(name: ScreenName) {
    this.screen = name;
    const html: Partial<Record<ScreenName, () => string>> = {
      splash: ui.splashScreen, title: () => ui.titleScreen(this.hands), first: ui.firstTimeScreen, select: () => ui.selectScreen(this.song, this.diff, this.hands, this.mode), settings: ui.settingsScreen,
      calibrate: ui.calibrateScreen, style: () => ui.styleScreen(this.styleTab), ready: ui.readyScreen, pause: () => ui.pauseScreen(!!this.session?.song.tutorial),
      fail: () => ui.failScreen(Math.round((this.session?.progress ?? 0) * 100), this.session?.logic.board.kos ?? 0, this.session?.duel?.hp),
    };
    const scroll = this.screens.querySelector('.songs')?.scrollTop ?? 0;
    this.screens.innerHTML = html[name]?.() ?? '';
    const list = this.screens.querySelector('.songs');
    if (list) {
      list.scrollTop = scroll;
      list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    }
    this.fieldEl.classList.toggle('live', name === 'play');
    if (name === 'play') this.fieldEl.classList.remove('gone');
    // On the style screen the fists come down, so the clothes stay easy to see.
    this.stage.dancer.stance = name === 'style' ? 'groove' : 'guard';
    if (name === 'splash' || name === 'title' || name === 'first') this.setShot('title');
    if (name === 'select') this.setShot('select');
    if (name === 'style') this.showStyleTab(this.styleTab);
    else this.stage.dancer.faceFront();
    if (name === 'play' || name === 'loading') this.setShot('play');
    // While the theme plays, its sections set the colours.
    if ((name === 'splash' || name === 'title') && !this.menu) this.stage.setPalette(MENU.palettes[0], 'verse', 0.55);
    if (name === 'title' || name === 'first') void this.startMenu();
    if (name === 'calibrate') this.startCalibration();
    else this.cal = null;
  }

  private showStyleTab(id: string) {
    this.styleTab = id;
    $('#style-sheet').innerHTML = ui.styleSheet(id);
    this.screens.querySelectorAll('.rack .on').forEach((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
    this.setShot(ui.STYLE_TABS.find((t) => t.id === id)!.close ? 'styleHead' : 'style');
  }

  private wear(slot: Slot, id: string, el: HTMLElement) {
    if (!hasItem(slot, id) || !isUnlocked(slot, id)) return;
    save.style[slot] = id;
    persist();
    this.stage.dancer.wear(save.style);
    this.stage.dancer.pulse(0.6);
    // Changed in place, so the row keeps its scroll position.
    for (const b of el.parentElement!.children) {
      b.classList.toggle('on', b === el);
      b.setAttribute('aria-pressed', String(b === el));
    }
  }

  toast(text: string) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('on');
    setTimeout(() => el.classList.remove('on'), 3600);
  }

  private json<T>(path: string) {
    let f = this.files.get(path) as Promise<T> | undefined;
    if (!f) {
      f = fetch(`${import.meta.env.BASE_URL}songs/${path}`).then((r) => {
        if (!r.ok) throw new Error(`Could not load the beat map (${r.status})`);
        return r.json() as Promise<T>;
      });
      f.catch(() => this.files.delete(path));
      this.files.set(path, f);
    }
    return f;
  }

  private file(id: string) {
    return this.json<SongFile>(`${id}/chart.json`);
  }

  /** The song's maps for the chosen number of hands. */
  private maps(id: string): Promise<Pick<SongFile, 'charts'>> {
    return this.hands === 2 ? this.json<DuoFile>(`${id}/duo.json`) : this.file(id);
  }

  private async startPreview() {
    const job = ++this.previewJob;
    const song = SONGS[this.song];
    const p = song.palettes[song.sections.find((s) => s.bar === song.previewBar)?.palette ?? 0];
    this.stage.setPalette(p, 'verse', 0.7);
    if (this.preview?.song === song && audio.playing) return;
    audio.stop(0.25);
    this.preview = null;
    this.menu = null;
    await new Promise((r) => setTimeout(r, 180));
    if (job !== this.previewJob) return;
    try {
      const [file, buffer] = await Promise.all([this.file(song.id), audio.load(song.id)]);
      if (job !== this.previewJob) return;
      const bar = 240 / song.bpm;
      const from = song.previewBar * bar;
      this.preview = { song, file, blows: planStrikes(file.charts.normal!.notes), buffer, from, to: from + 8 * bar, next: 0 };
      this.stage.dancer.relax(from);
      audio.play(buffer, from, 0.05, { gain: 0.75, fadeIn: 0.5 });
    } catch (e) {
      this.toast((e as Error).message);
    }
  }

  /** Stops the menu theme or song preview, including one that is still loading. */
  private stopPreview(fade = 0.25) {
    this.previewJob++;
    this.preview = null;
    this.menu = null;
    audio.stop(fade);
  }

  private async startMenu() {
    // Sound has to be unlocked by a tap first.
    if (!audio.ctx || (this.menu && audio.playing)) return;
    this.stopPreview();
    const job = this.previewJob;
    try {
      const buffer = await audio.load(MENU.id);
      if (job !== this.previewJob) return;
      this.menu = buffer;
      this.menuStep = -1;
      this.menuSection = null;
      this.stage.dancer.relax(0);
      audio.play(buffer, 0, 0.05, { gain: 0.75, fadeIn: 0.3, loop: true });
    } catch (e) {
      this.toast((e as Error).message);
    }
  }

  /** True on the title screen, including its first-time card, the style screen and settings opened from it. */
  private get onMainMenu() {
    const screen = this.screen === 'settings' ? this.before : this.screen;
    return screen === 'title' || screen === 'first' || screen === 'style';
  }

  // ---------------------------------------------------------------- playing

  private async play(song: SongDef, diff: Difficulty, from = 0) {
    const job = ++this.startJob;
    this.stopPreview();
    this.session?.dispose();
    this.session = null;
    this.hud.show(false);
    this.arena = song.tutorial ? 'street' : this.mode;
    this.resize();
    this.show('loading');
    this.screens.innerHTML = ui.loadingScreen(song, song.tutorial ? 'Warm-up' : `${diff[0].toUpperCase() + diff.slice(1)}${this.hands === 2 ? ' · 2 hands' : ''}${this.arena === 'boss' ? ' · Boss' : ''} · ${Math.round(song.bpm)} BPM`);
    // A boss battle has its own camera, which is not there before the fighters are.
    if (this.warmFrames > 0 || this.arena === 'boss') this.screens.firstElementChild!.classList.add('cover-all');
    const shown = performance.now();
    try {
      const [file, { charts }, buffer] = await Promise.all([this.file(song.id), this.maps(song.id), audio.load(song.id)]);
      if (this.arena === 'boss') audio.armPowers();
      await new Promise((r) => setTimeout(r, Math.max(0, 900 - (performance.now() - shown))));
      while (this.warmFrames > 0 && !document.hidden) await new Promise((r) => setTimeout(r, 30));
      if (job !== this.startJob) return;
      const chart = charts[diff]!;
      this.show('play');
      this.session = new Session({
        song, file, chart, buffer, stage: this.stage, field: this.field, hud: this.hud, mode: this.arena, bot: this.bot, from,
        hooks: { onEnd: (s) => this.finished(s), onFail: () => this.failed() },
      });
      this.session.start();
      if (document.hidden) this.pause();
      // Keep the screen on while playing (only available on secure pages).
      this.wake = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
    } catch (e) {
      if (job !== this.startJob) return;
      this.toast(`${(e as Error).message}. Check the connection and try again.`);
      this.leave();
    }
  }

  private leave() {
    this.session?.dispose();
    this.session = null;
    void this.wake?.release();
    this.wake = null;
    this.stage.dancer.relax(this.idleT);
    this.show('select');
    void this.startPreview();
  }

  private failed() {
    // In a boss battle they both stay where the last blow left them.
    if (!this.session?.duel) this.stage.dancer.freeze('down', this.dancerTime, 0.3);
    this.show('fail');
  }

  private finished(s: Session) {
    this.hud.show(false);
    if (s.song.tutorial) {
      save.tutorialDone = true;
      persist();
      this.show('ready');
      return;
    }
    const b = s.logic.board;
    const boss = s.duel?.hp;
    const best = this.bot || !s.won ? false : recordBest(s.song.id, s.chart.difficulty, this.hands, s.mode, { score: b.score, accuracy: b.accuracy, rank: b.rank, fullCombo: b.fullCombo });
    this.screen = 'results';
    this.fieldEl.classList.remove('live');
    this.stage.face(null);
    this.setShot('results');
    this.screens.innerHTML = ui.resultScreen(s.song, s.chart.difficulty, this.hands, b, best, boss);
    this.stage.dancer.freeze(!s.won ? 'slump' : b.stars >= 1 ? 'victory' : 'peace', this.dancerTime, 0.3);
    if (b.stars >= 2) this.stage.confetti(140, true);
    for (let i = 0; i < b.stars; i++) setTimeout(() => this.screen === 'results' && audio.sfx('star', { rate: 1 + i * 0.12 }), 480 + i * 170);
    const el = $('#final-score');
    const t0 = performance.now();
    const roll = () => {
      if (!el.isConnected) return;
      const u = Math.min(1, (performance.now() - t0) / 1100);
      el.textContent = Math.round(b.score * (1 - (1 - u) ** 3)).toLocaleString('en-US');
      if (u < 1) requestAnimationFrame(roll);
    };
    roll();
  }

  private pause() {
    if (this.session?.pause()) this.show('pause');
  }

  // ---------------------------------------------------------------- calibration

  private startCalibration() {
    this.stopPreview(0.1);
    const ctx = audio.ctx!;
    const start = ctx.currentTime + 0.9;
    const ticks = Array.from({ length: 34 }, (_, i) => start + i * 0.6);
    for (const at of ticks) audio.sfx('tick', { at, gain: 1.4 });
    this.cal = { ticks, taps: [], start };
    const pad = $('#cal-pad');
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const c = this.cal;
      if (!c || c.taps.length >= 10) return;
      const heard = audio.heardAt(e.timeStamp);
      const near = c.ticks.reduce((a, b) => (Math.abs(b - heard) < Math.abs(a - heard) ? b : a));
      if (heard < c.start - 0.2) return;
      c.taps.push((heard - near) * 1000);
      pad.classList.add('hit');
      setTimeout(() => pad.classList.remove('hit'), 80);
      this.screens.querySelectorAll('.cal-dots i').forEach((d, i) => d.classList.toggle('on', i < c.taps.length));
      if (c.taps.length === 10) this.finishCalibration(c.taps);
    });
  }

  private finishCalibration(taps: number[]) {
    const used = taps.slice(2).sort((a, b) => a - b);
    const mid = (used[3] + used[4]) / 2;
    const spread = used[6] - used[1];
    const text = $('#cal-text');
    if (spread > 130) {
      text.textContent = 'Those taps were too uneven to use. Try again and follow the click.';
      this.cal!.taps = [];
      this.screens.querySelectorAll('.cal-dots i').forEach((d) => d.classList.remove('on'));
      return;
    }
    save.settings.offset = Math.max(-200, Math.min(250, Math.round(mid)));
    persist();
    audio.sfx('star');
    this.show('settings');
    this.toast(`Timing set to ${save.settings.offset} ms`);
  }

  // ---------------------------------------------------------------- input

  private bind() {
    addEventListener('resize', this.resize);
    addEventListener('orientationchange', this.resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        if (this.preview) audio.stop(0.05);
        else if (!this.session) this.stopPreview(0.05);
      } else if (this.screen === 'select') void this.startPreview();
      else if (this.onMainMenu) void this.startMenu();
      this.last = performance.now();
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    this.fieldEl.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

    const pos = (e: PointerEvent): [number, number] => [e.clientX - this.box.left, e.clientY - this.box.top];
    const f = this.fieldEl;
    f.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.isTrusted) f.setPointerCapture(e.pointerId);
      this.session?.down(e, ...pos(e));
    });
    f.addEventListener('pointermove', (e) => {
      this.mouse = pos(e);
      this.session?.move(e, ...this.mouse);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) f.addEventListener(type, (e) => this.session?.up(e));

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        if (this.screen === 'play') this.pause();
        else if (this.screen === 'pause') this.act('resume', e.target as HTMLElement);
      } else if (this.screen === 'play' && /^[zx]$/i.test(e.key)) this.session?.key(true, /z/i.test(e.key) ? 0 : 1, ...this.mouse);
    });
    addEventListener('keyup', (e) => {
      if (this.screen === 'play' && /^[zx]$/i.test(e.key)) this.session?.key(false, /z/i.test(e.key) ? 0 : 1, ...this.mouse);
    });

    this.frameEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (b) void audio.unlock().then(() => this.act(b.dataset.act!, b));
    });
    // On the style screen, dragging the fighter turns them around.
    let grip: { id: number; x: number } | null = null;
    this.screens.addEventListener('pointerdown', (e) => {
      if (this.screen === 'style' && !grip && (e.target as HTMLElement).matches('.style')) grip = { id: e.pointerId, x: e.clientX };
    });
    addEventListener('pointermove', (e) => {
      if (grip?.id !== e.pointerId || this.screen !== 'style') return;
      this.stage.dancer.turn += (e.clientX - grip.x) * 0.012;
      grip.x = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (grip?.id === e.pointerId) grip = null; });
    // A mouse wheel scrolls the rows of items sideways.
    this.screens.addEventListener('wheel', (e) => {
      const row = (e.target as HTMLElement).closest('.rack');
      if (row && !e.deltaX) row.scrollLeft += e.deltaY;
    }, { passive: true });
    this.screens.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      const k = el.dataset.set as keyof Settings | undefined;
      if (!k) return;
      const s = save.settings as unknown as Record<string, unknown>;
      s[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      persist();
      this.applySettings();
      if (k === 'quality') this.stage.setQuality(save.settings.quality);
      if (k === 'leftHanded') this.resize();
      if (k === 'sfx') audio.sfx('tap');
    });
  }

  private act(a: string, el: HTMLElement) {
    audio.sfx(/home|close|quit/.test(a) ? 'back' : 'ui');
    switch (a) {
      case 'enter':
        this.show('title');
        break;
      case 'play-menu':
        if (save.tutorialDone) this.act('to-select', el);
        else this.show('first');
        break;
      case 'skip-tutorial':
        save.tutorialDone = true;
        persist();
        this.act('to-select', el);
        break;
      case 'to-select':
        this.leave();
        break;
      case 'tutorial':
        void this.play(TUTORIAL, 'easy');
        break;
      case 'home':
        this.stopPreview();
        this.show('title');
        break;
      case 'style':
        this.show('style');
        break;
      case 'close-style':
        this.show('title');
        break;
      case 'style-tab':
        this.showStyleTab(el.dataset.tab!);
        break;
      case 'wear':
        this.wear(el.dataset.slot as Slot, el.dataset.id!, el);
        break;
      case 'song':
        this.song = Number(el.dataset.i);
        save.lastSong = this.song;
        persist();
        this.show('select');
        void this.startPreview();
        break;
      case 'diff':
        this.diff = el.dataset.d as Difficulty;
        save.lastDifficulty = this.diff;
        persist();
        this.show('select');
        break;
      case 'hands':
        this.hands = el.dataset.h === '2' ? 2 : 1;
        save.hands = this.hands;
        persist();
        this.resize();
        this.show('select');
        break;
      case 'mode':
        this.mode = this.arena = el.dataset.m === 'street' ? 'street' : 'boss';
        save.mode = this.mode;
        persist();
        this.resize();
        this.show('select');
        break;
      case 'start':
        void this.play(SONGS[this.song], this.diff);
        break;
      case 'pause':
        this.pause();
        break;
      case 'resume':
        this.show('play');
        this.session?.resume();
        break;
      case 'retry':
        if (this.session) void this.play(this.session.song, this.session.chart.difficulty);
        break;
      case 'quit':
        if (this.session?.song.tutorial) {
          save.tutorialDone = true;
          persist();
        }
        this.leave();
        break;
      case 'settings':
        this.before = this.screen;
        this.show('settings');
        break;
      case 'close-settings':
        this.show(this.before);
        if (this.before === 'select') void this.startPreview();
        break;
      case 'offset':
        save.settings.offset = Math.max(-200, Math.min(250, save.settings.offset + Number(el.dataset.v)));
        persist();
        $('#offset').textContent = `${save.settings.offset} ms`;
        break;
      case 'calibrate':
        this.show('calibrate');
        break;
      case 'close-calibrate':
        this.show('settings');
        break;
    }
  }

  // ---------------------------------------------------------------- main loop

  /** Clock used by the fighter outside of songs. */
  private get dancerTime() {
    return this.idleT;
  }

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (this.frameTimes.push(dt * 1000) > 600) this.frameTimes.shift();
    audio.sync();
    this.idleT += dt;

    const s = this.session;
    const playing = s && (s.state === 'play' || s.state === 'ending');
    if (s && s.state !== 'over') s.frame(dt);
    else if (this.screen === 'loading' && this.warmFrames > 0) this.warmUp();
    else this.field.draw(null, 0, 0, dt, 1);
    // Behind the fail screen the boss is still there.
    if (s?.duel && s.state === 'over' && this.screen === 'fail') s.duel.update(0, dt);

    let t = this.idleT;
    let beat = (this.idleT * 112) / 60;
    if (playing) {
      t = s.time;
      beat = s.beat;
      this.idleT = t;
    } else if (s && (s.state === 'paused' || s.state === 'resuming')) {
      t = s.time;
      beat = s.beat;
      this.idleT = t;
    } else if (this.menu && audio.playing) {
      t = audio.songTime();
      beat = (t * MENU.bpm) / 60;
      this.idleT = t;
      this.boxMenu(t, beat);
    } else if (this.preview && audio.playing) {
      t = audio.songTime();
      beat = (t * this.preview.song.bpm) / 60;
      this.idleT = t;
      this.boxPreview(t);
    } else if (!s) this.boxIdle(beat);
    this.stage.render(t, beat, playing || !s || s.state === 'over' || s.state === 'failing' ? dt : 0.0001, audio.analyser);
    if (this.cal) this.pulseCalibration();
  };

  private warmUp() {
    this.warmGame ??= new GameLogic({
      song: '', difficulty: 'easy', bpm: 120, approach: 1.2,
      notes: [
        { type: 'tap', t: 1.6, end: 1.6, x: 0.2, y: 0.2, num: 1, color: 0, move: '' },
        { type: 'slider', t: 1, end: 2, x: 0.2, y: 0.5, path: [[0.2, 0.5], [0.5, 0.6], [0.8, 0.5]], num: 2, color: 1, move: '' },
        { type: 'flick', t: 1.9, end: 1.9, x: 0.7, y: 0.8, dir: 0, num: 3, color: 0, move: '' },
      ],
    }, this.field.layout, () => {});
    const frame = 45 - this.warmFrames--;
    if (frame === 0) this.stage.warm();
    this.field.warm(this.warmGame, frame);
    this.hud.warm(frame);
    if (this.warmFrames > 0) return;
    this.stage.warmed();
    this.warmGame = null;
    this.field.reset();
    this.field.draw(null, 0, 0, 0.001, 1);
    this.screens.firstElementChild?.classList.remove('cover-all');
  }

  /** One blow at thin air, thrown at an angle that shows it well. */
  private shadowBox(move: string, t: number, spb: number, hold = 0) {
    const { dancer } = this.stage;
    dancer.faceTo(/(L|Kick)$/.test(move) ? -0.55 : 0.55);
    dancer.trigger(move, { t, spb, hold, tier: 1 });
  }

  private boxIdle(beat: number) {
    const b = Math.floor(beat);
    if (b === this.idleBeat || (this.screen !== 'splash' && this.screen !== 'title' && this.screen !== 'first')) return;
    this.idleBeat = b;
    if (b % 4 === 0) this.shadowBox(IDLE_MOVES[(b / 4) % IDLE_MOVES.length], this.idleT, 60 / 112);
  }

  /** Follows the menu theme's routine and section colours, repeat after repeat. */
  private boxMenu(t: number, beat: number) {
    if (beat < 0) return;
    const length = MENU.bars * 4;
    const repeat = Math.floor(beat / length);
    const at = beat - repeat * length;
    const section = MENU.sections.findLast((s) => at >= s.bar * 4)!;
    if (section !== this.menuSection) {
      this.menuSection = section;
      this.stage.setPalette(MENU.palettes[section.palette], section.kind, section.energy);
    }
    const i = MENU.routine.findLastIndex(([start]) => at >= start);
    const step = repeat * MENU.routine.length + i;
    if (i < 0 || step === this.menuStep) return;
    this.menuStep = step;
    const [start, move, hold = 1] = MENU.routine[i];
    const spb = 60 / MENU.bpm;
    // A move that is long overdue (after a slow frame) is skipped rather than played late.
    if ((at - start) * spb < 0.2 && this.screen !== 'style') this.shadowBox(move, t, spb, hold * spb);
  }

  /** In the song list the fighter shadow-boxes to the song's own beat map. */
  private boxPreview(t: number) {
    const p = this.preview!;
    const { notes } = p.file.charts.normal!;
    if (p.next === 0) p.next = notes.findIndex((n) => n.t >= p.from - 0.01);
    while (p.next < notes.length && notes[p.next].t <= t) {
      const n = notes[p.next];
      const blow = p.blows[p.next++];
      if (t - n.t < 0.2 && n.t < p.to) this.shadowBox(blow, t, 60 / p.song.bpm, n.end - n.t);
    }
    if (t > p.to) {
      p.next = 0;
      audio.play(p.buffer, p.from, 0.05, { gain: 0.75, fadeIn: 0.4 });
    }
  }

  private pulseCalibration() {
    const c = this.cal!;
    const t = audio.heardAt();
    const near = c.ticks.findLast((x) => x <= t);
    const dot = this.screens.querySelector<HTMLElement>('.cal-pad i');
    if (dot && near) dot.style.transform = `scale(${1 + 0.9 * Math.exp(-(t - near) * 9)})`;
    if (t > c.ticks[c.ticks.length - 1] + 0.7) this.show('calibrate');
  }
}
