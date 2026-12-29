// One blow or dodge of the boss battle, played by the real rules: for the dev pages that look at them in pairs.

import type { Chart, ChartNote } from '../charts/types.ts';
import { Duel } from '../fight/duel.ts';
import { DODGES, HERS, HIS } from '../fight/exchanges.ts';
import { makeLayout, toPx } from '../game/layout.ts';
import { GameLogic } from '../game/logic.ts';
import type { Spar } from '../stage/spar.ts';

const ways = Object.entries(DODGES).flatMap(([k, d]) => d.against.map((b) => `dodge.${k}.${b}`));
/** Every pair: `her.jab`, `his.jab`, and `dodge.down.highKick` for a way out and the blow it gets her away from. */
export const PAIRS = [...Object.keys(HERS).map((k) => `her.${k}`), ...Object.keys(HIS).map((k) => `his.${k}`), ...ways];

const layout = makeLayout(390, 844, false, 0, 1, 'boss');
const [nx, ny] = toPx(layout, 0.5, 0.5);

export class Pair {
  readonly duel: Duel;
  /** When the blow landed. */
  contact = Infinity;
  /** The note is due at 1, so there is time for both to take their places. */
  t = -0.5;
  /** Metres that the whole scene is moved by. */
  readonly centre = { x: 0, y: 0, z: 0 };
  private readonly logic: GameLogic;
  private readonly who: string;
  private pressed = false;
  private readonly spar: Spar;
  private readonly o: { early: number; miss: boolean; spb: number; tier: number };

  /** `early`: seconds from the tap to the beat. `miss`: no tap at all. */
  constructor(spar: Spar, key: string, o: { early: number; miss: boolean; spb: number; tier: number }) {
    const [who, name, against] = key.split('.'), bpm = 60 / o.spb;
    this.spar = spar;
    this.o = o;
    this.who = who;
    const note = { type: who === 'dodge' ? 'flick' : 'tap', t: 1, end: 1, x: 0.5, y: 0.5, dir: 0, num: 1, color: 0, move: '' } as ChartNote;
    const rest = { ...note, type: 'tap', t: 4, end: 4 } as ChartNote;
    this.logic = new GameLogic({ song: '', difficulty: 'normal', bpm, approach: 1, notes: [note, rest] } as Chart, layout, (e) => this.duel.on(e, { t: this.logic.time, spb: o.spb, tier: o.tier }));
    this.duel = new Duel(this.logic, bpm);
    Object.assign(this.duel.beats[0], { hers: who === 'her', blow: against ?? name, dodge: who === 'dodge' ? name : null, counter: null, before: 1, after: 0.9, push: who === 'her' ? HERS[name].lands.push : HIS[against ?? name].blocked.push });
    spar.start();
    spar.dancer.relax(-1);
  }

  step(dt: number) {
    const { logic, duel, o } = this;
    const t = (this.t += dt);
    if (!this.pressed && !o.miss && t >= 1 - o.early) {
      this.pressed = true;
      logic.down(1, t, nx, ny);
      if (this.who === 'dodge') logic.move(1, t, nx + 60, ny);
      logic.up(1, t);
    }
    logic.update(t);
    duel.update(t, dt);
    this.spar.draw(duel, this.centre, t / o.spb, dt, 0.3, (hit) => {
      this.contact = hit.t;
    });
  }
}
