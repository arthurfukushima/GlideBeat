// Where the fight takes place when the enemies themselves are the targets: each one stands exactly
// under its note, and the hero leaps from one to the next.

import { toPx } from '../game/layout.ts';
import type { GameLogic, LiveNote } from '../game/logic.ts';
import type { Ground, Spot } from './brawl.ts';
import { type Overhead, overhead } from './overhead.ts';
import type { Road } from './road.ts';
import { chance } from './strikes.ts';

/** Metres from the middle of the street to where the shops leave no more room. */
const WALL = 1.85;

export class Floor implements Ground {

  // Enemies are in place early, so there is time to aim at them.
  readonly ready = 0.5;
  readonly short = 0.12;
  // Seen from above, an enemy in front of her would only show its back.
  readonly maxTurn = 1.2;
  // She faces the way the fight is going.
  readonly rest = Math.PI;
  private readonly logic: GameLogic;
  private readonly road: Road | null;
  private view!: Overhead;
  private key = '';

  constructor(logic: GameLogic, road: Road | null = null) {
    this.logic = logic;
    this.road = road;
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
      this.view = overhead(width, top + height);
    }
    return this.view;
  }

  /** Half the metres in view at a distance from the camera, less a little room at the edge. */
  private edge(z: number) {
    const { camera, logic: { layout } } = this;
    const [, py] = camera.pixel(0, 0.85, z);
    return camera.spot(layout.width, py).x - 0.2;
  }

  /** Under the note, or under the ball that travels along a ribbon. */
  spot(l: LiveNote, t: number): Spot {
    const { layout } = this.logic;
    const [x, y] = l.n.type === 'slider' ? this.logic.ball(l, t) : toPx(layout, l.n.x, l.n.y);
    return this.camera.spot(x, y);
  }

  entry(l: LiveNote): Spot {
    const to = this.spot(l, l.n.t);
    const r = chance(l.index, 1);
    const side = Math.abs(to.x) > 0.25 ? Math.sign(to.x) : r > 0.5 ? 1 : -1;
    // From further down the street, or from the pavement for a place near the front.
    if (to.z < 0.2) return { x: Math.max(-WALL, Math.min(WALL, to.x * 1.25 + side * r * 0.4)), z: to.z - 1.9 };
    return { x: side * (this.edge(to.z) + 0.5), z: to.z - 0.5 - r * 0.5 };
  }

  /** On screen, the direction of a swipe: +x right, +z towards the player. */
  private swipe(l: LiveNote): Spot | null {
    const { dir } = l.n;
    if (dir === undefined) return null;
    return { x: Math.cos(dir) * (this.logic.layout.mirror ? -1 : 1), z: Math.sin(dir) };
  }

  private stand(spot: Spot, gap: number, side: number, depth: number): Spot {
    if (Math.abs(spot.x + side * gap) > this.edge(spot.z)) side = -side;
    return { x: spot.x + side * gap * Math.sqrt(1 - depth * depth), z: spot.z + gap * depth };
  }

  /** On the side she comes from, but never in front of the enemy, so she doesn't hide it. */
  private beside(spot: Spot, gap: number, hero: Spot): Spot {
    const [dx, dz] = [hero.x - spot.x, hero.z - spot.z];
    return this.stand(spot, gap, dx <= 0 ? -1 : 1, Math.max(-0.5, Math.min(-0.15, dz / (Math.hypot(dx, dz) || 1))));
  }

  post(l: LiveNote, spot: Spot, gap: number, hero: Spot): Spot {
    const swipe = this.swipe(l);
    if (!swipe) return this.beside(spot, gap, hero);
    // Kicks come from the far side of a swipe. To kick an enemy away from the camera she has to stand a
    // little in front of it.
    const side = Math.abs(swipe.x) > 0.5 ? -Math.sign(swipe.x) : hero.x <= spot.x ? -1 : 1;
    return this.stand(spot, gap, side, swipe.z < -0.5 ? 0.35 : swipe.z > 0.5 ? -0.55 : -0.3);
  }

  inside({ x, z }: Spot): Spot {
    const { camera, logic: { layout } } = this;
    const at = Math.max(camera.spot(0, layout.top).z, Math.min(camera.spot(0, layout.top + layout.height - 40).z, z));
    const edge = this.edge(at);
    return { x: Math.max(-edge, Math.min(edge, x)), z: at };
  }

  fling(l: LiveNote, foe: Spot, hero: Spot) {
    const swipe = this.swipe(l);
    if (swipe) return { x: swipe.x * 5, y: 2.6, z: swipe.z * 4.4 };
    const d = Math.hypot(foe.x - hero.x, foe.z - hero.z) || 1;
    const r = 1.5 + chance(l.index, 2) * 1.2;
    // Away from her, and always a bit to the back, clear of the next targets near the front.
    return { x: ((foe.x - hero.x) / d) * r, y: 3.2 + chance(l.index, 3), z: ((foe.z - hero.z) / d) * r - 1.2 };
  }
}
