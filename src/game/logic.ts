// Rules of play. Has no DOM or audio dependency: it takes touches with song times
// and reports what happened, so tests can play whole maps without a browser.

import type { Chart, ChartNote, Difficulty } from '../charts/types.ts';
import { coinsFor } from '../meta/progress.ts';
import { handAt, type Layout, toPx } from './layout.ts';
import { type Judge, judgeTiming, ScoreBoard, WINDOW } from './scoring.ts';

export interface LiveNote {
  n: ChartNote;
  index: number;
  state: 'idle' | 'active' | 'armed' | 'done';
  judge: Judge | null;
  /** Seconds of the slider that were followed. */
  followed: number;
  holding: boolean;
  touched: boolean;
  nextTick: number;
  /** Flick bookkeeping. */
  downX: number;
  downY: number;
  downT: number;
  pointer: number;
  /** Song time the note finished, for exit animations. */
  doneAt: number;
  /** Song time of the last too-early tap, for the shake animation. */
  earlyAt: number;
  /** The same thumb's previous note, and the other half of a pair. */
  prev: LiveNote | null;
  twin: LiveNote | null;
  /** Colour in a boss battle, where it says who attacks: 0 = she does, 1 = the boss. */
  hue?: 0 | 1;
}

interface Pointer {
  x: number;
  y: number;
  /** Two hands: the half it touched down in. It counts there and nowhere else. */
  hand?: 0 | 1;
  /** Strayed over the middle line. */
  over: boolean;
}

export type GameEvent =
  | { k: 'hit'; note: LiveNote; part: 'tap' | 'head' | 'tail' | 'flick'; judge: Judge; x: number; y: number; t: number; wrongWay?: boolean; coins: number }
  | { k: 'tick'; note: LiveNote; x: number; y: number; ok: boolean }
  | { k: 'arm'; note: LiveNote; x: number; y: number }
  | { k: 'stray'; x: number; y: number }
  | { k: 'cross' }
  | { k: 'fever'; on: boolean }
  | { k: 'failed' };

const FLICK_TIME = 0.3;
const FLICK_ANGLE = (55 * Math.PI) / 180;
const TAIL_SLACK = 0.09;
/** How far a thumb may lean over the middle line, in pixels. */
const LEAN = 12;

const cache = new WeakMap<ChartNote, number[]>();

/** Ball position along a slider at progress 0 to 1, at constant speed. */
export function pathAt(n: ChartNote, u: number): [number, number] {
  const p = n.path;
  if (!p) return [n.x, n.y];
  let cum = cache.get(n);
  if (!cum) {
    cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    cache.set(n, cum);
  }
  const target = Math.max(0, Math.min(1, u)) * cum[cum.length - 1];
  let i = 1;
  while (i < cum.length - 1 && cum[i] < target) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const f = (target - cum[i - 1]) / seg;
  return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f];
}

export class GameLogic {
  readonly notes: LiveNote[];
  readonly board: ScoreBoard;
  layout: Layout;
  failed = false;
  time = -Infinity;
  private readonly emit: (e: GameEvent) => void;
  private readonly noFail: boolean;
  private readonly tickLen: number;
  private readonly duo: boolean;
  private pointers = new Map<number, Pointer>();
  private first = 0;
  private assistUntil = -Infinity;
  private skipped = 0;

  constructor(chart: Chart, layout: Layout, emit: (e: GameEvent) => void, o: { noFail?: boolean; difficulty?: Difficulty; fight?: boolean } = {}) {
    this.layout = layout;
    this.emit = emit;
    this.noFail = !!o.noFail || chart.difficulty === 'easy';
    this.board = new ScoreBoard(chart.difficulty, o.fight);
    this.tickLen = 30 / chart.bpm;
    this.duo = chart.hands === 2;
    this.notes = chart.notes.map((n, index) => ({
      n, index, state: 'idle', judge: null, followed: 0, holding: false, touched: false, nextTick: n.t + this.tickLen,
      downX: 0, downY: 0, downT: 0, pointer: -1, doneAt: 0, earlyAt: -9, prev: null, twin: null,
    }));
    this.notes.forEach((l, i) => {
      l.prev = this.notes.slice(0, i).findLast((o) => o.n.hand === l.n.hand) ?? null;
      const next = this.notes[i + 1];
      if (this.duo && next?.n.t === l.n.t) {
        l.twin = next;
        next.twin = l;
      }
    });
  }

  /** Starts partway through: earlier notes are dropped without being judged. */
  skipTo(t: number) {
    for (const l of this.notes) if (l.n.t < t) Object.assign(l, { state: 'done', doneAt: -99 });
    this.skipped = this.notes.reduce((s, l) => s + (l.state === 'done' ? (l.n.type === 'slider' ? 2 : 1) : 0), 0);
    while (this.first < this.notes.length && this.notes[this.first].state === 'done') this.first++;
  }

  /** Total judgements in the map; equals the best possible combo. */
  get totalJudgements() {
    return this.notes.reduce((s, l) => s + (l.n.type === 'slider' ? 2 : 1), 0);
  }

  /** Judgements still possible after `skipTo`. */
  get judgements() {
    return this.totalJudgements - this.skipped;
  }

  get finished() {
    return this.first >= this.notes.length;
  }

  get pointerPositions() {
    return this.pointers;
  }

  ball(l: LiveNote, t: number) {
    const [x, y] = pathAt(l.n, (t - l.n.t) / (l.n.end - l.n.t));
    return toPx(this.layout, x, y);
  }

  private near(l: LiveNote, x: number, y: number) {
    const [nx, ny] = toPx(this.layout, l.n.x, l.n.y);
    return Math.hypot(nx - x, ny - y) <= this.layout.hitR;
  }

  private finish(l: LiveNote, judge: Judge, t: number) {
    l.state = 'done';
    l.judge ??= judge;
    l.doneAt = t;
    while (this.first < this.notes.length && this.notes[this.first].state === 'done') this.first++;
  }

  private score(l: LiveNote, part: 'tap' | 'head' | 'tail' | 'flick', judge: Judge, x: number, y: number, t: number, o: { quiet?: boolean; wrongWay?: boolean } = {}) {
    this.board.add(judge, t, o.quiet);
    const beaten = part !== 'head' && judge !== 'miss';
    const coins = beaten ? coinsFor(part === 'flick' && !o.wrongWay) : 0;
    if (beaten) this.board.kos++;
    this.board.coins += coins;
    if (!o.quiet) this.emit({ k: 'hit', note: l, part, judge, x, y, t, wrongWay: o.wrongWay, coins });
    if (this.board.hp <= 0 && !this.noFail && !this.failed) {
      this.failed = true;
      this.emit({ k: 'failed' });
    }
  }

  private missHead(l: LiveNote, t: number) {
    const [x, y] = toPx(this.layout, l.n.x, l.n.y);
    if (l.n.type === 'slider') {
      l.judge = 'miss';
      l.state = 'active';
      this.score(l, 'head', 'miss', x, y, t);
    } else {
      this.finish(l, 'miss', t);
      this.score(l, l.n.type, 'miss', x, y, t);
    }
  }

  down(id: number, t: number, x: number, y: number) {
    if (this.failed) return;
    this.update(t);
    const hand = this.duo ? handAt(this.layout, x) : undefined;
    this.pointers.set(id, { x, y, hand, over: false });
    let blocked: LiveNote | null = null;
    for (let i = this.first; i < this.notes.length; i++) {
      const l = this.notes[i];
      if (l.n.t - t > 0.6) break;
      if (l.state !== 'idle' || l.n.hand !== hand) continue;
      const err = t - l.n.t;
      if (err < -WINDOW.good) {
        // Too early: shake the note instead of punishing the tap.
        if (!blocked && this.near(l, x, y)) {
          l.earlyAt = t;
          return;
        }
        break;
      }
      if (this.near(l, x, y)) {
        // Hitting a later note is allowed only when the earlier one is clearly gone.
        if (blocked && Math.abs(err) >= Math.abs(t - blocked.n.t)) continue;
        if (blocked) this.missHead(blocked, t);
        this.press(l, id, t, x, y, judgeTiming(err));
        return;
      }
      blocked ??= l;
    }
    const slider = this.notes.find((l) => l.state === 'active' && l.n.hand === hand);
    if (!slider) this.emit({ k: 'stray', x, y });
  }

  private press(l: LiveNote, id: number, t: number, x: number, y: number, judge: Judge) {
    const [nx, ny] = toPx(this.layout, l.n.x, l.n.y);
    l.judge = judge;
    l.touched = true;
    if (l.n.type === 'tap') {
      this.finish(l, judge, t);
      this.score(l, 'tap', judge, nx, ny, t);
    } else if (l.n.type === 'slider') {
      l.state = 'active';
      l.holding = true;
      // Time before or after the exact start is not held against the player.
      l.followed = Math.max(0, t - l.n.t);
      this.score(l, 'head', judge, nx, ny, t);
    } else {
      l.state = 'armed';
      l.pointer = id;
      l.downX = x;
      l.downY = y;
      l.downT = t;
      this.emit({ k: 'arm', note: l, x: nx, y: ny });
    }
  }

  move(id: number, t: number, x: number, y: number) {
    const p = this.pointers.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    if (this.duo) {
      const mid = this.layout.width / 2;
      const over = handAt(this.layout, x) !== p.hand && Math.abs(x - mid) > LEAN;
      // Only worth a warning when it costs something: swipes often end over the line.
      if (over && !p.over && this.notes.some((q) => q.state === 'active' && q.n.hand === p.hand)) this.emit({ k: 'cross' });
      p.over = over;
    }
    const l = this.notes.find((q) => q.state === 'armed' && q.pointer === id);
    if (l) this.checkFlick(l, t, x, y);
  }

  private checkFlick(l: LiveNote, t: number, x: number, y: number) {
    const dx = x - l.downX;
    const dy = y - l.downY;
    if (Math.hypot(dx, dy) < Math.max(20, this.layout.noteR * 0.7)) return;
    const dir = this.layout.mirror ? Math.PI - l.n.dir! : l.n.dir!;
    const off = Math.atan2(dy, dx) - dir;
    this.resolveFlick(l, t, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= FLICK_ANGLE);
  }

  private resolveFlick(l: LiveNote, t: number, ok: boolean) {
    const [nx, ny] = toPx(this.layout, l.n.x, l.n.y);
    // No swipe, or the wrong way: keeps the combo but caps the judgement.
    const judge: Judge = ok ? l.judge! : 'good';
    l.judge = judge;
    this.finish(l, judge, t);
    this.score(l, 'flick', judge, nx, ny, t, { wrongWay: !ok });
  }

  up(id: number, t: number) {
    if (!this.pointers.has(id)) return;
    this.update(t);
    const l = this.notes.find((q) => q.state === 'armed' && q.pointer === id);
    if (l) this.resolveFlick(l, t, false);
    this.pointers.delete(id);
  }

  /** Lets go of everything, for example when the game is paused. */
  releaseAll(assistUntil = -Infinity) {
    this.pointers.clear();
    this.assistUntil = assistUntil;
  }

  update(t: number) {
    if (this.failed) return;
    const prev = this.time;
    if (t <= prev) return;
    this.time = t;
    for (let i = this.first; i < this.notes.length; i++) {
      const l = this.notes[i];
      if (l.n.t > t) break;
      if (l.state === 'idle' && t - l.n.t > WINDOW.good) this.missHead(l, t);
      else if (l.state === 'armed' && t - l.downT > FLICK_TIME) this.resolveFlick(l, t, false);
      if (l.state === 'active') this.follow(l, prev, t);
      if (this.failed) return;
    }
    const f = this.board.tickFever(t);
    if (f) this.emit({ k: 'fever', on: f === 'start' });
  }

  private follow(l: LiveNote, prev: number, t: number) {
    const { n } = l;
    const [bx, by] = this.ball(l, t);
    const reach = this.layout.hitR * 1.65;
    l.holding = t < this.assistUntil && l.touched;
    for (const { x, y, hand, over } of this.pointers.values()) {
      if (hand === n.hand && !over && Math.hypot(x - bx, y - by) <= reach) {
        l.holding = true;
        l.touched = true;
      }
    }
    if (l.holding) l.followed += Math.max(0, Math.min(t, n.end) - Math.max(prev, n.t));
    while (l.nextTick <= t && l.nextTick < n.end - 0.05) {
      this.emit({ k: 'tick', note: l, x: bx, y: by, ok: l.holding });
      if (l.holding) this.board.bonus(20, t);
      l.nextTick += this.tickLen;
    }
    if (t < n.end) return;
    const ratio = l.followed / Math.max(0.05, n.end - n.t - TAIL_SLACK);
    const judge: Judge = ratio >= 0.9 ? 'perfect' : ratio >= 0.68 ? 'great' : ratio >= 0.35 ? 'good' : 'miss';
    const [ex, ey] = this.ball(l, n.end);
    this.finish(l, judge, t);
    this.score(l, 'tail', judge, ex, ey, t, { quiet: judge === 'miss' && !l.touched });
  }
}
