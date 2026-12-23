// Scripted player used by the automated tests and by ?auto= in the browser.

import type { GameLogic, LiveNote } from './logic.ts';
import { pathAt } from './logic.ts';
import { toPx } from './layout.ts';

export type BotMode = 'perfect' | 'sloppy' | 'none';
export interface BotAction {
  k: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

/** One thumb, or with `hand` one of two: returns the pointer actions needed at song time `t`. */
export class Bot {
  private i = 0;
  private isDown = false;
  private pressedAt = 0;
  private jitter = 0;
  private readonly mode: BotMode;
  private readonly game: GameLogic;
  private readonly notes: LiveNote[];

  constructor(game: GameLogic, mode: BotMode, hand?: 0 | 1) {
    this.game = game;
    this.mode = mode;
    this.notes = game.notes.filter((l) => l.n.hand === hand);
    while (this.notes[this.i]?.state === 'done') this.i++;
  }

  step(t: number): BotAction[] {
    if (this.mode === 'none') return [];
    const out: BotAction[] = [];
    const l = this.notes[this.i];
    if (!l) return out;
    const { n } = l;
    const [x, y] = toPx(this.game.layout, n.x, n.y);
    if (!this.isDown) {
      if (t < n.t + this.jitter) return out;
      out.push({ k: 'down', x, y });
      this.isDown = true;
      this.pressedAt = t;
      return out;
    }
    let done = false;
    if (n.type === 'slider') {
      const [px, py] = pathAt(n, (t - n.t) / (n.end - n.t));
      const [bx, by] = toPx(this.game.layout, px, py);
      out.push({ k: 'move', x: bx, y: by });
      done = t >= n.end;
    } else if (n.type === 'flick') {
      const u = Math.min(1, (t - this.pressedAt) / 0.06);
      const dir = this.game.layout.mirror ? Math.PI - n.dir! : n.dir!;
      out.push({ k: 'move', x: x + Math.cos(dir) * 60 * u, y: y + Math.sin(dir) * 60 * u });
      done = u >= 1;
    } else done = t - this.pressedAt >= 0.03;
    if (done) {
      out.push({ k: 'up', x, y });
      this.isDown = false;
      this.i++;
      this.jitter = this.mode === 'sloppy' ? Math.sin(this.i * 12.9898) * 0.13 : 0;
    }
    return out;
  }
}
