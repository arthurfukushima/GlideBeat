// One play-through of a song: connects the rules to sound, stage, effects and overlay.

import type { Chart, SongFile } from '../charts/types.ts';
import { audio } from '../core/audio.ts';
import { save } from '../core/store.ts';
import { Brawl } from '../fight/brawl.ts';
import { Floor } from '../fight/floor.ts';
import { Road } from '../fight/road.ts';
import type { SongDef } from '../songs/index.ts';
import type { Stage } from '../stage/stage.ts';
import type { Hud } from '../ui/hud.ts';
import { Bot, type BotMode } from './bot.ts';
import { handAt, toPx } from './layout.ts';
import { type GameEvent, GameLogic } from './logic.ts';
import type { Playfield } from './playfield.ts';

const LEAD_IN = 2.4;
const TIPS: [number, number, string, string][] = [
  [0, 16, 'Tap on the beat', 'Touch each enemy as its ring closes to knock it out.'],
  [17, 28, 'Drag them along', 'Press the enemy, then keep your thumb on it to the end of the ribbon.'],
  [29, 40, 'Throw the gold ones', 'Press, then swipe the way the arrow points.'],
  [41, 64, 'Put it together', 'Every note you miss is a hit you take.'],
];
const DUO_TIPS: typeof TIPS = [
  [0, 15, 'A thumb for each side', 'Left thumb fights the left half, right thumb the right half.'],
  [16, 21, 'Both at once', 'Tap linked enemies together.'],
  [22, 32, 'Drag them along', 'Keep your thumb on the enemy, on its own side of the line.'],
  [33, 41, 'Throw the gold ones', 'Press, then swipe the way the arrow points.'],
  [42, 53, 'One holds, one taps', 'Keep hold of one enemy while the other thumb taps.'],
  [54, 64, 'Put it together', 'Every note you miss is a hit you take.'],
];

export interface SessionHooks {
  onEnd(s: Session): void;
  onFail(s: Session): void;
}

export class Session {
  readonly song: SongDef;
  readonly chart: Chart;
  readonly logic: GameLogic;
  readonly bots: Bot[];
  readonly brawl: Brawl;
  private readonly road: Road;
  state: 'play' | 'paused' | 'resuming' | 'failing' | 'ending' | 'over' = 'play';
  private readonly file: SongFile;
  private readonly buffer: AudioBuffer;
  private readonly stage: Stage;
  private readonly field: Playfield;
  private readonly hud: Hud;
  private readonly hooks: SessionHooks;
  private readonly spb: number;
  private readonly lastEnd: number;
  private readonly from: number;
  private section = -1;
  private botTimer = 0;
  private wait = 0;
  private counted = 0;
  private lastMilestone = 0;
  private lastT = -LEAD_IN;
  /** Hands whose key is held down, in two-handed play. */
  private readonly keys = new Set<0 | 1>();
  /** Difference in ms between each hit and the beat, for tests and tuning. */
  readonly errors: number[] = [];
  /** Longest frame during play in ms, for tests and tuning. */
  worstFrame = 0;

  constructor(o: { song: SongDef; file: SongFile; chart: Chart; buffer: AudioBuffer; stage: Stage; field: Playfield; hud: Hud; bot?: BotMode | null; from?: number; hooks: SessionHooks }) {
    this.song = o.song;
    this.file = o.file;
    this.chart = o.chart;
    this.buffer = o.buffer;
    this.stage = o.stage;
    this.field = o.field;
    this.hud = o.hud;
    this.hooks = o.hooks;
    this.spb = 60 / o.song.bpm;
    this.logic = new GameLogic(o.chart, o.field.layout, (e) => this.on(e), { noFail: save.settings.noFail || o.song.tutorial });
    const { sections } = o.file;
    const end = o.chart.notes[o.chart.notes.length - 1].end;
    // Less movement for players who asked for less flashing.
    this.road = new Road(sections, this.spb, end, save.settings.reducedFlash ? 0.5 : 1);
    this.brawl = new Brawl(this.logic, o.stage.dancer, o.stage, new Floor(this.logic, this.road, save.settings.reducedFlash));
    this.from = o.from ?? 0;
    if (this.from) this.logic.skipTo(this.from + 0.5);
    const { bot } = o;
    this.bots = !bot ? [] : this.duo ? [new Bot(this.logic, bot, 0), new Bot(this.logic, bot, 1)] : [new Bot(this.logic, bot)];
    this.lastEnd = end;
  }

  get duo() {
    return this.chart.hands === 2;
  }

  get time() {
    return this.state === 'play' || this.state === 'ending' ? audio.songTime() : this.lastT;
  }

  get beat() {
    return this.time / this.spb;
  }

  get progress() {
    return Math.max(0, Math.min(1, this.time / this.lastEnd));
  }

  get feverOn() {
    return this.logic.board.feverUntil > 0;
  }

  start() {
    this.field.reset();
    this.stage.setFever(false);
    this.stage.dancer.baseMood = 'cool';
    this.stage.dancer.relax(this.from - LEAD_IN);
    this.stage.foes = this.brawl.foes;
    this.stage.drive(this.road, this.brawl);
    this.hud.show(true, this.song.tutorial);
    audio.play(this.buffer, this.from, LEAD_IN);
    // On a timer, not per frame: real touches also arrive while a frame is being drawn.
    if (this.bots.length) this.botTimer = window.setInterval(() => this.state === 'play' && this.runBot(audio.songTime()), 4);
    if (!this.song.tutorial) this.hud.banner('READY?');
  }

  // ---------------------------------------------------------------- input

  private songTimeOf(e: PointerEvent) {
    const now = performance.now();
    return audio.songTime(Math.abs(now - e.timeStamp) < 400 ? e.timeStamp : now);
  }

  down(e: PointerEvent, x: number, y: number) {
    if (this.state !== 'play') return;
    this.field.pointer(x, y, true, e.pointerId);
    this.logic.down(e.pointerId, this.songTimeOf(e), x, y);
  }

  move(e: PointerEvent, x: number, y: number) {
    if (this.state !== 'play' || !this.logic.pointerPositions.has(e.pointerId)) return;
    this.field.pointer(x, y, false, e.pointerId);
    this.logic.move(e.pointerId, this.songTimeOf(e), x, y);
  }

  up(e: PointerEvent) {
    if (this.state === 'play') this.logic.up(e.pointerId, this.songTimeOf(e));
  }

  /** `side` is the half of the screen a key plays in two-handed mode; with one hand, keys tap at the pointer. */
  key(down: boolean, side: 0 | 1, x: number, y: number) {
    if (this.state !== 'play') return;
    if (this.duo) return this.handKey(down, side);
    if (down) this.logic.down(900, audio.songTime(), x, y);
    else this.logic.up(900, audio.songTime());
  }

  /** A mouse can't be in two places, so on a computer each hand has a key that aims by itself. */
  private handKey(down: boolean, side: 0 | 1) {
    const { logic } = this;
    const { layout } = logic;
    const hand = handAt(layout, side * layout.width);
    const id = 901 + hand;
    const t = audio.songTime();
    if (!down) {
      this.keys.delete(hand);
      logic.up(id, t);
      return;
    }
    logic.update(t);
    const l = logic.notes.find((q) => q.n.hand === hand && q.state !== 'done');
    if (!l) return;
    this.keys.add(hand);
    const [x, y] = l.state === 'active' ? logic.ball(l, t) : toPx(layout, l.n.x, l.n.y);
    logic.down(id, t, x, y);
    if (l.state !== 'armed') return;
    const dir = layout.mirror ? Math.PI - l.n.dir! : l.n.dir!;
    logic.move(id, t, x + Math.cos(dir) * layout.noteR, y + Math.sin(dir) * layout.noteR);
  }

  /** Held keys keep following their ribbon. */
  private steerKeys(t: number) {
    for (const hand of this.keys) {
      const l = this.logic.notes.find((q) => q.n.hand === hand && q.state === 'active');
      if (l) this.logic.move(901 + hand, t, ...this.logic.ball(l, t));
    }
  }

  // ---------------------------------------------------------------- pause

  pause() {
    if (this.state === 'resuming') {
      this.state = 'paused';
      return true;
    }
    if (this.state !== 'play') return false;
    this.lastT = audio.songTime();
    this.state = 'paused';
    audio.stop();
    this.logic.releaseAll();
    this.keys.clear();
    return true;
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'resuming';
    this.wait = 1.95;
    this.counted = 4;
  }

  dispose() {
    clearInterval(this.botTimer);
    this.state = 'over';
    audio.stop(0.12);
    this.hud.show(false);
    this.stage.setFever(false);
    this.stage.foes = [];
    this.stage.drive(null);
    this.stage.dancer.baseMood = 'smile';
    this.stage.dancer.goTo(0, 0);
    this.field.fever = 0;
  }

  // ---------------------------------------------------------------- events

  private tier() {
    const c = this.logic.board.combo;
    return this.feverOn ? 3 : c >= 30 ? 2 : c >= 10 ? 1 : 0;
  }

  private on(e: GameEvent) {
    const { stage, field } = this;
    const t = this.logic.time;
    const pan = 'x' in e ? (e.x / field.layout.width - 0.5) * 0.7 : 0;
    this.brawl.on(e, { t, spb: this.spb, tier: this.tier() });
    switch (e.k) {
      case 'arm':
        audio.sfx('tap', { gain: 0.6, pan });
        break;
      case 'stray':
        field.stray(e.x, e.y);
        break;
      case 'cross':
        field.cross();
        break;
      case 'tick':
        field.tick(e.x, e.y, e.ok, e.note);
        if (e.ok) {
          audio.sfx('light', { gain: 0.7, pan });
          stage.dancer.pulse(0.3);
        }
        break;
      case 'hit': {
        const target = stage.heartOnScreen();
        field.hit(e.note, e.judge, e.x, e.y, { target, part: e.part });
        const { n } = e.note;
        if (e.judge === 'miss') {
          audio.sfx('hurt', { gain: 1.2 });
          this.hud.hurt(field.calm);
          this.lastMilestone = 0;
          break;
        }
        if (e.part !== 'tail') this.errors.push((t - n.t) * 1000);
        const gain = e.judge === 'perfect' ? 1 : e.judge === 'great' ? 0.85 : 0.6;
        const heavy = e.part === 'flick' || e.part === 'tail';
        audio.sfx(heavy ? 'heavy' : 'punch', { gain, pan });
        stage.hit(heavy ? 0.9 : n.accent ? 0.6 : 0.28);
        const c = this.logic.board.combo;
        const step = c >= 100 ? 50 : 25;
        if (c > 0 && c % step === 0 && c !== this.lastMilestone && !this.song.tutorial) {
          this.lastMilestone = c;
          this.hud.banner(`${c} COMBO!`);
          stage.confetti(36);
          audio.sfx('star', { gain: 0.8 });
        }
        break;
      }
      case 'fever':
        stage.setFever(e.on);
        field.fever = e.on ? 1 : 0;
        if (e.on) {
          this.hud.banner('FEVER!', 'fever');
          audio.sfx('fever', { gain: 0.9 });
          field.celebrate();
        }
        break;
      case 'failed':
        this.state = 'failing';
        this.wait = 1.5;
        this.brawl.over = true;
        // The camera steps back, so the targets left no longer cover their enemies.
        field.el.classList.add('gone');
        stage.release();
        this.lastT = t;
        audio.windDown(1);
        stage.setFever(false);
        field.fever = 0;
        break;
    }
  }

  // ---------------------------------------------------------------- frame

  frame(dt: number) {
    const { logic, hud, stage, field } = this;
    if (this.state === 'play') {
      const t = audio.songTime();
      if (t > 0 && this.lastT > 0) this.worstFrame = Math.max(this.worstFrame, (t - this.lastT) * 1000);
      this.lastT = t;
      if (this.keys.size) this.steerKeys(t);
      logic.update(t);
      this.follow(t);
      this.brawl.update(t, dt);
      if (this.state === 'play' && logic.finished && t > this.lastEnd + 0.45) this.finish();
    } else if (this.state === 'resuming') {
      this.wait -= dt;
      const n = Math.ceil(this.wait / 0.65);
      if (n !== this.counted && n > 0) {
        this.counted = n;
        hud.count(String(n));
        audio.sfx('count');
      }
      if (this.wait <= 0) {
        // Rewind slightly for a running start; notes already judged stay judged.
        const at = Math.max(-0.6, this.lastT - 1);
        audio.play(this.buffer, Math.max(0, at), 0.06 + Math.max(0, -at), { fadeIn: 0.25 });
        logic.releaseAll(this.lastT + 0.9);
        stage.dancer.relax(at);
        this.state = 'play';
      }
    } else if (this.state === 'failing' || this.state === 'ending') {
      const before = this.wait;
      this.wait -= dt;
      this.brawl.update(this.lastT, dt);
      if (this.state === 'failing' && before >= 1.2 && this.wait < 1.2) stage.dancer.freeze('down', this.lastT + 0.3, 0.4);
      if (this.wait <= 0) {
        const failed = this.state === 'failing';
        this.state = 'over';
        clearInterval(this.botTimer);
        if (failed) this.hooks.onFail(this);
        else this.hooks.onEnd(this);
      }
    }
    hud.update(logic.board, this.progress, this.feverOn);
    const t = this.time;
    field.draw(logic, t, this.beat, dt, this.chart.approach);
  }

  private runBot(t: number) {
    const box = this.field.el.getBoundingClientRect();
    this.bots.forEach((bot, i) => {
      for (const a of bot.step(t)) {
        const type = { down: 'pointerdown', move: 'pointermove', up: 'pointerup' }[a.k];
        this.field.el.dispatchEvent(new PointerEvent(type, { pointerId: 77 + i, clientX: box.left + a.x, clientY: box.top + a.y, bubbles: true, cancelable: true, isPrimary: i === 0 }));
      }
    });
  }

  private follow(t: number) {
    const bar = t / this.spb / 4;
    const { sections } = this.file;
    let i = sections.findIndex((s) => bar >= s.bar && bar < s.bar + s.bars);
    if (i < 0) i = bar < 0 ? 0 : sections.length - 1;
    if (i !== this.section) {
      this.section = i;
      const s = sections[i];
      const p = this.song.palettes[s.palette];
      this.stage.setPalette(p, s.kind, s.energy);
      this.field.colors = [p.a, p.b];
    }
    if (this.song.tutorial) {
      const b = t / this.spb;
      const tip = (this.duo ? DUO_TIPS : TIPS).find(([a, z]) => b >= a - 3 && b < z);
      this.hud.caption(tip?.[2] ?? '', tip?.[3] ?? '');
    }
  }

  private finish() {
    this.state = 'ending';
    this.wait = 1.7;
    const { board } = this.logic;
    this.stage.setFever(false);
    this.field.fever = 0;
    this.brawl.over = true;
    this.stage.release();
    this.stage.dancer.goTo(0, 0);
    this.stage.dancer.faceTo(0);
    this.stage.dancer.trigger('victory', { t: this.time, spb: this.spb, tier: 1 });
    this.stage.confetti(130);
    this.stage.fireworks(1.6);
    this.field.celebrate();
    audio.sfx('cheer', { gain: 0.9 });
    if (!this.song.tutorial) this.hud.banner(board.fullCombo ? 'FULL COMBO!' : 'CLEAR!', board.fullCombo ? 'fever' : '');
  }
}
