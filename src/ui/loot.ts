// Coins, sparks and rings that fly over the menus: rewards after a song, a new level, a purchase.
// The canvas is only touched while something moves, so a song pays nothing for it.

import { coinSprite, easeOut, TAU } from '../game/playfield.ts';

export type Point = [x: number, y: number];
interface Bit {
  k: 'coin' | 'orb' | 'spark' | 'ring';
  x: number; y: number; vx: number; vy: number;
  /** Below zero it still waits. */
  age: number; life: number; size: number; hue: string;
  /** Coins and orbs fly from one place to another, in a curve through a third. */
  to?: Point; via?: Point;
  done?: () => void;
}
const COIN = 9;

export class Loot {
  private readonly el: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly glows = new Map<string, HTMLCanvasElement>();
  private bits: Bit[] = [];
  private dirty = false;
  private coin!: HTMLCanvasElement;
  private dpr = 1;
  /** Fewer of everything, for players who asked for less flashing. */
  calm = false;

  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.g = el.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.el.width = Math.round(w * this.dpr);
    this.el.height = Math.round(h * this.dpr);
    this.coin = coinSprite(COIN, this.dpr);
  }

  /** The middle of an element, in pixels of this canvas. */
  at(el: Element): Point {
    const box = this.el.getBoundingClientRect(), r = el.getBoundingClientRect();
    return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
  }

  clear() {
    this.bits = [];
  }

  /** A swarm from one place to another. `done` is called for each that arrives. */
  send(k: 'coin' | 'orb', from: Point, to: Point, n: number, o: { hue?: string; wait?: number; done?: (last: boolean) => void } = {}) {
    if (this.calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, far = 24 + Math.random() * 46;
      this.bits.push({
        k, x: from[0], y: from[1], vx: 0, vy: 0, to, via: [from[0] + Math.cos(a) * far, from[1] + Math.sin(a) * far - 34],
        age: -(o.wait ?? 0) - i * 0.045, life: 0.5 + Math.random() * 0.1, size: k === 'coin' ? COIN : 7, hue: o.hue ?? '#4fe6ff', done: o.done && (() => o.done!(i === n - 1)),
      });
    }
  }

  burst([x, y]: Point, n: number, hues: string[], speed = 320) {
    if (this.calm) n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.8);
      this.bits.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, age: 0, life: 0.45 + Math.random() * 0.5, size: 2 + Math.random() * 2.5, hue: hues[i % hues.length] });
    }
  }

  ring([x, y]: Point, size: number, hue: string, wait = 0) {
    if (!this.calm) this.bits.push({ k: 'ring', x, y, vx: 0, vy: 0, age: -wait, life: 0.6, size, hue });
  }

  private glow(hue: string) {
    let c = this.glows.get(hue);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#fff');
      r.addColorStop(0.25, `${hue}ee`);
      r.addColorStop(1, `${hue}00`);
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      this.glows.set(hue, c);
    }
    return c;
  }

  update(dt: number) {
    if (!this.bits.length && !this.dirty) return;
    const { g, dpr } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.el.width, this.el.height);
    this.dirty = this.bits.length > 0;
    const bits = this.bits;
    this.bits = [];
    for (const b of bits) {
      b.age += dt;
      const u = b.age / b.life;
      if (u >= 1) {
        b.done?.();
        continue;
      }
      this.bits.push(b);
      if (u >= 0) this.draw(b, u, dt);
    }
    g.globalAlpha = 1;
  }

  private draw(b: Bit, u: number, dt: number) {
    const { g } = this;
    g.globalCompositeOperation = b.k === 'coin' ? 'source-over' : 'lighter';
    if (b.k === 'spark') {
      const drag = Math.exp(-dt * 3);
      b.vx *= drag;
      b.vy = b.vy * drag + 320 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      g.globalAlpha = 1 - u * u;
      g.strokeStyle = b.hue;
      g.lineCap = 'round';
      g.lineWidth = b.size * (1 - u * 0.6);
      g.beginPath();
      g.moveTo(b.x, b.y);
      g.lineTo(b.x - b.vx * 0.04, b.y - b.vy * 0.04);
      g.stroke();
      return;
    }
    if (b.k === 'ring') {
      g.globalAlpha = 1 - u;
      g.strokeStyle = b.hue;
      g.lineWidth = 9 * (1 - u) + 0.5;
      g.beginPath();
      g.arc(b.x, b.y, b.size * easeOut(u), 0, TAU);
      g.stroke();
      return;
    }
    const at = (q: number): Point => [0, 1].map((k) => (1 - q) ** 2 * [b.x, b.y][k] + 2 * (1 - q) * q * b.via![k] + q * q * b.to![k]) as Point;
    if (b.k === 'coin') {
      const [x, y] = at(u ** 1.4), r = b.size * 1.1, w = r * Math.max(0.14, Math.abs(Math.cos(b.age * 12 + b.life * 40)));
      g.globalAlpha = Math.min(1, u * 8);
      g.drawImage(this.coin, x - w, y - r, w * 2, r * 2);
      return;
    }
    for (let k = 0; k < 6; k++) {
      const [x, y] = at(Math.max(0, u ** 1.5 - k * 0.03)), r = b.size * (1.5 - k * 0.17);
      g.globalAlpha = 0.9 - k * 0.14;
      g.drawImage(this.glow(b.hue), x - r, y - r, r * 2, r * 2);
    }
  }
}
