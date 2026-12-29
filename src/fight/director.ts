// The camera of a boss battle. It cuts and glides from one angle to the next as the fight goes on, and
// whatever the angle, both of them are whole in the upper part of the screen, or on all of it if they fight
// behind the targets. Plain numbers, shared by the
// stage and the tests.

import { HIM } from './contact.ts';
import type { Duel, News, Place } from './duel.ts';
import { chance } from './strikes.ts';

const DEG = Math.PI / 180;
/** Share of the screen that the health bars need at the top, and how much of its width is used. */
const HUD = 0.13;
const WIDE = 0.965;
/** Where the feet may be, from the top of the screen: behind the targets, and once the targets are gone. */
export const LOW = 0.72;
const LAST = 0.8;
/** Closest and furthest the camera goes, in metres. */
const CLOSE = 3;
const DISTANT = 13;
/** Seconds between two cuts, at least. */
const HOLD = 1.5;
/** Degrees the camera may be away from seeing them from the side while they are close together, and while they are
    apart. Further round, one would hide the other. It stays on her right hand, so she is always on the left. */
const AROUND = [48, 68] as const;
/** On the street there is nothing to see behind the camera. */
const STREET = [-40, 80] as const;

/** Angles in degrees: `yaw` round the fight, from where both are seen from the side (negative is behind her), `pitch` from above (or below, if negative), `roll` a tilted head. `fov` is that of the whole screen. */
export interface Shot { yaw: number; pitch: number; roll: number; fov: number }

const SHOTS = {
  ring: { yaw: -27, pitch: 6, roll: 0, fov: 46 },
  side: { yaw: 5, pitch: 3, roll: 0, fov: 34 },
  low: { yaw: -19, pitch: -10, roll: -7, fov: 66 },
  across: { yaw: 0, pitch: 4, roll: -4, fov: 58 },
  lowRight: { yaw: 31, pitch: -7, roll: 7, fov: 62 },
  high: { yaw: -23, pitch: 30, roll: 6, fov: 44 },
  highRight: { yaw: 35, pitch: 24, roll: -6, fov: 44 },
  hers: { yaw: -49, pitch: 7, roll: -4, fov: 64 },
  his: { yaw: 49, pitch: 13, roll: 5, fov: 60 },
  behindHer: { yaw: -71, pitch: 6, roll: -5, fov: 78 },
  behindHim: { yaw: 69, pitch: 9, roll: 5, fov: 74 },
  rise: { yaw: -11, pitch: -26, roll: 9, fov: 84 },
  fall: { yaw: -7, pitch: 34, roll: -9, fov: 84 },
  ground: { yaw: -21, pitch: -5, roll: 5, fov: 70 },
  shatter: { yaw: -3, pitch: -14, roll: 0, fov: 80 },
  open: { yaw: -63, pitch: -2, roll: -3, fov: 60 },
  // The knockout, her last beam, and what is left of him.
  ko: { yaw: 7, pitch: -8, roll: -10, fov: 60 },
  charge: { yaw: -57, pitch: -6, roll: 5, fov: 70 },
  blast: { yaw: -27, pitch: 10, roll: -4, fov: 70 },
  gone: { yaw: -63, pitch: 4, roll: 0, fov: 60 },
  win: { yaw: 15, pitch: -5, roll: 3, fov: 44 },
} satisfies Record<string, Shot>;
type Name = keyof typeof SHOTS;

/** Good angles for whoever attacks, from close by and from a distance. */
const PICKS: Record<'hers' | 'his' | 'herSpells' | 'hisSpells', Name[]> = {
  hers: ['side', 'low', 'ring', 'highRight', 'lowRight'],
  his: ['hers', 'lowRight', 'his', 'ring', 'side'],
  herSpells: ['across', 'behindHer', 'side', 'high'],
  hisSpells: ['across', 'behindHer', 'high', 'his', 'behindHim'],
};

/** Someone to keep in the picture: a column with a radius. */
export interface Body { x: number; z: number; low: number; top: number; wide: number }

/** Where the camera is and where it looks. The middle of the picture is `cy` from the top of the screen. */
export interface Eye { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; tan: number; cy: number }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const near = (dt: number, seconds: number) => 1 - Math.exp(-dt / seconds);

export class Director {
  readonly eye: Eye = { x: 0, y: 1.2, z: 6, yaw: 0, pitch: 0, roll: 0, tan: 0.4, cy: 0.3 };
  /** The middle of the fight: the scene is drawn around it. */
  readonly focus = { x: 0, z: 0 };
  /** Where the feet may be, from the top of the screen. Drops further down once `open` is 1: the targets are gone. */
  line = 0.5;
  open = 0;
  /** For players who asked for less movement. */
  calm = false;
  private split = 0.5;
  private aspect = 0.46;
  private readonly now: Shot = { ...SHOTS.open };
  private to: Shot = SHOTS.open;
  private name: Name = 'open';
  private readonly past: Name[] = [];
  /** Seconds it takes to get to an angle, and since when it has been there. */
  private glide = 0.5;
  private age = 0;
  private sway = 1;
  private count = 0;
  private wait: { at: number; name: Name; cut: boolean } | null = null;
  private shake = 0;
  private time = 0;
  /** The point it looks at and its distance, in metres, following the fighters with a delay. */
  private readonly look = { x: 0, y: 1, z: 0 };
  back = 6;
  /** The way from her to him in degrees, and the same with more patience: the angles go by that one. */
  private facing = 33;
  private axis = 33;
  private fresh = true;

  resize(width: number, height: number, line: number) {
    this.aspect = width / height;
    this.split = line;
    if (!this.open) this.line = line;
  }

  reset() {
    this.open = 0;
    this.line = this.split;
    this.past.length = this.count = 0;
    this.wait = null;
    this.shake = 0;
    this.take('open', true);
  }

  /** From this angle from now on, at once or in a sweep. */
  private take(name: Name, cut: boolean, seconds = 0.42) {
    this.name = name;
    this.to = SHOTS[name];
    this.past.unshift(name);
    this.past.length = Math.min(3, this.past.length);
    this.sway = this.count % 2 ? 1 : -1;
    if (cut) {
      Object.assign(this.now, this.to);
      this.age = 0;
      this.fresh = true;
    } else this.age = Math.min(this.age, HOLD * 0.5);
    this.glide = seconds;
    this.count++;
  }

  /** Something happened that deserves another angle. */
  hear(n: News) {
    if (n.k === 'turn') {
      const list = PICKS[n.spells ? (n.hers ? 'herSpells' : 'hisSpells') : n.hers ? 'hers' : 'his'];
      const pool = list.filter((x) => !this.past.slice(0, 2).includes(x));
      const name = pool[Math.floor(chance(this.count * 5 + 1, 41) * pool.length)];
      // A cut needs a moment to be taken in before anything lands.
      const cut = this.age > HOLD && n.due - n.t > 0.3 && (!this.calm || this.age > HOLD * 3) && chance(this.count, 42) < 0.6;
      if (!cut && this.age < 0.8) return;
      this.wait = { at: n.t + 0.09, name, cut };
    } else if (n.k === 'leg') {
      this.wait = null;
      if (n.to === 'sky') this.take('rise', false, 0.16);
      else if (n.to === 'street') this.take('fall', false, 0.16);
      else this.take('shatter', false, 0.2);
    } else if (n.k === 'arrive') {
      this.take(n.to === 'street' ? 'ground' : 'ring', false, n.to === 'street' ? 0.1 : 0.5);
    } else if (n.k === 'ko') this.take('ko', !this.calm);
    else if (n.k === 'gone') this.take('gone', false, 0.5);
  }

  /** A blow that shakes the whole place: 0 to 1. */
  jolt(power: number) {
    this.shake = Math.max(this.shake, power * (this.calm ? 0.12 : 1));
  }

  /** The bodies as the camera has to see them, `ends` being where they are on their way to. */
  static bodies(duel: Duel): Body[] {
    const { her, him, ends } = duel;
    const body = (p: Place, hers: boolean): Body => ({ x: p.x, z: p.z, low: p.y, top: p.y + (hers ? 1.62 : 1.9 * HIM.size), wide: hers ? 0.42 : 0.56 });
    const list = [body(her, true), body(ends[0], true)];
    // Nobody has to look at someone who isn't there any more.
    if (him.solid > 0.3) list.push(body(him, false), body(ends[1], false));
    return list;
  }

  update(duel: Duel, dt: number) {
    const { now, look, focus, eye } = this;
    const t = duel.now;
    this.time += dt;
    this.age += dt;
    this.line += (this.split + (LAST - this.split) * this.open - this.line) * near(dt, 0.42);
    if (this.wait && t >= this.wait.at) {
      this.take(this.wait.name, this.wait.cut);
      this.wait = null;
    }
    const u = duel.curtain;
    if (u !== null) {
      if (this.name === 'ko' && u > 0.36) this.take('charge', false, 0.2);
      else if (this.name === 'charge' && u > 0.92) this.take('blast', false, 0.14);
      else if (this.name === 'gone' && u > 2.35) this.take('win', false, 0.7);
    }

    // The angle, on its way there and never quite still.
    const k = near(dt, this.glide);
    for (const key of ['yaw', 'pitch', 'roll', 'fov'] as const) now[key] += (this.to[key] - now[key]) * k;
    const { her, him } = duel;
    const apart = Math.hypot(him.x - her.x, him.z - her.z);
    const lively = this.calm ? 0.25 : 1;
    const drift = this.sway * lively * 13 * (1 - Math.exp(-this.age * 0.32));
    const around = AROUND[0] + (AROUND[1] - AROUND[0]) * clamp((apart - 1.3) / 1.3, 0, 1);
    const way = Math.atan2(her.z - him.z, him.x - her.x) / DEG;
    this.facing += (way - this.facing) * (this.fresh ? 1 : near(dt, 0.12));
    this.axis += (way - this.axis) * (this.fresh ? 1 : near(dt, 0.4));
    let yaw = this.axis + now.yaw + drift;
    if (duel.voyage.shown === 'street') yaw = clamp(yaw, ...STREET);
    yaw = clamp(yaw, this.facing - around, this.facing + around);
    let pitch = now.pitch + Math.sin(this.time * 0.7) * 1.2 * lively;
    // Never under the asphalt.
    const { height } = duel.voyage;
    if (height < 4) pitch = Math.max(pitch, Math.asin(clamp((0.32 - look.y - height) / this.back, -1, 1)) / DEG);
    const roll = (now.roll + Math.sin(this.time * 0.9 + 1) * 0.8) * (this.calm ? 0 : 1);
    // Closing in on them, slowly, for as long as the angle lasts.
    const pad = 1.09 - 0.07 * (1 - Math.exp(-this.age * 0.5));

    const tan = Math.tan((now.fov / 2) * DEG);
    const cy = (HUD + this.line - 0.012) / 2;
    const [r, up, b] = basis(yaw, pitch, roll);
    const middle = { x: (her.x + him.x) / 2, z: (her.z + him.z) / 2 };
    const list = Director.bodies(duel);
    // How far each of them sticks out to every side, for a camera at the distance D: closed form, no guessing.
    const tx = tan * this.aspect * WIDE;
    const ty = tan * (this.line - 0.012 - HUD);
    let [right, left, top, low] = [-Infinity, -Infinity, -Infinity, -Infinity];
    for (const o of list) {
      for (const y of [o.low, o.top]) {
        const p = [o.x - middle.x, y - 1, o.z - middle.z];
        const c = dot(p, b) + 0.2;
        const [x, h] = [dot(p, r), dot(p, up)];
        right = Math.max(right, x + o.wide + tx * c);
        left = Math.max(left, -x + o.wide + tx * c);
        top = Math.max(top, h + ty * c);
        low = Math.max(low, -h + ty * c);
      }
    }
    const want = clamp(Math.max((right + left) / (2 * tx), (top + low) / (2 * ty)), CLOSE, DISTANT) * pad;
    const ox = (right - left) / 2, oy = (top - low) / 2;
    const goal = { x: middle.x + r[0] * ox + up[0] * oy, y: 1 + r[1] * ox + up[1] * oy, z: middle.z + r[2] * ox + up[2] * oy };
    // Sideways it keeps up with them. It pulls back at once and closes in later, or somebody would leave the picture.
    const f = this.fresh ? 1 : near(dt, 0.09);
    look.x += (goal.x - look.x) * f;
    look.y += (goal.y - look.y) * f;
    look.z += (goal.z - look.z) * f;
    this.back += (want - this.back) * (this.fresh ? 1 : near(dt, want > this.back ? 0.06 : 0.55));
    // Whatever the delay, nobody who is here now gets cut off.
    for (const o of [list[0], list[2]]) {
      if (!o) continue;
      for (const y of [o.low, o.top]) {
        const p = [o.x - look.x, y - look.y, o.z - look.z];
        this.back = Math.max(this.back, dot(p, b) + 0.1 + Math.max((Math.abs(dot(p, r)) + o.wide * 0.92) / tx, Math.abs(dot(p, up)) / ty));
      }
    }
    const g = this.fresh ? 1 : near(dt, 0.3);
    focus.x += (middle.x - focus.x) * g;
    focus.z += (middle.z - focus.z) * g;
    this.fresh = false;

    this.shake *= Math.exp(-dt * 7.5);
    const s = this.shake * this.shake;
    const q = this.time;
    const [jx, jy] = [Math.sin(q * 71) * s * 0.07, Math.sin(q * 93 + 1) * s * 0.07];
    const d = this.back * (1 + s * 0.03);
    eye.x = look.x + b[0] * d + r[0] * jx + up[0] * jy;
    eye.y = look.y + b[1] * d + r[1] * jx + up[1] * jy + height;
    eye.z = look.z + b[2] * d + r[2] * jx + up[2] * jy;
    if (height < 4) eye.y = Math.max(0.16, eye.y);
    eye.yaw = yaw * DEG;
    eye.pitch = pitch * DEG;
    eye.roll = (roll + Math.sin(q * 57) * s * 1.6) * DEG;
    eye.tan = tan;
    eye.cy = cy;
    return eye;
  }

  /** The place on the screen of a point, 0 to 1 from the top left. */
  see(x: number, y: number, z: number): [number, number] {
    const e = this.eye;
    const [r, up, b] = basis(e.yaw / DEG, e.pitch / DEG, e.roll / DEG);
    const p = [x - e.x, y - e.y, z - e.z];
    const depth = -dot(p, b);
    return [0.5 + dot(p, r) / depth / (e.tan * this.aspect) / 2, e.cy - dot(p, up) / depth / e.tan / 2];
  }
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Right, up and backwards, as a camera with these angles has them. Degrees. */
function basis(yaw: number, pitch: number, roll: number) {
  const [sy, cy, sp, cp, sr, cr] = [yaw, pitch, roll].flatMap((a) => [Math.sin(a * DEG), Math.cos(a * DEG)]);
  const r = [cy, 0, -sy], u = [-sp * sy, cp, -sp * cy];
  return [
    r.map((v, i) => v * cr + u[i] * sr),
    r.map((v, i) => -v * sr + u[i] * cr),
    [sy * cp, sp, cy * cp],
  ];
}
