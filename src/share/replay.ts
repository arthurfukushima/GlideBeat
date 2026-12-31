// Keeps what the rules of a run were told, and tells it to another copy of them later. The rules have no clock and no
// chance in them, so the second run is the first one again, whatever frames it is drawn with.

import type { Layout } from '../game/layout.ts';
import { GameLogic } from '../game/logic.ts';

export type Call =
  | { k: 'down' | 'move'; t: number; id: number; x: number; y: number }
  | { k: 'up'; t: number; id: number }
  | { k: 'update'; t: number }
  | { k: 'release'; until?: number }
  | { k: 'skip'; to: number }
  | { k: 'layout'; layout: Layout };

/** The rules of a run that is played, with a log of every call that did something. */
export class LoggedLogic extends GameLogic {
  readonly log: Call[] = [];
  private known: Layout | null = null;

  private note(c: Call) {
    // The window may change its size at any time, which matters from the next call on.
    if (this.layout !== this.known) this.log.push({ k: 'layout', layout: this.known = this.layout });
    this.log.push(c);
  }

  override down(id: number, t: number, x: number, y: number) {
    this.note({ k: 'down', t, id, x, y });
    super.down(id, t, x, y);
  }

  override move(id: number, t: number, x: number, y: number) {
    this.note({ k: 'move', t, id, x, y });
    super.move(id, t, x, y);
  }

  override up(id: number, t: number) {
    this.note({ k: 'up', t, id });
    super.up(id, t);
  }

  /** Touches update the time as well. That ends up in the log behind them, where it does no harm. */
  override update(t: number) {
    if (t > this.time) this.note({ k: 'update', t });
    super.update(t);
  }

  override releaseAll(until?: number) {
    this.note({ k: 'release', until });
    super.releaseAll(until);
  }

  override skipTo(to: number) {
    this.note({ k: 'skip', to });
    super.skipTo(to);
  }
}

export class Replay {
  private readonly log: readonly Call[];
  private next = 0;
  /**
   * The latest time so far. After a pause the song went back a little, and the calls with it. Here it plays straight
   * through, so those come as soon as the one before them is due.
   */
  private reached = -Infinity;
  /** The window as it was. Every place in the log is in its pixels. */
  layout: Layout;

  constructor(log: readonly Call[], layout: Layout) {
    this.log = log;
    this.layout = layout;
  }

  get over() {
    return this.next >= this.log.length;
  }

  /** Passes on every call up to a time. In between the rules have the window of today, by which they are drawn. */
  feed(logic: GameLogic, t: number, touched: (id: number, x: number, y: number, down: boolean) => void = () => {}) {
    const { layout } = logic;
    for (; !this.over; this.next++) {
      const c = this.log[this.next];
      if ('t' in c) this.reached = Math.max(this.reached, c.t);
      if (this.reached > t) break;
      logic.layout = this.layout;
      if (c.k === 'layout') this.layout = c.layout;
      else if (c.k === 'update') logic.update(c.t);
      else if (c.k === 'release') logic.releaseAll(c.until);
      else if (c.k === 'skip') logic.skipTo(c.to);
      else if (c.k === 'up') logic.up(c.id, c.t);
      else {
        logic[c.k](c.id, c.t, c.x, c.y);
        touched(c.id, c.x, c.y, c.k === 'down');
      }
    }
    logic.layout = layout;
  }
}
