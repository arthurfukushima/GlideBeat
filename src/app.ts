import type { Difficulty, DuoFile, Hands, SongFile } from './charts/types.ts';
import { DIFFICULTIES } from './charts/types.ts';
import { audio } from './core/audio.ts';
import { buzz } from './core/haptics.ts';
import { bestKey, buy, dailySong, earn, finishDaily, type Mode, persist, recordBest, save, type Settings } from './core/store.ts';
import type { BotMode } from './game/bot.ts';
import { makeLayout } from './game/layout.ts';
import { GameLogic } from './game/logic.ts';
import { Playfield } from './game/playfield.ts';
import { Session } from './game/session.ts';
import { type Clothes, type DancerFile, loadHair, loadPiece } from './dancer/model.ts';
import { choose, hairOf, HAIRSTYLES, hidden, inDress, type Outfit, type Piece, pieces, shown, type Slot, SLOTS, without, worn } from './dancer/wardrobe.ts';
import { planStrikes } from './fight/strikes.ts';
import { Targets } from './fight/targets.ts';
import { type Challenge, challengeLink, readChallenge, verdict, withoutChallenge } from './meta/challenge.ts';
import { dayOf, earnsDaily } from './meta/daily.ts';
import { type Growth, levelOf, type Reward, rewardOf, type Run, songLevel } from './meta/progress.ts';
import { missing, owns, pieceKey, wearable } from './meta/shop.ts';
import type { Section } from './music/score.ts';
import { canFilm, CARD, Film } from './share/film.ts';
import { canSend, download, sendFile, sendLink } from './share/send.ts';
import { MENU, SONGS, type SongDef, TUTORIAL } from './songs/index.ts';
import { type Shot, Stage } from './stage/stage.ts';
import { dragScroll, dragSliders } from './ui/drag.ts';
import { Hud } from './ui/hud.ts';
import { Loot } from './ui/loot.ts';
import { RewardShow } from './ui/rewards.ts';
import * as ui from './ui/screens.ts';

type ScreenName = 'splash' | 'title' | 'select' | 'loading' | 'play' | 'pause' | 'fail' | 'results' | 'ready' | 'settings' | 'calibrate' | 'style' | 'challenge' | 'film' | 'clip';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const IDLE_MOVES = ['pointL', 'hipPopR', 'waveL', 'headphones', 'reachR', 'heart', 'shoulderL', 'vHands', 'peace', 'archerR', 'elbowL', 'spinR'];
const IDLE_BLOWS = ['jabL', 'crossL', 'roundhouseR', 'hookL', 'uppercutL', 'frontKickR', 'jabR', 'elbowStrikeL', 'spinKickR', 'kneeL', 'crossR', 'risingBlowL'];
const CANT_FILM = 'The video could not be made.';

export class App {
  readonly stage: Stage;
  /** What a dance and a fight draw over the stage. Both use the same canvas, one at a time. */
  private readonly fields: { dance: Playfield; fight: Playfield };
  readonly hud: Hud;
  session: Session | null = null;
  screen: ScreenName = 'title';
  private readonly frameEl = $('#app');
  private readonly stageEl = $<HTMLCanvasElement>('#stage');
  private readonly fieldEl = $<HTMLCanvasElement>('#field');
  private readonly screens = $('#screens');
  private readonly shade = $('#shade');
  /** Coins and sparks over the menus, and the reward that is being shown. */
  private readonly loot = new Loot($<HTMLCanvasElement>('#loot'));
  private rewards: RewardShow | null = null;
  private song = Math.max(0, SONGS.findIndex((s) => s.id === save.lastSong && this.open(s)));
  private diff: Difficulty = save.lastDifficulty;
  private hands: Hands = save.hands;
  private mode: Mode = save.mode;
  /** The mode of the current song: the warm-up of a boss battle is on the street. */
  private arena: Mode = save.mode;
  private readonly files = new Map<string, Promise<unknown>>();
  private before: ScreenName = 'title';
  private styleTab: ui.StyleTab = 'hair';
  /** What she is only trying on: some of it isn't hers. It is gone when the style screen closes. */
  private trial: Outfit | null = null;
  /** The files of clothes that have arrived so far. */
  private readonly clothes: Clothes;
  /** Pieces on their way to her, by the tab they were chosen in. */
  private readonly coming = new Map<ui.StyleTab, { id: string }>();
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
  /** The day whose song is being played, or 0 if it is another one. A run that passes midnight counts for the day it began. */
  private dailyRun = 0;
  /** The day the screen was drawn: the menus show today's song. */
  private drawn = 0;
  private shot: Shot = 'title';
  private box = { left: 0, top: 0 };
  private mouse: [number, number] = [0, 0];
  /** Somebody's score to beat, from the address, until it is beaten or left. */
  private challenge = readChallenge(location.search, SONGS.map((s) => s.id));
  /** The same while it is being played, also after it was beaten: the song may be locked otherwise. */
  private dare: Challenge | null = null;
  /** What the results show, for when the player comes back to them from a video. */
  private result: { s: Session; best: boolean; reward: Reward; growth: Growth; dare: ReturnType<typeof verdict> | null } | null = null;
  /** The video that is being made, and the one that is done. */
  private film: Film | null = null;
  private clip: { file: File; url: string } | null = null;
  /** Something to say once the player is back in this tab. */
  private later = '';
  private cal: { ticks: number[]; taps: number[]; start: number } | null = null;
  private wake: { release(): Promise<void> } | null = null;
  private readonly bot: BotMode | null;
  /** Frames left of hidden effect warm-up, done behind the first loading card of a dance, and of a fight. */
  private warmFrames = 0;
  private readonly warm = new Set<'dance' | 'fight'>();
  private warmGame: GameLogic | null = null;
  readonly frameTimes: number[] = [];

  constructor(dancer: DancerFile, hair: DancerFile, clothes: Clothes) {
    this.clothes = clothes;
    const q = new URLSearchParams(location.search);
    const auto = q.get('auto');
    this.bot = auto === 'perfect' || auto === 'sloppy' || auto === 'none' ? auto : null;
    if (q.has('hands')) this.hands = q.get('hands') === '2' ? 2 : 1;
    const mode = q.get('mode');
    if (mode === 'dance' || mode === 'street' || mode === 'boss') this.mode = this.arena = mode;
    this.stage = new Stage(this.stageEl, dancer, hair, clothes, this.outfit);
    this.fields = { dance: new Playfield(this.fieldEl), fight: new Targets(this.fieldEl) };
    this.hud = new Hud($('#hud'));
    for (const field of Object.values(this.fields)) {
      field.onOrb = (p) => {
        if (!this.session?.duel) this.stage.dancer.pulse(0.5 + p * 0.5);
        this.stage.hit(0.2 * p);
      };
      field.onCoin = () => this.hud.clink();
    }
    this.applySettings();
    this.resize();
    this.bind();
    // Test entry: /?auto=perfect&song=last-bell&diff=hard&hands=2&from=40 starts a run at once.
    const want = SONGS.find((s) => s.id === q.get('song')) ?? (q.get('song') === TUTORIAL.id ? TUTORIAL : null);
    const d = DIFFICULTIES.find((x) => x === q.get('diff'));
    // Browsers block sound until a tap, so the menu music starts from a splash screen.
    this.show(this.bot && want ? 'title' : 'splash');
    // A new player's first tap leads straight into the warm-up, so its files are fetched while the splash screen waits.
    if (this.screen === 'splash' && !save.tutorialDone) {
      audio.fetchAhead(TUTORIAL.id);
      void this.file(TUTORIAL.id);
      void this.maps(TUTORIAL.id);
    }
    if (this.bot && want) void audio.unlock().then(() => this.play(want, d ?? 'easy', Number(q.get('from') ?? 0)));
    const lost = this.lost().map((slot) => worn(save.outfit, slot).piece.name);
    if (lost.length) this.missing(new Intl.ListFormat('en-GB').format(lost));
    requestAnimationFrame(this.loop);
  }

  /** Whether a song can be played at the player's level. */
  private open({ id }: SongDef) {
    return songLevel(id) <= levelOf(save.xp).level;
  }

  /** The challenge is over, and a reload doesn't bring it back. */
  private settle() {
    if (!this.challenge) return;
    this.challenge = null;
    history.replaceState(null, '', withoutChallenge(location.href));
  }

  get field() {
    return this.fields[this.arena === 'dance' ? 'dance' : 'fight'];
  }
  /** Whether she boxes in the menus. If not, she dances: always in a dress, which is not made for kicks. */
  private get fighting() {
    return this.mode !== 'dance' && !inDress(this.outfit);
  }

  /** For a fight she changes into what she had on before the dress. Afterwards she gets the dress back. */
  private async change(fight: boolean) {
    if (!inDress(save.outfit)) return;
    const want = fight ? choose(save.outfit, 'dress', 'none') : save.outfit;
    for (const { piece } of shown(want)) {
      if (!this.absent(piece)) continue;
      const file = await loadPiece(piece).catch(() => null);
      if (!file) continue;
      await this.stage.take(file);
      this.clothes.set(piece.id, file);
    }
    this.stage.dancer.wear(without(want, this.absent), this.clothes);
  }

  // ---------------------------------------------------------------- layout

  private resize = () => {
    const r = this.frameEl.getBoundingClientRect();
    this.box = { left: r.left, top: r.top };
    const safe = parseFloat(getComputedStyle(this.frameEl).getPropertyValue('--sab')) || 0;
    const layout = makeLayout(r.width, r.height, save.settings.leftHanded, safe, this.hands, this.arena, save.settings.bossBehind);
    this.stage.split = layout.top / r.height;
    this.stage.behind = save.settings.bossBehind;
    this.frameEl.classList.toggle('behind', save.settings.bossBehind);
    this.frameEl.style.setProperty('--split', `${(layout.top / r.height) * 100}%`);
    this.field.resize(r.width, r.height, layout);
    this.loot.resize(r.width, r.height);
    if (this.session) this.session.logic.layout = layout;
    this.sizeStage();
  };

  private sizeStage() {
    const r = this.frameEl.getBoundingClientRect();
    // She dances above the notes. A fight fills the screen, and so do the menus.
    const h = this.shot === 'dance' ? this.field.layout.top + 2 : r.height;
    this.stageEl.style.width = `${r.width}px`;
    this.stageEl.style.height = `${h}px`;
    this.stage.resize(r.width, h);
  }

  private setShot(shot: Shot) {
    const before = this.shot;
    const swap = before !== shot && [before, shot].some((x) => x === 'dance' || x === 'fight');
    this.shot = shot;
    this.stage.setShot(shot);
    this.shade.classList.toggle('on', shot === 'select' || shot === 'results');
    if (!swap) return;
    this.stageEl.classList.add('swap');
    if (before === 'dance' || shot === 'dance') this.sizeStage();
    requestAnimationFrame(() => requestAnimationFrame(() => this.stageEl.classList.remove('swap')));
  }

  private applySettings() {
    const s = save.settings;
    this.stage.calm = this.fields.dance.calm = this.fields.fight.calm = this.loot.calm = s.reducedFlash;
    this.frameEl.classList.toggle('calm', s.reducedFlash);
    audio.applyVolume();
  }

  // ---------------------------------------------------------------- screens

  private show(name: ScreenName) {
    this.screen = name;
    this.drawn = dayOf();
    this.rewards?.stop();
    this.rewards = null;
    const html: Partial<Record<ScreenName, () => string>> = {
      splash: ui.splashScreen, title: () => ui.titleScreen(this.hands, this.fighting), select: () => ui.selectScreen(this.song, this.diff, this.hands, this.mode), settings: ui.settingsScreen,
      calibrate: ui.calibrateScreen, style: ui.styleScreen, ready: ui.readyScreen, pause: () => ui.pauseScreen(!!this.session?.song.tutorial),
      challenge: () => ui.challengeScreen(this.challenge!), film: ui.filmScreen, clip: () => ui.clipScreen(this.clip!.url, this.clip!.file.size, this.filmLength, canSend(this.clip!.file)),
    };
    const scroll = this.screens.querySelector('.songs')?.scrollTop ?? 0;
    this.screens.innerHTML = html[name]?.() ?? '';
    const list = this.screens.querySelector('.songs');
    if (list) {
      list.scrollTop = scroll;
      list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    }
    this.fieldEl.classList.toggle('live', name === 'play');
    this.frameEl.classList.toggle('film', name === 'film');
    if (name === 'play' || name === 'film') this.fieldEl.classList.remove('gone');
    // On the style screen her fists come down, so the clothes stay easy to see.
    const playing = name === 'play' || name === 'loading' || name === 'pause' || name === 'fail' || name === 'film';
    this.stage.dancer.stance = (playing ? this.arena !== 'dance' : this.fighting && name !== 'style') ? 'guard' : 'groove';
    if (name === 'splash' || name === 'title' || name === 'challenge') this.setShot('title');
    if (name === 'select') this.setShot('select');
    if (name === 'style') {
      this.showStyleTab(this.styleTab);
      for (const slot of this.lost()) void this.pickClothes(slot, worn(save.outfit, slot).piece.id, inDress(save.outfit));
    }
    // Whatever she was boxing at, on the style screen too.
    this.stage.dancer.faceFront();
    if (name === 'play' || name === 'loading' || name === 'film') this.setShot(this.arena === 'dance' ? 'dance' : 'fight');
    // While the theme plays, its sections set the colours.
    if ((name === 'splash' || name === 'title' || name === 'challenge') && !this.menu) this.stage.setPalette(MENU.palettes[0], 'verse', 0.55);
    if (name === 'title' || name === 'challenge') void this.startMenu();
    if (name === 'calibrate') this.startCalibration();
    else this.cal = null;
  }

  /** Clothes with a file of their own that has not arrived. */
  private readonly absent = ({ id, file }: Piece) => !!file && !this.clothes.has(id);
  /** What she has on, or tries on. */
  private get look() {
    return this.trial ?? save.outfit;
  }
  /** The same without clothes that could not be loaded. */
  private get outfit() {
    return without(this.look, this.absent);
  }
  /** Where she should have on something that could not be loaded. */
  private lost() {
    return SLOTS.filter((slot) => !hidden(save.outfit, slot) && this.absent(worn(save.outfit, slot).piece));
  }

  private showStyleTab(tab: ui.StyleTab) {
    this.styleTab = tab;
    this.refresh();
    this.showPicked();
    const close: Partial<Record<ui.StyleTab, Shot>> = { hair: 'styleHair', shoes: 'styleShoes', gloves: 'styleGloves' };
    this.setShot(close[tab] ?? 'style');
  }

  /** Brings the rows of the style screen up to date. Buttons that stay are only marked anew, and with them the focus and the scroll position stay. */
  private refresh() {
    if (this.screen !== 'style') return;
    const bar = $('#buy-bar'), bill = ui.buyBar(this.look);
    if (bar.dataset.now !== bill) {
      bar.dataset.now = bill;
      bar.innerHTML = bill;
    }
    const sheet = $('#style-sheet'), next = document.createElement('div');
    next.innerHTML = ui.styleSheet(this.outfit, this.styleTab, this.coming.get(this.styleTab)?.id);
    if (!sheet.children.length) return sheet.replaceChildren(...next.children);
    const copy = (from: Element, to: Element, ...names: string[]) => names.forEach((n) => from.hasAttribute(n) ? to.setAttribute(n, from.getAttribute(n)!) : to.removeAttribute(n));
    const items = (row: Element) => [...row.children].map((b) => b.textContent! + b.getAttribute('style') + b.getAttribute('aria-label')).join();
    for (const [i, row] of [...next.children].entries()) {
      const old = sheet.children[i];
      copy(row, old, 'aria-label');
      if (items(old) !== items(row)) old.replaceChildren(...row.children);
      else [...row.children].forEach((b, k) => copy(b, old.children[k], 'class', 'aria-pressed', 'aria-busy'));
    }
  }

  private showPicked() {
    this.screens.querySelectorAll('.rack .on').forEach((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  /** Puts a look on her. It is saved once all of it is hers. */
  private dress(outfit: Outfit) {
    this.trial = missing(outfit, save.owned).length ? outfit : null;
    if (!this.trial) save.outfit = wearable(outfit, save.owned);
    this.changed();
  }

  /** Back into her own clothes and hair. */
  private async untry() {
    if (!this.trial) return;
    const { hair } = this.trial;
    this.trial = null;
    if (hair !== save.outfit.hair) {
      // It is already there: she had it on before.
      const file = await loadHair(save.outfit.hair).catch(() => null);
      if (file && this.look.hair === save.outfit.hair) this.stage.dancer.setHair(file, hairOf(save.outfit).style);
    }
    this.changed();
  }

  /** Something arrived that isn't hers, and she is no longer trying things on. */
  private late(key: string) {
    return this.screen !== 'style' && !owns(save.owned, key);
  }

  private buy() {
    const before = save.gold, { outfit } = this;
    if (!this.trial || !buy(this.trial, levelOf(save.xp).level)) return;
    // Something that isn't open yet can stay on for a while.
    if (!missing(this.trial, save.owned).length) this.trial = null;
    const from = this.loot.at(this.screens.querySelector('[data-r=coin]')!), to = this.stage.heartOnScreen();
    this.loot.send('coin', from, to, Math.min(18, Math.ceil((before - save.gold) / 60)), { done: () => this.stage.dancer.pulse(0.7) });
    this.loot.burst(to, 40, ['#ffc44d', '#ffffff', '#ff5fc4']);
    this.loot.ring(to, 130, '#ffc44d', 0.45);
    audio.sfx('buy');
    this.stage.dancer.wear(outfit, this.clothes);
    this.refresh();
    $('#wallet').innerHTML = ui.wallet();
    this.turnRound();
  }

  private changed() {
    persist();
    this.stage.dancer.wear(this.outfit, this.clothes);
    this.stage.dancer.pulse(0.6);
    this.refresh();
  }

  private pickColour(id: string) {
    const { look, styleTab: tab } = this;
    this.dress(tab === 'hair' ? { ...look, hairColour: id } : { ...look, colours: { ...look.colours, [worn(this.outfit, tab).piece.id]: id } });
  }

  private async pickPiece(id: string) {
    const tab = this.styleTab;
    await (tab === 'hair' ? this.pickHair(id) : this.pickClothes(tab, id));
    // A slow download may end while another tab is open.
    if (this.styleTab === tab) this.showPicked();
  }

  /** Waits for a piece while she keeps what she has on. Nothing comes back if it can't be loaded, or if another one was chosen instead by then. */
  private async bring<T>(tab: ui.StyleTab, id: string, name: string, file: Promise<T>) {
    const job = { id };
    this.coming.set(tab, job);
    this.refresh();
    const got = await file.catch(() => null);
    await this.noSong();
    if (this.coming.get(tab) !== job) return null;
    this.coming.delete(tab);
    this.refresh();
    if (!got) this.missing(name);
    return got;
  }

  /** Putting something on for the first time takes longer than a frame, so that waits for the end of a song. */
  private async noSong() {
    while (this.session) await new Promise((r) => setTimeout(r, 200));
  }

  private async pickHair(id: string) {
    const file = await this.bring('hair', id, HAIRSTYLES.find((h) => h.id === id)!.name, loadHair(id));
    if (!file || id === this.look.hair || this.late(`hair:${id}`)) return;
    const outfit = { ...this.look, hair: id };
    this.stage.dancer.setHair(file, hairOf(outfit).style);
    this.dress(outfit);
    this.turnRound();
  }

  /** `under`: whether a bottom is meant for under a dress. */
  private async pickClothes(slot: Slot, id: string, under = inDress(this.outfit)) {
    const piece = pieces(slot).find((p) => p.id === id)!;
    // Of a dress and a top, the last one chosen counts.
    if (slot === 'top') this.coming.delete('dress');
    if (slot === 'dress' && id !== 'none') this.coming.delete('top');
    const fetch = async () => {
      if (!this.absent(piece)) return true;
      const file = await loadPiece(piece);
      await this.noSong();
      await this.stage.take(file);
      this.clothes.set(id, file);
      return true;
    };
    if (!(await this.bring(slot, id, piece.name, fetch())) || this.late(pieceKey(id))) return;
    const before = inDress(this.outfit);
    this.dress(choose(this.look, slot, id, under));
    if (!before && inDress(this.outfit)) this.turnRound();
  }

  /** Shows a new hairstyle or dress from all sides, and how it swings. */
  private turnRound() {
    if (this.screen === 'style') this.stage.dancer.trigger('spinR', { t: this.dancerTime, spb: 0.62, tier: 1 });
  }

  private missing(name: string) {
    this.toast(`${name} could not be loaded. Check the connection and try again.`);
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
      // A message that is up already matters more than the theme.
      if (!$('#toast').matches('.on')) this.toast((e as Error).message);
    }
  }

  /** True on the title screen, the style screen and settings opened from it, and on a challenge. */
  private get onMainMenu() {
    const screen = this.screen === 'settings' ? this.before : this.screen;
    return screen === 'title' || screen === 'style' || screen === 'challenge';
  }

  // ---------------------------------------------------------------- playing

  /** `dare`: the challenge it is played for. That also opens a song that is locked. */
  private async play(song: SongDef, diff: Difficulty, from = 0, dare: Challenge | null = null) {
    if (!this.open(song) && !this.bot && !dare) return;
    const job = ++this.startJob;
    this.dare = dare;
    this.result = null;
    const day = dayOf();
    this.dailyRun = !song.tutorial && song.id === this.today(day) ? day : 0;
    this.stopPreview();
    this.session?.dispose();
    this.session = null;
    this.hud.show(false);
    this.arena = dare ? dare.mode : song.tutorial && this.mode === 'boss' ? 'street' : this.mode;
    this.resize();
    const kind = this.arena === 'dance' ? 'dance' : 'fight';
    if (!this.warm.has(kind)) {
      this.warm.add(kind);
      this.warmFrames = 45;
      this.warmGame = null;
    }
    this.show('loading');
    this.screens.innerHTML = ui.loadingScreen(song, song.tutorial ? 'Warm-up' : `${diff[0].toUpperCase() + diff.slice(1)}${this.hands === 2 ? ' · 2 hands' : ''}${{ dance: '', street: ' · Street', boss: ' · Boss' }[this.arena]} · ${Math.round(song.bpm)} BPM`);
    // A boss battle has its own camera, which is not there before the fighters are.
    if (this.warmFrames > 0 || this.arena === 'boss') this.screens.firstElementChild!.classList.add('cover-all');
    const shown = performance.now();
    try {
      const [file, { charts }, buffer] = await Promise.all([this.file(song.id), this.maps(song.id), audio.load(song.id)]);
      if (this.arena === 'boss') audio.armPowers();
      await this.change(this.arena !== 'dance');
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
      // Whoever gets to a song without the warm-up, because it could not be loaded, doesn't need it any more.
      if (!song.tutorial && !this.bot) this.warmedUp();
      await this.stayAwake();
    } catch (e) {
      // Effects that are being warmed up would stay in the picture.
      while (this.warmFrames > 0) await new Promise((r) => setTimeout(r, 30));
      if (job !== this.startJob) return;
      if (!song.tutorial) {
        this.toast(`${(e as Error).message}. Check the connection and try again.`);
        return this.leave(this.dare && this.challenge ? 'challenge' : 'select');
      }
      // The title offers both: "How to play" to try again, and "Play" to go without.
      this.missing('The warm-up');
      this.leave(this.challenge ? 'challenge' : 'title');
    }
  }

  /** Keeps the screen on while playing (only available on secure pages). */
  private async stayAwake() {
    void this.wake?.release();
    this.wake = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  }

  /** The id of the song of a day. */
  private today(day = dayOf()) {
    return dailySong(SONGS.map((s) => s.id), day);
  }

  /** Nobody is sent into the warm-up again after this. */
  private warmedUp() {
    if (save.tutorialDone) return;
    save.tutorialDone = true;
    persist();
  }

  private leave(to: 'select' | 'title' | 'challenge' = 'select') {
    this.session?.dispose();
    this.session = null;
    this.result = this.dare = null;
    if (to !== 'challenge') this.settle();
    void this.wake?.release();
    this.wake = null;
    this.stage.dancer.relax(this.idleT);
    void this.change(false);
    this.show(to);
    if (to === 'select') void this.startPreview();
  }

  private failed() {
    // In a boss battle they both stay where the last blow left them.
    if (this.arena === 'dance') this.stage.dancer.freeze('slump', this.dancerTime, 0.5);
    else if (!this.session?.duel) this.stage.dancer.freeze('down', this.dancerTime, 0.3);
    this.show('fail');
    const s = this.session!, { reward, growth } = this.reward(s, false);
    this.screens.innerHTML = ui.failScreen(this.arena, Math.round(s.progress * 100), s.logic.board.kos, s.duel?.hp, reward.lines, growth);
    this.present(reward, growth, 0.5);
  }

  /** What a run brought in. It is saved at once, whatever is shown afterwards. The test player earns nothing. */
  private reward({ mode, chart, logic: { board } }: Session, won: boolean, record?: Run['record']) {
    const { kos, coins, accuracy, rank, fullCombo } = board;
    const daily = !this.bot && this.dailyRun && earnsDaily(won, rank) ? finishDaily(this.dailyRun) : 0;
    const reward = rewardOf({ mode, difficulty: chart.difficulty, kos, coins, accuracy, rank, fullCombo, won, record, daily });
    return { reward, growth: earn(reward, !this.bot) };
  }

  private present(reward: Reward, growth: Growth, wait: number) {
    this.rewards = new RewardShow({
      panel: $('#reward'), reward, growth, loot: this.loot, wait,
      onLevel: () => {
        if (this.screen !== 'results') return;
        this.stage.confetti(150, true);
        this.stage.fireworks(1.4);
        this.stage.dancer.trigger('victory', { t: this.dancerTime, spb: 0.55, tier: 1 });
        setTimeout(() => this.screen === 'results' && this.stage.dancer.freeze('victory', this.dancerTime, 0.2), 1000);
      },
      onEnd: () => {
        if (growth.to > growth.from) this.screens.insertAdjacentHTML('beforeend', ui.levelCard(growth));
      },
    });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.rewards.skip();
  }

  private finished(s: Session) {
    this.hud.show(false);
    if (s.song.tutorial) {
      this.warmedUp();
      if (this.challenge) this.leave('challenge');
      else this.show('ready');
      return;
    }
    const b = s.logic.board;
    const known = !!save.best[bestKey(s.song.id, s.chart.difficulty, this.hands, s.mode)];
    const best = this.bot || !s.won ? false : recordBest(s.song.id, s.chart.difficulty, this.hands, s.mode, { score: b.score, accuracy: b.accuracy, rank: b.rank, fullCombo: b.fullCombo });
    const { reward, growth } = this.reward(s, s.won, !best ? undefined : known ? 'best' : 'first'), dare = this.dare && verdict(b.score, this.dare.score);
    if (dare?.beaten) this.settle();
    this.result = { s, best, reward, growth, dare };
    this.showResult();
    this.present(reward, growth, 1.3);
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

  /** The end of a run: she shows how she feels about it. */
  private bow({ won, logic: { board } }: Session) {
    this.stage.face(null);
    this.setShot('results');
    this.stage.dancer.freeze(!won ? 'slump' : board.stars >= 1 ? 'victory' : 'peace', this.dancerTime, 0.3);
  }

  private showResult() {
    const { s, best, reward, growth, dare } = this.result!, ways = this.ways(s);
    this.screen = 'results';
    this.fieldEl.classList.remove('live');
    this.frameEl.classList.remove('film');
    this.bow(s);
    this.screens.innerHTML = ui.resultScreen(s.song, s.chart.difficulty, this.hands, s.mode, s.logic.board, best, s.duel?.hp, reward.lines, growth, dare, ways.link || ways.seconds > 0);
  }

  /** Coming back from a video: everything is as it was left, and nothing is paid again. */
  private backToResult() {
    const { s, reward, growth } = this.result!, { after, to } = growth;
    this.session = s;
    this.showResult();
    $('#final-score').textContent = s.logic.board.score.toLocaleString('en-US');
    this.present(reward, { before: after, after, from: to, to }, 0);
    this.rewards!.skip();
  }

  // ---------------------------------------------------------------- sharing

  /** How a run can be shared. A link always asks for one hand. */
  private ways(s: Session) {
    return { link: !s.duo, seconds: canFilm() && s.log.length ? s.length + CARD : 0 };
  }

  private share() {
    if (!this.result) return;
    // The counting would go on behind the card.
    this.rewards?.skip();
    const { link, seconds } = this.ways(this.result.s);
    this.screens.insertAdjacentHTML('beforeend', ui.shareCard(link, seconds));
  }

  private async sendChallenge() {
    const { s } = this.result!, score = s.logic.board.score, diff = s.chart.difficulty;
    const link = challengeLink(location.origin + location.pathname, { song: s.song.id, mode: s.mode, diff, score });
    const how = await sendLink(link, `I scored ${score.toLocaleString('en-US')} in ${s.song.title} (${ui.kindOf(diff, s.mode)}). Can you beat me?`);
    if (how === 'copied') this.toast('Link copied. Paste it into a chat.');
    const button = this.screens.querySelector('.sharing [data-act=send-link]');
    if (how !== 'failed' || !button) return;
    button.outerHTML = ui.linkField(link);
    this.screens.querySelector<HTMLInputElement>('.link input')!.select();
  }

  /** Plays the run again from its log and records that. Nothing was recorded while it was played, so it was as smooth as ever. */
  private async makeFilm() {
    const { result } = this;
    if (!result || this.film) return;
    const { s } = result, job = ++this.startJob;
    // The part that finishes the file comes first: without it the replay would be for nothing.
    const tools = await import('./share/mp4.ts').catch(() => null);
    if (job !== this.startJob || !this.screens.querySelector('.sharing') || document.hidden) return;
    if (!tools) return this.toast('The video maker could not be loaded. Check the connection and try again.');
    s.dispose();
    this.show('film');
    const { board } = s.logic, credits = { title: s.song.title, kind: ui.kindOf(s.chart.difficulty, s.mode, this.hands), board, lost: !s.won };
    try {
      this.film = new Film({ scene: this.scene(), sound: audio.startTape(), length: s.length, credits });
    } catch {
      return this.stopFilm(CANT_FILM);
    }
    const { film } = this, run = new Session({ ...s.setup, bot: null, replay: s.log, hooks: { onEnd: () => {
      this.hud.show(false);
      this.bow(s);
      film.end();
      setTimeout(() => void finish(), CARD * 1000);
    }, onFail: () => this.stopFilm(CANT_FILM) } });
    const finish = async () => {
      if (this.film !== film) return;
      try {
        const raw = await film.finish();
        if (this.film !== film) return;
        audio.stopTape();
        $('.filming b').textContent = 'Finishing the video';
        const file = await tools.tidy(raw, film.length, film.at(cue));
        if (this.film !== film) return;
        this.film = null;
        run.dispose();
        this.clip = { file: new File([file], `glidebeat-${s.song.id}.mp4`, { type: 'video/mp4' }), url: URL.createObjectURL(file) };
        this.show('clip');
      } catch (e) {
        console.warn(e);
        if (this.film === film) this.stopFilm(CANT_FILM);
      }
    };
    this.session = run;
    run.start();
    film.start();
    // It tells where the sound of the file starts: see mp4.ts.
    const cue = audio.cue('count', 0.5);
    await this.stayAwake();
  }

  private get filmLength() {
    return this.result!.s.length + CARD;
  }

  private scene() {
    const { width, height, top } = this.field.layout;
    return { stage: this.stageEl, field: this.fieldEl, hud: this.hud, width, height: height + top, split: top, behind: save.settings.bossBehind };
  }

  /** Gives up on the video that is being made. */
  private stopFilm(why = '') {
    this.film?.close();
    this.film = null;
    audio.stopTape();
    if (this.session !== this.result!.s) this.session?.dispose();
    this.backToResult();
    if (why) this.toast(why);
  }

  /** One picture for the video, and how far it is. */
  private roll(film: Film, s: Session) {
    if (film.broken) return this.stopFilm(CANT_FILM);
    film.frame(s, this.scene());
    const left = Math.max(0, film.length - film.time), text = left ? `${ui.clock(Math.ceil(left))} left. Stay in this tab` : 'Almost done', el = $('#film-left');
    if (el.textContent !== text) el.textContent = text;
    $('#film-bar').style.transform = `scaleX(${(1 - left / film.length).toFixed(4)})`;
  }

  private closeClip() {
    if (this.clip) URL.revokeObjectURL(this.clip.url);
    this.clip = null;
    this.backToResult();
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
        // Without frames there is no picture. Once the file is being finished, it can go on alone.
        if (this.film?.recording) {
          this.stopFilm();
          this.later = 'The video stopped because you left the game.';
        }
        this.pause();
        if (this.preview) audio.stop(0.05);
        else if (!this.session) this.stopPreview(0.05);
      } else {
        if (this.later) this.toast(this.later);
        this.later = '';
        // Today's song may be another one by now.
        if (this.drawn !== dayOf() && (this.screen === 'title' || this.screen === 'select')) this.show(this.screen);
        if (this.screen === 'select') void this.startPreview();
        else if (this.onMainMenu) void this.startMenu();
      }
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
        else if (this.screen === 'film') this.stopFilm();
      } else if (this.screen === 'play' && /^[zx]$/i.test(e.key)) this.session?.key(true, /z/i.test(e.key) ? 0 : 1, ...this.mouse);
    });
    addEventListener('keyup', (e) => {
      if (this.screen === 'play' && /^[zx]$/i.test(e.key)) this.session?.key(false, /z/i.test(e.key) ? 0 : 1, ...this.mouse);
    });

    this.frameEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      // During the reward a tap anywhere shows all of it. So does a button if there is a new level to be seen first.
      if (this.rewards && !this.rewards.over && (!b || this.rewards.promises)) return this.rewards.skip();
      // Browsers only share during a tap, so nothing may come before that.
      if (b && /^send/.test(b.dataset.act!)) return this.act(b.dataset.act!, b);
      if (b) void audio.unlock().then(() => this.act(b.dataset.act!, b));
    });
    // On the style screen, dragging beside the rows turns the dancer.
    let grip: { id: number; x: number } | null = null;
    this.screens.addEventListener('pointerdown', (e) => {
      if (this.screen === 'style' && !grip && (e.target as HTMLElement).matches('.style')) grip = { id: e.pointerId, x: e.clientX };
    });
    addEventListener('pointermove', (e) => {
      if (grip?.id !== e.pointerId || this.screen !== 'style') return;
      this.stage.dancer.turnBy((e.clientX - grip.x) * 0.012);
      grip.x = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => { if (grip?.id === e.pointerId) grip = null; });
    dragScroll(this.screens);
    dragSliders(this.screens);
    // A mouse wheel scrolls the rows sideways.
    this.screens.addEventListener('wheel', (e) => {
      const row = (e.target as HTMLElement).closest('.rack');
      if (row && !e.deltaX) row.scrollLeft += e.deltaY;
    }, { passive: true });
    this.screens.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      const k = el.dataset.set as keyof Settings | undefined;
      if (!k) return;
      if (el.type === 'range') el.style.setProperty('--v', el.value);
      const s = save.settings as unknown as Record<string, unknown>;
      s[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      persist();
      this.applySettings();
      if (k === 'quality') this.stage.setQuality(save.settings.quality);
      if (k === 'leftHanded' || k === 'bossBehind') this.resize();
      if (k === 'sfx') audio.sfx('tap');
      if (k === 'vibration') buzz('heavy');
    });
  }

  private act(a: string, el: HTMLElement) {
    if (a !== 'buy') audio.sfx(/home|close|quit|untry|decline|cancel/.test(a) ? 'back' : 'ui');
    switch (a) {
      case 'enter':
        if (save.tutorialDone) this.show(this.challenge ? 'challenge' : 'title');
        else void this.play(TUTORIAL, 'easy');
        break;
      case 'accept': {
        const { challenge } = this;
        if (!challenge) break;
        // Only the address can ask for two.
        this.hands = 1;
        void this.play(SONGS.find((s) => s.id === challenge.song)!, challenge.diff, 0, challenge);
        break;
      }
      case 'decline':
        this.settle();
        this.show('title');
        break;
      case 'share':
        this.share();
        break;
      case 'close-share':
        this.screens.querySelector('.sharing')?.remove();
        break;
      case 'send-link':
        void this.sendChallenge();
        break;
      case 'film':
        void this.makeFilm();
        break;
      case 'cancel-film':
        this.stopFilm();
        break;
      case 'send-video':
        void sendFile(this.clip!.file).then((ok) => ok || this.toast('Sharing did not work. Save the video instead.'));
        break;
      case 'save-video':
        download(this.clip!.url, this.clip!.file.name);
        break;
      case 'close-clip':
        this.closeClip();
        break;
      case 'daily': {
        const id = this.today();
        this.song = SONGS.findIndex((s) => s.id === id);
        save.lastSong = id;
        persist();
        this.leave();
        break;
      }
      case 'play-menu':
      case 'to-select':
        this.leave();
        break;
      case 'tutorial':
        void this.play(TUTORIAL, 'easy');
        break;
      case 'close-level':
        this.screens.querySelector('.levelup')?.remove();
        break;
      case 'buy':
        this.buy();
        break;
      case 'untry':
        // Also whatever is still on its way.
        this.coming.clear();
        void this.untry();
        break;
      case 'home':
        save.seen.songs = levelOf(save.xp).level;
        persist();
        this.stopPreview();
        this.show('title');
        break;
      case 'style':
        this.show('style');
        break;
      case 'close-style':
        save.seen.shop = levelOf(save.xp).level;
        void this.untry();
        persist();
        this.show('title');
        break;
      case 'style-tab':
        this.showStyleTab(el.dataset.tab as ui.StyleTab);
        break;
      case 'piece':
        void this.pickPiece(el.dataset.id!);
        break;
      case 'colour':
        this.pickColour(el.dataset.id!);
        break;
      case 'song':
        this.song = Number(el.dataset.i);
        if (this.open(SONGS[this.song])) save.lastSong = SONGS[this.song].id;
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
        this.mode = this.arena = el.dataset.m as Mode;
        save.mode = this.mode;
        persist();
        this.resize();
        this.stage.dancer.relax(this.idleT);
        this.show('select');
        break;
      case 'start':
        save.seen.songs = levelOf(save.xp).level;
        persist();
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
        if (this.session) void this.play(this.session.song, this.session.chart.difficulty, 0, this.dare);
        break;
      case 'quit':
        if (this.session?.song.tutorial) {
          this.warmedUp();
          if (this.challenge) {
            this.leave('challenge');
            break;
          }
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

  /** Clock used by the dancer outside of songs. */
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
    this.rewards?.update(dt);
    this.loot.update(dt);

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
      this.danceMenu(t, beat);
    } else if (this.preview && audio.playing) {
      t = audio.songTime();
      beat = (t * this.preview.song.bpm) / 60;
      this.idleT = t;
      this.dancePreview(t);
    } else if (!s) this.danceIdle(beat);
    this.stage.render(t, beat, playing || !s || s.state === 'over' || s.state === 'failing' ? dt : 0.0001, audio.analyser);
    if (this.film && s) this.roll(this.film, s);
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
    if (frame === 0) this.stage.warm(this.arena !== 'dance');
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

  private danceIdle(beat: number) {
    const b = Math.floor(beat);
    if (b === this.idleBeat || (this.screen !== 'splash' && this.screen !== 'title')) return;
    this.idleBeat = b;
    if (b % 4) return;
    if (this.fighting) this.shadowBox(IDLE_BLOWS[(b / 4) % IDLE_BLOWS.length], this.idleT, 60 / 112);
    else this.stage.dancer.trigger(IDLE_MOVES[(b / 4) % IDLE_MOVES.length], { t: this.idleT, spb: 60 / 112, tier: 1 });
  }

  /** Follows the menu theme's choreography and section colours, repeat after repeat. */
  private danceMenu(t: number, beat: number) {
    if (beat < 0) return;
    const length = MENU.bars * 4;
    const repeat = Math.floor(beat / length);
    const at = beat - repeat * length;
    const section = MENU.sections.findLast((s) => at >= s.bar * 4)!;
    if (section !== this.menuSection) {
      this.menuSection = section;
      this.stage.setPalette(MENU.palettes[section.palette], section.kind, section.energy);
    }
    const steps = this.fighting ? MENU.boxing : MENU.dance;
    const i = steps.findLastIndex(([start]) => at >= start);
    const step = repeat * steps.length + i;
    if (i < 0 || step === this.menuStep) return;
    this.menuStep = step;
    const [start, move, hold = 1] = steps[i];
    const spb = 60 / MENU.bpm;
    // A move that is long overdue (after a slow frame) is skipped rather than played late.
    // On the style screen she only grooves, so what she wears stays easy to see.
    if ((at - start) * spb >= 0.2 || this.screen === 'style') return;
    if (this.fighting) this.shadowBox(move, t, spb, hold * spb);
    else this.stage.dancer.trigger(move, { t, spb, hold: hold * spb, tier: 1 });
  }

  /** In the song list she performs the song's real choreography, or shadow-boxes to its beat map. */
  private dancePreview(t: number) {
    const p = this.preview!;
    const { notes } = p.file.charts.normal!;
    if (p.next === 0) p.next = notes.findIndex((n) => n.t >= p.from - 0.01);
    while (p.next < notes.length && notes[p.next].t <= t) {
      const n = notes[p.next];
      const blow = p.blows[p.next++];
      if (t - n.t >= 0.2 || n.t >= p.to) continue;
      const spb = 60 / p.song.bpm;
      if (this.fighting) this.shadowBox(blow, t, spb, n.end - n.t);
      else this.stage.dancer.trigger(n.move, { t, spb, hold: n.end - n.t, tier: 1, accent: n.accent });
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
