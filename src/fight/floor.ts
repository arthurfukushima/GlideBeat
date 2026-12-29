// Where the fight takes place when the enemies themselves are the targets: each one stands exactly
// behind its note, and the hero leaps from the camera's side to one after the other.

import { toPx } from '../game/layout.ts';
import type { GameLogic, LiveNote } from '../game/logic.ts';
import type { Ground, Spot } from './brawl.ts';
import type { Road } from './road.ts';
import { BACK, ROOMY, shoulder, type View } from './shoulder.ts';
import { chance } from './strikes.ts';

/** Metres from the middle of the street to where the shops leave no more room. */
export const WALL = 1.85 * ROOMY;
/** Places where she can wait, in halves of the screen from its middle, and what each one costs. */
const PLACES = [[-0.5, 0], [0.5, 0], [-0.62, 0.08], [0.62, 0.08], [0, 0.12]] as const;
/** Half her width while she waits, in metres. */
const BODY = 0.25;
/** Seconds before its beat that a target shows, and what is left of an effect right next to one. */
const SEEN = 1;
const TIGHT = 0.35;

export class Floor implements Ground {

  // Enemies are in place early, so there is time to aim at them.
  readonly ready = 0.5;
  readonly short = 0.12;
  // Seen from behind her, an enemy that faces her faces the camera too.
  readonly maxTurn = 0.9;
  // She faces the way the fight is going.
  readonly rest = Math.PI;
  readonly follow: number;
  private readonly logic: GameLogic;
  private readonly road: Road | null;
  private view!: View;
  private key = '';

  /** `calm` keeps the camera in the middle of the street, for players who want less movement. */
  constructor(logic: GameLogic, road: Road | null = null, calm = false) {
    this.logic = logic;
    this.road = road;
    this.follow = calm ? 0 : 0.6;
  }

  speed(t: number) {
    return this.road?.speed(t) ?? 0;
  }

  /** The camera for the current layout, which changes when the window does. */
  private get camera() {
    const { width, top, height } = this.logic.layout;
    const key = `${width}:${top + height}`;
    if (key !== this.key) {
      this.key = key;
      this.view = shoulder(width, top + height);
    }
    return this.view;
  }

  /** The pixel where a note is, or the ball that travels along a ribbon. */
  private at(l: LiveNote, t: number) {
    return l.n.type === 'slider' ? this.logic.ball(l, t) : toPx(this.logic.layout, l.n.x, l.n.y);
  }

  spot(l: LiveNote, t: number): Spot {
    const { x, z } = this.camera.spot(...this.at(l, t));
    return { x, z };
  }

  entry(l: LiveNote): Spot {
    const to = this.spot(l, l.n.t);
    const r = chance(l.index, 1);
    const side = Math.abs(to.x) > 0.25 ? Math.sign(to.x) : r > 0.5 ? 1 : -1;
    // From further down the street, or from the pavement for a place close by.
    if (to.z < -2) return { x: Math.max(-WALL, Math.min(WALL, to.x * 1.3 + side * r * 0.5)), z: to.z - 3 };
    return { x: side * (this.camera.half(to.z - 1) + 0.35), z: to.z - 1 - r * 0.6 };
  }

  home(next: readonly LiveNote[], t: number, from: Spot): Spot {
    const { camera, logic: { layout, board } } = this;
    const half = camera.half(0);
    const noteR = (layout.noteR / layout.width) * 2;
    const head = camera.pixel(0, 1.7, 0)[1] - layout.noteR;
    let best = 0;
    let least = Infinity;
    for (const [x, price] of PLACES) {
      // Changing sides takes time: only when it clears the view.
      let cost = price + Math.abs(x * half - from.x) * 0.12;
      for (const l of next) {
        const [px, py] = this.at(l, t);
        const over = BODY / half + noteR - Math.abs((px / layout.width) * 2 - 1 - x);
        if (over > 0) cost += over * (py > head ? 1 : 0.2) * (1.3 - Math.min(1, l.n.t - t));
      }
      // And on the way there.
      if (from.z < -0.5) cost += this.behind(next, t, { x: x * half, z: from.z }) * 0.4;
      if (cost < least) [best, least] = [x * half, cost];
    }
    // During Fever the camera comes a little closer.
    return { x: best, z: this.follow && board.feverUntil > t ? 0.18 : 0 };
  }

  /** On screen, the direction of a swipe: +x right, +y up. */
  private swipe(l: LiveNote) {
    const { dir } = l.n;
    if (dir === undefined) return null;
    return { x: Math.cos(dir) * (this.logic.layout.mirror ? -1 : 1), y: -Math.sin(dir) };
  }

  post(l: LiveNote, spot: Spot, gap: number, hero: Spot, next: readonly LiveNote[], t: number): Spot {
    const swipe = this.swipe(l);
    // Kicks come from the far side of a swipe. Other blows from the side she is on, unless that puts her
    // in front of the next target, on somebody's toes or out of view.
    const kick = swipe && Math.abs(swipe.x) > 0.5 ? -Math.sign(swipe.x) : 0;
    const here = hero.x <= spot.x ? -1 : 1;
    const edge = this.camera.half(spot.z) - 0.2;
    let best = spot;
    let least = Infinity;
    for (const side of kick ? [kick] : [here, -here]) {
      for (const depth of [0.25, 0.75, -0.4]) {
        const at = { x: spot.x + side * gap * Math.sqrt(1 - depth * depth), z: spot.z + gap * depth };
        let cost = (side === here ? 0 : 0.18) + (depth === 0.25 ? 0 : 0.12) + Math.min(1, Math.hypot(at.x - hero.x, at.z - hero.z)) * 0.3 + Math.max(0, Math.abs(at.x) - edge) * 7 + this.behind(next, t, at);
        for (const n of next) {
          const s = this.spot(n, t);
          cost += Math.max(0, 0.75 - Math.hypot(at.x - s.x, at.z - s.z)) * 1.4;
        }
        if (cost < least) [best, least] = [at, cost];
      }
    }
    return best;
  }

  inside({ x, z }: Spot): Spot {
    const { camera, logic: { layout } } = this;
    const at = Math.max(camera.spot(0, layout.top).z, Math.min(0, z));
    const edge = Math.min(WALL, camera.half(at)) - 0.28;
    return { x: Math.max(-edge, Math.min(edge, x)), z: at };
  }

  behind(next: readonly LiveNote[], t: number, { x, z }: Spot) {
    const { camera, logic: { layout } } = this;
    const [left, head] = camera.pixel(x - BODY, 1.7, z);
    const [right, feet] = camera.pixel(x + BODY, 0, z);
    let most = 0;
    for (const l of next) {
      // Only targets that are easy to see by now.
      const seen = Math.min(1, (0.9 + t - l.n.t) / 0.25);
      if (seen <= 0) continue;
      const [px, py] = this.at(l, t);
      const over = Math.min(px + layout.noteR - left, right - (px - layout.noteR), py + layout.noteR - head, feet - (py - layout.noteR));
      most = Math.max(most, Math.min(1, over / layout.noteR) * seen);
    }
    return most;
  }

  room(x: number, y: number, z: number, t: number) {
    const { camera, logic: { layout, notes } } = this;
    const [px, py] = camera.pixel(x, y, z);
    let near = Infinity;
    for (const l of notes) {
      if (l.state === 'done') continue;
      if (l.n.t - t > SEEN) break;
      // All of a ribbon that is still to be followed.
      const { t: from, end } = l.n;
      for (let i = 0; i < (l.n.type === 'slider' ? 6 : 1); i++) {
        const at = Math.max(from, t);
        const [nx, ny] = this.at(l, at + (Math.max(0, end - at) * i) / 5);
        near = Math.min(near, Math.hypot(nx - px, ny - py));
      }
    }
    const u = Math.min(1, Math.max(0, (near / layout.noteR - 1.2) / 2.3));
    return TIGHT + (1 - TIGHT) * u * u * (3 - 2 * u);
  }

  clear({ z }: Spot) {
    return Math.min(1, Math.max(0, (BACK - z - 1.5) / 0.7));
  }

  fling(l: LiveNote, foe: Spot, hero: Spot) {
    const swipe = this.swipe(l);
    // Up launches it, down slams it into the street.
    if (swipe) return { x: swipe.x * 5, y: swipe.y > 0.5 ? 6.4 : swipe.y < -0.5 ? -5 : 2.6, z: -0.8 - Math.abs(swipe.y) };
    const d = Math.hypot(foe.x - hero.x, foe.z - hero.z) || 1;
    const r = 1.5 + chance(l.index, 2) * 1.2;
    // Away from her, and always down the street, clear of the next targets close by.
    return { x: ((foe.x - hero.x) / d) * r, y: 3.2 + chance(l.index, 3), z: ((foe.z - hero.z) / d) * r - 2.4 };
  }
}
