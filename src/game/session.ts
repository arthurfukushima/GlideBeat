// One play-through of a song: connects the rules to sound, stage, effects and overlay.

import type { Chart, SongFile } from '../charts/types.ts';
import { audio } from '../core/audio.ts';
import { buzz, feelOf, stopBuzz } from '../core/haptics.ts';
import { type Mode, persist, save } from '../core/store.ts';
import { type BlowContext, Brawl } from '../fight/brawl.ts';
import { Duel } from '../fight/duel.ts';
import { Floor } from '../fight/floor.ts';
import { PACE, Road } from '../fight/road.ts';
import { type Call, LoggedLogic, Replay } from '../share/replay.ts';
import type { SongDef } from '../songs/index.ts';
import type { Stage } from '../stage/stage.ts';
import type { Hud } from '../ui/hud.ts';
import { Bot, type BotMode } from './bot.ts';
import { handAt, toPx } from './layout.ts';
import { type GameEvent, GameLogic, type LiveNote } from './logic.ts';
import type { Playfield } from './playfield.ts';
import { milestone } from './scoring.ts';

const LEAD_IN = 2.4;
/** Seconds between the end of the last note and that of the song. */
const LAST = 0.45;
const TIPS: [number, number, string, string][] = [
  [0, 16, 'Tap on the beat', 'Touch each circle as its ring closes in.'],
  [17, 28, 'Drag along the track', 'Press the white knob, then follow the arrows to the end.'],
  [29, 40, 'Flick the gold ones', 'Press, then swipe the way the arrow points.'],
  [41, 64, 'Put it together', 'Every hit is a dance move. Keep the combo going!'],
];
const DUO_TIPS: typeof TIPS = [
  [0, 15, 'A thumb for each side', 'Left thumb plays the left half, right thumb the right half.'],
  [16, 21, 'Both at once', 'Tap linked circles together.'],
  [22, 32, 'Drag along the track', 'Keep your thumb on the white knob, on its own side of the line.'],
  [33, 41, 'Flick the gold ones', 'Press, then swipe the way the arrow points.'],
  [42, 53, 'One holds, one taps', 'Keep dragging while the other thumb taps.'],
  [54, 64, 'Put it together', 'Every hit is a dance move. Keep the combo going!'],
];
/** The same warm-up as a street fight. */
const FIGHT_TIPS: typeof TIPS = [
  [0, 16, 'Tap on the beat', 'Touch each enemy as its ring closes to knock it out.'],
  [17, 28, 'Drag them along', 'Press the white knob, then follow the arrows to the end.'],
  [29, 40, 'Throw the gold ones', 'Press, then swipe the way the arrow points.'],
  [41, 64, 'Put it together', 'Every note you miss is a hit you take.'],
];
const DUO_FIGHT_TIPS: typeof TIPS = [
  [0, 15, 'A thumb for each side', 'Left thumb fights the left half, right thumb the right half.'],
  [16, 21, 'Both at once', 'Tap linked enemies together.'],
  [22, 32, 'Drag them along', 'Keep your thumb on the white knob, on its own side of the line.'],
  [33, 41, 'Throw the gold ones', 'Press, then swipe the way the arrow points.'],
  [42, 53, 'One holds, one taps', 'Keep hold of one enemy while the other thumb taps.'],
  [54, 64, 'Put it together', 'Every note you miss is a hit you take.'],
];

/** In the first boss battle, each kind of target is explained when it first shows up. */
const BOSS_TIPS = {
  blue: ['Blue: hit', 'Your blows. Tap on the beat.'],
  pink: ['Pink: block', 'His blows. Tap to stop them.'],
  gold: ['Gold: dodge', 'Swipe the way the arrow points.'],
} as const;
/** Seconds a tip is up before its target is due, and after. */
const TIP = [2.2, 1.4] as const;

/** What a street fight and a boss battle have in common. */
interface Fight {
  over: boolean;
  on(e: GameEvent, c: BlowContext): void;
  update(t: number, dt: number): void;
}

export interface SessionHooks {
  onEnd(s: Session): void;
  onFail(s: Session): void;
}

export interface Setup {
  song: SongDef;
  file: SongFile;
  chart: Chart;
  buffer: AudioBuffer;
  stage: Stage;
  field: Playfield;
  hud: Hud;
  mode: Mode;
  bot?: BotMode | null;
  from?: number;
  /** The log of a run to play again, instead of touches. */
  replay?: readonly Call[];
  hooks: SessionHooks;
}

export class Session {
  readonly setup: Setup;
  readonly song: SongDef;
  readonly chart: Chart;
  readonly logic: GameLogic;
  /** Everything the rules were told, for a replay. Empty in a replay. */
  readonly log: readonly Call[];
  private readonly replay: Replay | null;
  readonly bots: Bot[];
  readonly mode: Mode;
  /** One of these in a fight, depending on the mode. */
  readonly brawl: Brawl | null = null;
  readonly duel: Duel | null = null;
  private readonly fight: Fight | null = null;
  private readonly road: Road | null = null;
  state: 'play' | 'paused' | 'resuming' | 'failing' | 'ending' | 'over' = 'play';
  private readonly file: SongFile;
  private readonly buffer: AudioBuffer;
  private readonly stage: Stage;
  private readonly field: Playfield;
  private readonly hud: Hud;
  private readonly hooks: SessionHooks;
  private readonly spb: number;
  /** Whether the phone vibrates: only for somebody who is really playing. */
  private readonly felt: boolean;
  private readonly lastEnd: number;
  private readonly from: number;
  private section = -1;
  private botTimer = 0;
  private wait = 0;
  private counted = 0;
  private lastMilestone = 0;
  private lastT = -LEAD_IN;
  /** Beat time of the last dance move: the second tap of a pair must not start it again. */
  private danced = -1;
  /** When the first target of each kind is due. */
  private readonly tips: { t: number; kind: keyof typeof BOSS_TIPS }[] = [];
  private knocked = false;
  /** Hands whose key is held down, in two-handed play. */
  private readonly keys = new Set<0 | 1>();
  /** Difference in ms between each hit and the beat, for tests and tuning. */
  readonly errors: number[] = [];
  /** Longest frame during play in ms, for tests and tuning. */
  worstFrame = 0;

  constructor(o: Setup) {
    this.setup = o;
    this.song = o.song;
    this.file = o.file;
    this.chart = o.chart;
    this.buffer = o.buffer;
    this.stage = o.stage;
    this.field = o.field;
    this.hud = o.hud;
    this.hooks = o.hooks;
    this.mode = o.mode;
    this.spb = 60 / o.song.bpm;
    const rules = [o.chart, o.field.layout, (e: GameEvent) => this.on(e), { noFail: save.settings.noFail || o.song.tutorial, fight: o.mode !== 'dance' }] as const;
    this.replay = o.replay ? new Replay(o.replay, o.field.layout) : null;
    const logged = this.replay ? null : new LoggedLogic(...rules);
    this.logic = logged ?? new GameLogic(...rules);
    this.log = logged?.log ?? [];
    const { sections } = o.file;
    const end = o.chart.notes[o.chart.notes.length - 1].end;
    if (o.mode === 'boss') {
      this.fight = this.duel = new Duel(this.logic, o.song.bpm, o.field.layout.mirror, sections);
      if (!save.bossMet && !this.replay) this.planTips();
    } else if (o.mode === 'street') {
      // Less movement for players who asked for less flashing.
      this.road = new Road(sections, this.spb, end, PACE * (save.settings.reducedFlash ? 0.5 : 1));
      this.fight = this.brawl = new Brawl(this.logic, o.stage.dancer, o.stage, new Floor(this.logic, this.road, save.settings.reducedFlash));
    }
    this.from = o.from ?? 0;
    if (this.from) {
      this.logic.skipTo(this.from + 0.5);
      this.duel?.skipTo(this.from);
    }
    const { bot } = o;
    this.bots = !bot ? [] : this.duo ? [new Bot(this.logic, bot, 0), new Bot(this.logic, bot, 1)] : [new Bot(this.logic, bot)];
    this.felt = !this.bots.length && !this.replay;
    this.lastEnd = end;
  }

  get duo() {
    return this.chart.hands === 2;
  }

  /** A boss has to be beaten; a dance or a street fight only has to be survived. */
  get won() {
    return !this.duel || this.duel.hp <= 0;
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

  /** Seconds from `start` to `onEnd`, without pauses. */
  get length() {
    return LEAD_IN + this.lastEnd - this.from + LAST + this.ending;
  }

  /** Seconds to celebrate. Her last beam takes its time. */
  private get ending() {
    return !this.duel ? 1.7 : this.won ? 4.1 : 2.7;
  }

  get feverOn() {
    return this.logic.board.feverUntil > 0;
  }

  start() {
    this.field.reset();
    this.stage.setFever(false);
    this.stage.dancer.baseMood = this.fight ? 'cool' : 'smile';
    this.stage.dancer.relax(this.from - LEAD_IN);
    if (this.brawl) {
      this.stage.foes = this.brawl.foes;
      this.stage.drive(this.road, this.brawl);
    }
    this.stage.face(this.duel);
    this.hud.show(true, this.song.tutorial, this.mode);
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
    if (this.felt) stopBuzz();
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
    if (this.felt) stopBuzz();
    this.hud.show(false);
    this.stage.setFever(false);
    this.stage.foes = [];
    this.stage.drive(null);
    this.stage.face(null);
    this.stage.dancer.baseMood = 'smile';
    this.stage.dancer.goTo(0, 0);
    this.field.fever = 0;
  }

  // ---------------------------------------------------------------- events

  private tier() {
    const c = this.logic.board.combo;
    return this.feverOn ? 3 : c >= 30 ? 2 : c >= 10 ? 1 : 0;
  }

  /** Where a place in the window of a replayed run is in this one, which may have another size. */
  private placed(x: number, y: number): [number, number] {
    if (!this.replay) return [x, y];
    const { layout: from } = this.replay, to = this.field.layout;
    return [to.ox + ((x - from.ox) / from.w) * to.w, to.oy + ((y - from.oy) / from.h) * to.h];
  }

  private on(e: GameEvent) {
    const { stage, field } = this;
    const t = this.logic.time;
    const [x, y] = 'x' in e ? this.placed(e.x, e.y) : [0, 0];
    const pan = 'x' in e ? (x / field.layout.width - 0.5) * 0.7 : 0;
    stage.tier = this.tier();
    this.fight?.on(e, { t, spb: this.spb, tier: stage.tier });
    switch (e.k) {
      case 'arm':
        audio.sfx('tap', { gain: 0.6, pan });
        break;
      case 'stray':
        field.stray(x, y);
        break;
      case 'cross':
        field.cross();
        break;
      case 'tick':
        field.tick(x, y, e.ok, e.note);
        if (e.ok) {
          audio.sfx(!this.fight ? 'slide' : e.note.hue === 1 ? 'block' : 'light', { gain: e.note.hue === 1 ? 0.45 : 0.7, pan });
          if (!this.duel) stage.dancer.pulse(0.3);
        }
        break;
      case 'hit': {
        // In a boss battle, energy flies to whoever feels this one.
        const target = stage.heartOnScreen(e.note.hue === 0);
        field.hit(e.note, e.judge, x, y, { target, part: e.part });
        // The coins of a boss battle come out of the boss.
        if (e.coins && !this.song.tutorial) field.coins(...(this.duel ? stage.heartOnScreen(true) : [x, y] as const), e.coins, this.hud.purse);
        const { n } = e.note;
        if (this.felt) buzz(feelOf(e.part, e.judge));
        if (e.judge === 'miss') {
          if (this.fight) {
            audio.sfx('hurt');
            this.hud.hurt(field.calm);
          } else {
            audio.sfx('miss', { gain: 0.6 });
            stage.dancer.stumble(t, this.spb);
          }
          this.lastMilestone = 0;
          break;
        }
        if (e.part !== 'tail') this.errors.push((t - n.t) * 1000);
        const gain = e.judge === 'perfect' ? 1 : e.judge === 'great' ? 0.85 : 0.6;
        const heavy = e.part === 'flick' || (!!this.fight && e.part === 'tail');
        if (!this.fight) {
          audio.sfx(e.part === 'flick' ? 'flick' : e.part === 'tail' ? 'end' : 'tap', { gain, pan });
          if (e.part === 'tail' || (this.duo && n.t === this.danced)) stage.dancer.pulse(0.5);
          else stage.dancer.trigger(n.move, { judge: e.judge, t, spb: this.spb, hold: n.end - t, tier: this.tier(), accent: n.accent });
          if (e.part !== 'tail') this.danced = n.t;
        } else audio.sfx(this.duel ? this.soundOf(this.duel, e.note, e.judge === 'good', e.part) : heavy ? 'heavy' : 'punch', { gain, pan });
        stage.hit(heavy ? 0.9 : n.accent ? 0.6 : 0.28);
        const c = this.logic.board.combo;
        if (milestone(c) && c !== this.lastMilestone && !this.song.tutorial) {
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
        if (this.fight) {
          this.fight.over = true;
          this.hud.close();
          // The camera steps back, so the targets left no longer cover their enemies.
          field.el.classList.add('gone');
          stage.release();
        }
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
      if (this.replay) this.replay.feed(logic, t, (id, x, y, down) => field.pointer(...this.placed(x, y), down, id));
      else logic.update(t);
      this.follow(t);
      this.fight?.update(t, dt);
      if (this.duel) this.hear(this.duel);
      if (this.duel?.beaten && !this.knocked) this.knockOut();
      if (this.state === 'play' && logic.finished && t > this.lastEnd + LAST && (!this.replay || this.replay.over)) this.finish();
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
      this.fight?.update(this.lastT, dt);
      if (!this.fight && this.state === 'failing' && this.wait < 1.25) stage.dancer.stumble(this.lastT + (1.5 - this.wait), this.spb);
      if (this.duel) this.hear(this.duel);
      if (this.duel?.beaten && !this.knocked) this.knockOut();
      if (this.brawl && this.state === 'failing' && before >= 1.2 && this.wait < 1.2) stage.dancer.freeze('down', this.lastT + 0.3, 0.4);
      if (this.wait <= 0) {
        const failed = this.state === 'failing';
        this.state = 'over';
        clearInterval(this.botTimer);
        if (failed) this.hooks.onFail(this);
        else this.hooks.onEnd(this);
      }
    }
    hud.update(logic.board, this.progress, this.feverOn, this.duel?.hp, field.flying);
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
      const tip = (this.fight ? (this.duo ? DUO_FIGHT_TIPS : FIGHT_TIPS) : this.duo ? DUO_TIPS : TIPS).find(([a, z]) => b >= a - 3 && b < z);
      this.hud.caption(tip?.[2] ?? '', tip?.[3] ?? '');
    } else if (this.tips.length) this.showTip(t);
  }

  // ---------------------------------------------------------------- boss battle

  private soundOf(duel: Duel, l: LiveNote, good: boolean, part: 'tap' | 'head' | 'tail' | 'flick') {
    if (part === 'flick' && !good) return 'dodge';
    const spell = duel.spellOf(l.index);
    // A sloppy blow is one he stops.
    if (l.hue === 1 || part === 'flick' || good) return spell ? 'shield' : 'block';
    if (spell && part !== 'tail') return spell === 'bolt' ? 'zap' : spell === 'beam' ? 'beam' : 'burst';
    return part === 'tail' ? 'heavy' : 'punch';
  }

  private planTips() {
    const first = { blue: this.logic.notes.find((l) => l.hue === 0 && l.n.type !== 'flick'), pink: this.logic.notes.find((l) => l.hue === 1 && l.n.type !== 'flick'), gold: this.logic.notes.find((l) => l.n.type === 'flick') };
    for (const kind of ['blue', 'pink', 'gold'] as const) {
      const t = first[kind]?.n.t;
      if (t !== undefined) this.tips.push({ t, kind });
    }
    this.tips.sort((a, b) => a.t - b.t);
  }

  private showTip(t: number) {
    // One at a time: the next target to come, or else the last one that did.
    const { tips } = this;
    const tip = tips.find((x) => t > x.t - TIP[0] && t < x.t + 0.3) ?? tips.findLast((x) => t >= x.t && t < x.t + TIP[1]);
    this.hud.caption(tip ? BOSS_TIPS[tip.kind][0] : '', tip ? BOSS_TIPS[tip.kind][1] : '', tip?.kind);
    if (tip || t < tips[tips.length - 1].t) return;
    tips.length = 0;
    save.bossMet = true;
    persist();
  }

  /** What the powers of the two do besides the blows themselves. */
  private hear(duel: Duel) {
    for (const n of duel.news) {
      if (n.k === 'leg') audio.sfx(n.to === 'sky' ? 'launch' : n.to === 'street' ? 'dive' : 'shatter', { gain: 0.7 });
      else if (n.k === 'arrive' && n.to === 'street') audio.sfx('crash', { gain: 0.9 });
      else if (n.k === 'rise') audio.sfx('rise', { gain: 0.8 });
      else if (n.k === 'blast') {
        audio.sfx('beam', { gain: 1.1, rate: 0.7 });
        audio.sfx('crash', { gain: 0.7 });
      } else if (n.k === 'gone') audio.sfx('gone', { gain: 0.9 });
    }
  }

  private knockOut() {
    this.knocked = true;
    this.hud.close();
    this.hud.banner('K.O.!', 'fever ko');
    audio.sfx('crash', { gain: 0.9 });
    audio.sfx('cheer', { gain: 0.9 });
    this.field.celebrate();
  }

  private finish() {
    this.state = 'ending';
    this.wait = this.ending;
    const { board } = this.logic;
    this.stage.setFever(false);
    this.field.fever = 0;
    if (this.fight) {
      this.fight.over = true;
      this.stage.release();
    }
    if (this.duel) {
      this.hud.close();
      this.duel.finish(this.won);
      if (!this.won) this.hud.banner('BOSS WINS');
      return;
    }
    if (this.brawl) {
      this.stage.dancer.goTo(0, 0);
      this.stage.dancer.faceTo(0);
    }
    this.stage.dancer.trigger('victory', { t: this.time, spb: this.spb, tier: 1 });
    this.stage.confetti(130);
    this.stage.fireworks(1.6);
    this.field.celebrate();
    audio.sfx('cheer', { gain: 0.9 });
    if (!this.song.tutorial) this.hud.banner(board.fullCombo ? 'FULL COMBO!' : 'CLEAR!', board.fullCombo ? 'fever' : '');
  }
}
