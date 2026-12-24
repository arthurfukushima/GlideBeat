// The camera of a boss battle: at the ringside, a little behind her, with both fighters whole in the upper
// part of the screen and nothing but dark street below, where the targets are. Plain numbers, shared by
// the stage and the tests.

import type { Actor } from './duel.ts';
import { HIM } from './contact.ts';

const DEG = Math.PI / 180;
export const FOV = 46;
/** Metres above the street. */
export const HIGH = 1.3;
/** Share of the screen that the health bars need at the top. */
const HUD = 0.13;
/** Closest and furthest it goes, in metres from the middle of the fight. */
const NEAR = 4.4;
export const FAR = 11;
/** Seconds it takes to follow. */
const LAG = 0.3;

const TAN = Math.tan((FOV / 2) * DEG);

/** Someone to keep in the picture: a column with a radius. */
export interface Body { x: number; z: number; low: number; top: number; wide: number }

export interface Shot {
  /** The point on the street it looks at. */
  x: number;
  z: number;
  /** Metres from there to the camera, and how far it looks down. */
  back: number;
  pitch: number;
}

/** How far down the camera has to look for the street in front of the fighters to end at the targets. */
function pitchFor(nearest: number, line: number) {
  // The line is this far below the middle of the picture.
  const below = Math.atan((line * 2 - 1) * TAN);
  return Math.atan(HIGH / nearest) - below;
}

export class Ringside {
  readonly shot: Shot = { x: 0, z: 0, back: 7, pitch: 0.1 };
  private aspect = 0.46;
  /** Where the targets begin, from the top of the screen: 0 to 1. */
  private split = 0.5;
  /** Where the feet are. Follows `split`, or drops further down once `open` is 1. */
  line = 0.5;
  open = 0;
  private fresh = true;

  resize(width: number, height: number, line: number) {
    this.aspect = width / height;
    this.split = line;
    if (!this.open) this.line = line;
  }
  reset() {
    this.fresh = true;
    this.open = 0;
    this.line = this.split;
  }

  /** The bodies as the camera has to see them. */
  static bodies(her: Actor, him: Actor): Body[] {
    return [
      { x: her.x, z: her.z, low: 0, top: her.y + 1.66, wide: 0.42 },
      { x: him.x, z: him.z, low: 0, top: him.y + (him.tilt > 0.6 ? 1.2 : 1.96 * HIM.size * 0.96), wide: 0.56 },
    ];
  }

  /** The closest shot that shows everything. */
  aim(bodies: readonly Body[]): Shot {
    const left = Math.min(...bodies.map((b) => b.x - b.wide));
    const right = Math.max(...bodies.map((b) => b.x + b.wide));
    const x = (left + right) / 2;
    const z = bodies.reduce((s, b) => s + b.z, 0) / bodies.length;
    const front = Math.max(...bodies.map((b) => b.z)) - z + 0.24;
    const fits = (back: number) => {
      const pitch = pitchFor(back - front, this.line - 0.012);
      return bodies.every((b) => {
        const depth = back + z - b.z;
        if ((Math.abs(b.x - x) + b.wide) / (depth * TAN * this.aspect) > 0.97) return false;
        return 0.5 - Math.tan(Math.atan((b.top - HIGH) / depth) + pitch) / TAN / 2 >= HUD;
      });
    };
    let [a, b] = [NEAR, FAR];
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2;
      if (fits(m)) b = m;
      else a = m;
    }
    return { x, z, back: b, pitch: pitchFor(b - front, this.line - 0.012) };
  }

  update(her: Actor, him: Actor, dt: number) {
    this.line += (this.split + (0.8 - this.split) * this.open - this.line) * (1 - Math.exp(-dt * 2.4));
    const to = this.aim(Ringside.bodies(her, him));
    const { shot } = this;
    const k = this.fresh ? 1 : 1 - Math.exp(-dt / LAG);
    // Pulls back faster than it closes in, or somebody would leave the picture.
    const away = this.fresh ? 1 : 1 - Math.exp(-dt / (to.back > shot.back ? 0.12 : 0.9));
    shot.x += (to.x - shot.x) * k;
    shot.z += (to.z - shot.z) * k;
    shot.back += (to.back - shot.back) * away;
    shot.pitch += (to.pitch - shot.pitch) * k;
    this.fresh = false;
    return shot;
  }

  /** The place on the screen of a point, 0 to 1 from the top left. */
  see(x: number, y: number, z: number, s: Shot = this.shot): [number, number] {
    const [sin, cos] = [Math.sin(s.pitch), Math.cos(s.pitch)];
    const dy = y - HIGH;
    const dz = z - s.z - s.back;
    const depth = -dy * sin - dz * cos;
    return [0.5 + (x - s.x) / (depth * TAN * this.aspect) / 2, 0.5 - (dy * cos - dz * sin) / depth / TAN / 2];
  }
}
