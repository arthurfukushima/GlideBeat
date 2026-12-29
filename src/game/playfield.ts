// Draws the play area (notes, ribbons, hit effects) and the effects that fly up to the dancer.
// The targets of a fight look different: src/fight/targets.ts.

import type { ChartNote } from '../charts/types.ts';
import { handAt, type Layout, toPx } from './layout.ts';
import { type GameLogic, type LiveNote, pathAt } from './logic.ts';
import type { Judge } from './scoring.ts';

export const TAU = Math.PI * 2;
export const HUES = { cyan: '#4fe6ff', pink: '#ff5fc4', gold: '#ffc44d', grey: '#8d8fb5', red: '#ff3352' } as const;
export type Hue = keyof typeof HUES;
export const RAINBOW = ['#ff5f7e', '#ffb14d', '#f7ff6a', '#5dffa0', '#4fd8ff', '#a978ff', '#ff6fd0'];
export const JUDGE_TEXT: Record<Judge, string> = { perfect: 'PERFECT!', great: 'GREAT!', good: 'GOOD', miss: 'MISS' };

/** Radius of a coin, in pixels. */
const COIN = 6.5;

interface Particle {
  k: 'spark' | 'ring' | 'text' | 'orb' | 'flash' | 'dust' | 'cross' | 'coin';
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; size: number;
  hue: string;
  text?: Judge;
  tx?: number; ty?: number; cx?: number; cy?: number;
  sprite?: HTMLCanvasElement;
  power?: number;
}

export const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};
/** A gold coin with a star on it, `r` pixels from the middle to the edge. */
export function coinSprite(r: number, dpr: number) {
  const c = canvas(r * 2.2 * dpr, r * 2.2 * dpr), g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.translate(r * 1.1, r * 1.1);
  const disc = (radius: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(0, 0, radius, 0, TAU);
    g.fill();
  };
  const face = g.createLinearGradient(-r * 0.6, -r, r * 0.6, r);
  face.addColorStop(0, '#fff0a8');
  face.addColorStop(0.45, '#ffc94d');
  face.addColorStop(1, '#f08a24');
  disc(r, '#8a4310');
  disc(r * 0.88, face);
  disc(r * 0.66, '#e9992b');
  g.fillStyle = '#fff3b8';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = r * (i % 2 ? 0.25 : 0.56);
    g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  g.fill();
  return c;
}
export const easeOut = (x: number) => 1 - (1 - x) ** 3;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export class Playfield {
  readonly el: HTMLCanvasElement;
  protected readonly g: CanvasRenderingContext2D;
  layout!: Layout;
  protected dpr = 1;
  protected w = 0;
  protected hgt = 0;
  protected bg!: HTMLCanvasElement;
  /** Circles to tap by hue, and knobs to drag by hue with `-knob` behind it. */
  protected readonly notes = new Map<string, HTMLCanvasElement>();
  protected readonly glows = new Map<string, HTMLCanvasElement>();
  protected readonly words = new Map<Judge, HTMLCanvasElement>();
  protected parts: Particle[] = [];
  protected readonly paths = new WeakMap<ChartNote, { key: string; path: Path2D; len: number }>();
  /** Pieces of the glowing line behind each finger. */
  protected readonly trail: { x: number; y: number; fx: number; fy: number; age: number }[] = [];
  protected readonly fingers = new Map<number, [number, number]>();
  /** Fades after a thumb strays over the middle line. */
  protected crossed = 0;
  protected shake = 0;
  protected time = 0;
  colors: [string, string] = [HUES.cyan, HUES.pink];
  fever = 0;
  calm = false;
  /** An energy orb that arrives opens a ring there. */
  protected ringed = true;
  /** Called when an energy orb reaches the dancer. */
  onOrb: (power: number) => void = () => {};
  /** Called when a coin reaches the counter. */
  onCoin: () => void = () => {};
  private coin!: HTMLCanvasElement;

  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.g = el.getContext('2d')!;
  }

  resize(w: number, h: number, layout: Layout) {
    this.layout = layout;
    this.w = w;
    this.hgt = h;
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.coin = coinSprite(COIN, this.dpr);
    this.el.width = Math.round(w * this.dpr);
    this.el.height = Math.round(h * this.dpr);
    this.makeSprites();
  }

  reset() {
    this.parts = [];
    this.trail.length = 0;
    this.fingers.clear();
    this.crossed = 0;
    this.fever = 0;
  }

  /**
   * Draws one of everything. Browsers prepare each kind of drawing the first time it is used,
   * which would otherwise freeze the game on the first hit and at the start of Fever.
   */
  warm(game: GameLogic, frame: number) {
    const { layout: L } = this;
    this.fever = frame % 2;
    const [tap, slider, flick] = game.notes;
    const t = slider.n.t + 0.1 + (frame % 8) * 0.05;
    slider.holding = slider.touched = frame % 3 > 0;
    slider.state = 'active';
    for (const [l, j] of [[tap, 'perfect'], [slider, 'great'], [flick, 'good'], [tap, 'miss']] as const) {
      this.hit(l, j, L.width * 0.3 + (frame % 5) * 20, L.top + 90, { target: [L.width / 2, L.top / 2], part: 'tap' });
    }
    if (frame % 4 === 0) this.celebrate();
    this.stray(60, L.top + 60);
    this.pointer(80 + frame * 6, L.top + 120, frame === 0);
    this.coins(L.width / 2, L.top + 80, 1, [60, 60]);
    this.draw(game, t, t * 2, 1 / 60, 1.2);
  }

  // ---------------------------------------------------------------- prepared images

  protected makeSprites() {
    const { dpr } = this;
    const r = this.layout.noteR;
    this.notes.clear();
    this.glows.clear();
    this.words.clear();
    for (const hue of Object.keys(HUES) as Hue[]) {
      const col = HUES[hue];
      const s = r * 4;
      const c = canvas(s * dpr, s * dpr);
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      g.translate(s / 2, s / 2);
      const halo = g.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.9);
      halo.addColorStop(0, `${col}88`);
      halo.addColorStop(1, `${col}00`);
      g.fillStyle = halo;
      g.fillRect(-s / 2, -s / 2, s, s);
      const body = g.createRadialGradient(0, -r * 0.35, r * 0.1, 0, 0, r);
      body.addColorStop(0, `${col}cc`);
      body.addColorStop(0.55, `${col}55`);
      body.addColorStop(1, '#0b0e2e');
      g.fillStyle = '#0a0d2a';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.fillStyle = body;
      g.fill();
      g.shadowColor = col;
      g.shadowBlur = 12 * dpr;
      g.strokeStyle = col;
      g.lineWidth = r * 0.15;
      g.beginPath();
      g.arc(0, 0, r * 0.92, 0, TAU);
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255,255,255,.92)';
      g.lineWidth = r * 0.055;
      g.beginPath();
      g.arc(0, 0, r * 0.92, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.3)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(0, 0, r * 0.66, 0, TAU);
      g.stroke();
      this.notes.set(hue, c);
      this.notes.set(`${hue}-knob`, this.knob(col, col));
    }

    const texts: [Judge, string[], string][] = [
      ['perfect', ['#fff3b8', '#ffb347', '#ff5f9e'], '#7a1550'],
      ['great', ['#e8fbff', '#6fe9ff', '#4f8bff'], '#12276b'],
      ['good', ['#f0ffe6', '#9dff8a', '#3fc98a'], '#0d4a3a'],
      ['miss', ['#d8d8ee', '#9a9cc4', '#6d6f9c'], '#23244a'],
    ];
    const size = Math.round(this.layout.noteR * 0.82);
    for (const [j, stops, ink] of texts) {
      this.word(j, stops, ink, size, j === 'miss' ? null : stops[1], 12);
    }

    // Panel background: deep navy with converging lanes, like the reference.
    const { top, width, height } = this.layout;
    this.bg = canvas(width * dpr, height * dpr);
    const g = this.bg.getContext('2d')!;
    g.scale(dpr, dpr);
    const grad = g.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0b0f30');
    grad.addColorStop(0.5, '#080a22');
    grad.addColorStop(1, '#05061a');
    g.fillStyle = grad;
    g.fillRect(0, 0, width, height);
    g.lineWidth = 1;
    // With two hands each half gets its own set of lanes, tinted like its notes.
    const duo = this.layout.hands === 2;
    const half = width / 2;
    for (const side of duo ? [0, 1] : [0]) {
      const w = duo ? half : width;
      const vx = side * half + w / 2;
      g.save();
      g.beginPath();
      g.rect(side * half, 0, w, height);
      g.clip();
      if (duo) {
        const tint = g.createLinearGradient(side * width, 0, half, 0);
        tint.addColorStop(0, `${this.sideHue(side)}26`);
        tint.addColorStop(1, `${this.sideHue(side)}08`);
        g.fillStyle = tint;
        g.fillRect(side * half, 0, w, height);
      }
      for (let i = -6; i <= 6; i++) {
        const line = g.createLinearGradient(0, 0, 0, height);
        line.addColorStop(0, 'rgba(120,140,255,.02)');
        line.addColorStop(1, 'rgba(120,140,255,.13)');
        g.strokeStyle = line;
        g.beginPath();
        g.moveTo(vx + i * w * 0.075, 0);
        g.lineTo(vx + i * w * 0.17, height);
        g.stroke();
      }
      g.restore();
    }
    for (let i = 1; i < 8; i++) {
      const y = height * (i / 8) ** 1.35;
      g.strokeStyle = `rgba(120,140,255,${0.025 + i * 0.01})`;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(width, y);
      g.stroke();
    }
    void top;
  }

  /** The handle of a track: white where a circle to tap is coloured, and a little smaller, so the track shows around it. */
  protected knob(col: string, around: string) {
    const { dpr } = this;
    const r = this.layout.noteR;
    const s = r * 4;
    const c = canvas(s * dpr, s * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.translate(s / 2, s / 2);
    const soft = g.createRadialGradient(0, 0, r * 0.78, 0, 0, r * 0.9);
    soft.addColorStop(0, `${around}bb`);
    soft.addColorStop(1, `${around}00`);
    g.fillStyle = soft;
    g.fillRect(-s / 2, -s / 2, s, s);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, 0, r * 0.8, 0, TAU);
    g.fill();
    g.strokeStyle = col;
    g.lineWidth = r * 0.13;
    g.beginPath();
    g.arc(0, 0, r * 0.66, 0, TAU);
    g.stroke();
    return c;
  }

  /** Paints a judgement, with a glow or a shadow around it. */
  protected word(j: Judge, stops: string[], ink: string, size: number, glow: string | null, blur: number) {
    const { dpr } = this;
    const c = canvas(size * 6.4 * dpr, size * 2 * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `italic 800 ${size}px Kanit, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const x = size * 3.2;
    const y = size;
    const fill = g.createLinearGradient(0, y - size * 0.45, 0, y + size * 0.4);
    stops.forEach((s, i) => fill.addColorStop(i / (stops.length - 1), s));
    g.lineJoin = 'round';
    if (glow) {
      g.shadowColor = glow;
      g.shadowBlur = blur * dpr;
    }
    g.lineWidth = size * 0.24;
    g.strokeStyle = ink;
    g.strokeText(JUDGE_TEXT[j], x, y);
    g.shadowBlur = 0;
    g.fillStyle = fill;
    g.fillText(JUDGE_TEXT[j], x, y);
    this.words.set(j, c);
  }

  /** Colour of the notes on the left (0) or right (1) of the screen, with two hands. */
  protected sideHue(side: number) {
    return handAt(this.layout, side * this.layout.width) ? HUES.pink : HUES.cyan;
  }

  /** Soft round glow in any colour, cached. */
  protected glow(col: string) {
    let c = this.glows.get(col);
    if (!c) {
      c = canvas(64, 64);
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.22, `${col}ee`);
      gr.addColorStop(0.55, `${col}44`);
      gr.addColorStop(1, `${col}00`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      this.glows.set(col, c);
    }
    return c;
  }

  protected blob(x: number, y: number, size: number, col: string, alpha: number) {
    if (alpha <= 0) return;
    this.g.globalAlpha = Math.min(1, alpha);
    this.g.drawImage(this.glow(col), x - size, y - size, size * 2, size * 2);
  }

  // ---------------------------------------------------------------- effects

  protected add(p: Partial<Particle> & Pick<Particle, 'k' | 'x' | 'y' | 'life' | 'hue'>) {
    if (this.parts.length > 320) this.parts.splice(0, 40);
    this.parts.push({ vx: 0, vy: 0, age: 0, size: 6, ...p });
  }

  protected hueOf(l: LiveNote): string {
    if (this.fever > 0.5) return RAINBOW[(l.index + Math.floor(this.time * 4)) % RAINBOW.length];
    return l.n.type === 'flick' ? HUES.gold : l.n.color ? HUES.pink : HUES.cyan;
  }

  popup(j: Judge, x: number, y: number) {
    // Older popups step aside so only the latest reads, on each side.
    const mid = this.w / 2;
    for (const p of this.parts) if (p.k === 'text' && (this.layout.hands === 1 || p.x < mid === x < mid)) p.age = Math.max(p.age, p.life * 0.62);
    const half = this.layout.noteR * 2.2;
    // With two hands the text also stays on its own side of the line.
    const [left, right] = this.layout.hands === 1 ? [0, this.w] : x < mid ? [0, mid] : [mid, this.w];
    this.add({ k: 'text', x: Math.max(left + half, Math.min(right - half, x)), y: Math.max(this.layout.top + 30, y - this.layout.noteR * 1.75), life: j === 'miss' ? 0.55 : 0.6, hue: '#fff', text: j });
  }

  hit(l: LiveNote, j: Judge, x: number, y: number, o: { target: [number, number]; part: string }) {
    const hue = this.hueOf(l);
    this.popup(j, x, y);
    if (j === 'miss') {
      this.shake = this.calm ? 0 : 0.5;
      for (let i = 0; i < 6; i++) this.add({ k: 'dust', x, y, vx: (Math.random() - 0.5) * 90, vy: 40 + Math.random() * 60, life: 0.5, hue: HUES.grey, size: 5 });
      return;
    }
    const power = j === 'perfect' ? 1 : j === 'great' ? 0.7 : 0.4;
    const r = this.layout.noteR;
    this.add({ k: 'ring', x, y, life: 0.42, hue, size: r, power });
    if (j === 'perfect') this.add({ k: 'ring', x, y, life: 0.58, hue: '#ffffff', size: r * 1.35, power: 0.45 });
    this.add({ k: 'flash', x, y, life: 0.2, hue, size: r * (1.7 + power), power: this.calm ? 0.35 : power });
    const n = Math.round((this.calm ? 6 : 16) * power) + 2;
    const base = l.n.type === 'flick' && l.n.dir !== undefined ? (this.layout.mirror ? Math.PI - l.n.dir : l.n.dir) : null;
    for (let i = 0; i < n; i++) {
      const a = base !== null && i % 3 ? base + (Math.random() - 0.5) * 0.9 : Math.random() * TAU;
      const v = 130 + Math.random() * 330 * power + (base !== null && i % 3 ? 180 : 0);
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.35, hue: i % 4 ? hue : '#ffffff', size: 2 + Math.random() * 2.4 });
    }
    if (o.part !== 'head') this.orb(x, y, o.target, hue, power);
  }

  protected orb(x: number, y: number, [tx, ty]: [number, number], hue: string, power: number) {
    const side = x < this.w / 2 ? -1 : 1;
    this.add({ k: 'orb', x, y, tx, ty, cx: (x + tx) / 2 + side * 70, cy: (y + ty) / 2 + 20, life: 0.36, hue, size: 11 + 7 * power, power });
  }

  /** Coins that pop out and fly to the counter. Small and a little dim: they must never look like something to touch. */
  coins(x: number, y: number, n: number, [tx, ty]: [number, number]) {
    for (let i = 0; i < n; i++) {
      const side = n === 1 ? (x < this.w / 2 ? 1 : -1) * 0.4 : i - (n - 1) / 2;
      this.add({ k: 'coin', x, y, tx, ty, cx: x + side * 60 + (tx - x) * 0.15, cy: y - 70 - Math.random() * 25, age: -i * 0.07, life: 0.62, hue: HUES.gold, size: COIN });
    }
  }

  /** Coins that are still on their way. */
  get flying() {
    return this.parts.reduce((n, p) => n + (p.k === 'coin' ? 1 : 0), 0);
  }

  tick(x: number, y: number, ok: boolean, l: LiveNote) {
    if (!ok) return;
    this.add({ k: 'ring', x, y, life: 0.3, hue: this.hueOf(l), size: this.layout.noteR * 0.7, power: 0.5 });
  }

  stray(x: number, y: number) {
    this.add({ k: 'ring', x, y, life: 0.3, hue: '#6f78b8', size: this.layout.noteR * 0.45, power: 0.35 });
  }

  pointer(x: number, y: number, isNew: boolean, id = 0) {
    const from = this.fingers.get(id);
    this.fingers.set(id, [x, y]);
    if (isNew || !from) return;
    this.trail.push({ x, y, fx: from[0], fy: from[1], age: 0 });
    if (this.trail.length > 40 * this.layout.hands) this.trail.shift();
  }

  cross() {
    this.crossed = 1;
  }

  celebrate() {
    const { w, hgt } = this;
    for (let i = 0; i < 46; i++) {
      const s = i % 2 ? 1 : -1;
      const a = -Math.PI / 2 - s * (0.2 + Math.random() * 0.7);
      const v = 420 + Math.random() * 520;
      this.add({ k: 'spark', x: s > 0 ? w : 0, y: hgt * 0.72, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.8 + Math.random() * 0.6, hue: RAINBOW[i % 7], size: 3 + Math.random() * 3 });
    }
  }

  // ---------------------------------------------------------------- drawing

  protected pathOf(n: ChartNote) {
    const l = this.layout;
    const key = `${l.w}:${l.h}:${l.oy}:${l.mirror}`;
    let c = this.paths.get(n);
    if (!c || c.key !== key) {
      const path = new Path2D();
      const p = n.path!.map(([x, y]) => toPx(l, x, y));
      path.moveTo(p[0][0], p[0][1]);
      let len = 0;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1];
        const b = p[i];
        len += Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (i < p.length - 1) path.quadraticCurveTo(b[0], b[1], (b[0] + p[i + 1][0]) / 2, (b[1] + p[i + 1][1]) / 2);
        else path.lineTo(b[0], b[1]);
      }
      c = { key, path, len };
      this.paths.set(n, c);
    }
    return c;
  }

  /** Which way a slider goes between two points of its path, each at progress 0 to 1. */
  protected heading(n: ChartNote, from: number, to: number) {
    const [ax, ay] = toPx(this.layout, ...pathAt(n, from));
    const [bx, by] = toPx(this.layout, ...pathAt(n, to));
    return Math.atan2(by - ay, bx - ax);
  }

  /** Arrows that run along a track, from its knob at progress `from` to the socket. */
  protected flow(n: ChartNote, from: number, alpha: number) {
    const { g } = this;
    const { len } = this.pathOf(n);
    const R = this.layout.noteR;
    const gap = R * 0.85;
    const start = from * len + R * 0.95;
    const end = len - R * 0.75;
    const w = R * 0.27;
    g.lineWidth = R * 0.17;
    for (let d = (this.time * R * 2.4) % gap; d < end; d += gap) {
      const seen = clamp01(Math.min(d - start, end - d) / (R * 0.25));
      if (seen <= 0) continue;
      const u = d / len;
      const [x, y] = toPx(this.layout, ...pathAt(n, u));
      const a = this.heading(n, Math.max(0, u - 0.05), Math.min(1, u + 0.05));
      const c = Math.cos(a) * w;
      const s = Math.sin(a) * w;
      g.globalAlpha = alpha * seen;
      g.beginPath();
      g.moveTo(x - c * 0.5 + s, y - s * 0.5 - c);
      g.lineTo(x + c * 0.5, y + s * 0.5);
      g.lineTo(x - c * 0.5 - s, y - s * 0.5 + c);
      g.stroke();
    }
  }

  /** A knob with an arrow that shows where to drag it. */
  protected drawKnob(n: ChartNote, u: number, x: number, y: number, hue: Hue, scale: number, alpha: number) {
    const { g } = this;
    const R = this.layout.noteR * scale;
    // It points to where the thumb will be in a moment, so a hook right at the start does not mislead.
    const ahead = Math.min(0.5, (R * 1.3) / this.pathOf(n).len);
    const from = Math.min(clamp01(u), 1 - ahead);
    g.globalAlpha = alpha;
    g.drawImage(this.notes.get(`${hue}-knob`)!, x - R * 2, y - R * 2, R * 4, R * 4);
    g.save();
    g.translate(x, y);
    g.rotate(this.heading(n, from, from + ahead));
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#0c1036';
    g.lineWidth = R * 0.17;
    g.beginPath();
    g.moveTo(-R * 0.36, 0);
    g.lineTo(R * 0.36, 0);
    g.moveTo(R * 0.06, -R * 0.3);
    g.lineTo(R * 0.36, 0);
    g.lineTo(R * 0.06, R * 0.3);
    g.stroke();
    g.restore();
  }

  draw(game: GameLogic | null, t: number, beat: number, dt: number, approach: number) {
    const { g, layout: L } = this;
    this.time += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.w, this.hgt);
    if (game) {
      g.drawImage(this.bg, 0, L.top, L.width, L.height);
      this.panel(beat);
      if (L.hands === 2) this.middle(dt);
      g.save();
      g.beginPath();
      g.rect(0, L.top, L.width, L.height);
      g.clip();
      if (this.shake > 0.01) {
        g.translate(Math.sin(this.time * 70) * this.shake * 5, 0);
        this.shake *= Math.exp(-dt * 11);
      }
      this.drawNotes(game, t, beat, approach);
      g.restore();
      this.drawTrail(dt);
    }
    this.drawParts(dt);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  protected panel(beat: number) {
    const { g, layout: L } = this;
    const ph = 1 - (beat - Math.floor(beat));
    const pulse = this.calm ? 0.35 : ph * ph;
    g.globalCompositeOperation = 'lighter';
    // Pulse rising from the bottom edge.
    const gr = g.createLinearGradient(0, L.top + L.height, 0, L.top + L.height * 0.45);
    gr.addColorStop(0, this.colors[0]);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.05 + 0.08 * pulse;
    g.fillStyle = gr;
    g.fillRect(0, L.top, L.width, L.height);
    // Glowing divider.
    const d = g.createLinearGradient(0, 0, L.width, 0);
    if (this.fever > 0.5) RAINBOW.forEach((c, i) => d.addColorStop(i / 6, c));
    else {
      d.addColorStop(0, this.colors[0]);
      d.addColorStop(1, this.colors[1]);
    }
    g.fillStyle = d;
    g.globalAlpha = 0.2 + 0.2 * pulse;
    g.fillRect(0, L.top - 3, L.width, 7);
    g.globalAlpha = 0.95;
    g.fillRect(0, L.top - 0.75, L.width, 1.5);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  /** The line neither thumb should cross. */
  protected middle(dt: number) {
    const { g, layout: L } = this;
    const x = L.width / 2;
    g.fillStyle = '#c9d2ff';
    g.globalAlpha = 0.3;
    g.fillRect(x - 0.75, L.top, 1.5, L.height);
    if (this.crossed > 0.01) {
      const w = 3 + 9 * this.crossed;
      g.fillStyle = HUES.gold;
      g.globalAlpha = this.crossed * (this.calm ? 0.5 : 0.9);
      g.fillRect(x - w / 2, L.top, w, L.height);
      this.crossed *= Math.exp(-dt * 5);
    }
    g.globalAlpha = 1;
  }

  /** Joins the two circles of a pair, so it reads as one move for both hands. */
  protected drawLink(a: LiveNote, b: LiveNote, t: number, approach: number) {
    const { g } = this;
    const [ax, ay] = toPx(this.layout, a.n.x, a.n.y);
    const [bx, by] = toPx(this.layout, b.n.x, b.n.y);
    g.globalAlpha = 0.6 * clamp01((t - (a.n.t - approach)) / (approach * 0.35));
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  }

  protected drawNotes(game: GameLogic, t: number, beat: number, approach: number) {
    const { g } = this;
    const { notes } = game;
    const live: LiveNote[] = [];
    for (const l of notes) {
      if (l.n.t - approach > t) break;
      if (l.state === 'done' && t - l.doneAt > 0.25) continue;
      live.push(l);
    }
    // Dotted guides towards the next note help each thumb plan its path.
    for (let i = 0; i < live.length; i++) {
      const b = live[i];
      const a = b.prev;
      if (!a || b.state !== 'idle' || b.n.t - a.n.end > 1.6) continue;
      const [ax, ay] = a.n.path ? toPx(this.layout, ...a.n.path[a.n.path.length - 1]) : toPx(this.layout, a.n.x, a.n.y);
      const [bx, by] = toPx(this.layout, b.n.x, b.n.y);
      const d = Math.hypot(bx - ax, by - ay);
      const r = this.layout.noteR + 5;
      const vis = clamp01((t - (b.n.t - approach)) / (approach * 0.4));
      const from = clamp01((t - a.n.end) / Math.max(0.05, b.n.t - a.n.end));
      g.fillStyle = '#c9d2ff';
      for (let q = r; q < d - r; q += 11) {
        const u = q / d;
        if (u < from) continue;
        g.globalAlpha = 0.38 * vis;
        g.beginPath();
        g.arc(ax + (bx - ax) * u, ay + (by - ay) * u, 1.7, 0, TAU);
        g.fill();
      }
    }
    for (const l of live) if (l.twin && l.index < l.twin.index && l.state === 'idle' && l.twin.state === 'idle') this.drawLink(l, l.twin, t, approach);
    // Later notes first, so the next one to hit is always on top.
    for (let i = live.length - 1; i >= 0; i--) if (live[i].n.type === 'slider') this.drawRibbon(live[i], t, approach);
    for (let i = live.length - 1; i >= 0; i--) this.drawHead(live[i], t, beat, approach);
    for (const l of live) if (l.n.type === 'slider' && l.state === 'active') this.drawBall(game, l, t);
    g.globalAlpha = 1;
  }

  /** A track as wide as a note, with a socket at its end. */
  protected drawRibbon(l: LiveNote, t: number, approach: number) {
    const { g } = this;
    const { path, len } = this.pathOf(l.n);
    const since = t - (l.n.t - approach);
    let alpha = clamp01(since / (approach * 0.35));
    // Whole early on: its long shape is what tells it from a circle to tap.
    const grow = easeOut(clamp01(since / (approach * 0.35)));
    if (l.state === 'done') alpha = 1 - clamp01((t - l.doneAt) / 0.22);
    const missed = l.state === 'active' && !l.touched;
    const R = this.layout.noteR;
    let stroke: string | CanvasGradient = l.n.color ? HUES.pink : HUES.cyan;
    if (missed) stroke = HUES.grey;
    else if (this.fever > 0.5) {
      const a = toPx(this.layout, l.n.x, l.n.y);
      const b = toPx(this.layout, ...l.n.path![l.n.path!.length - 1]);
      const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
      RAINBOW.forEach((c, i) => gr.addColorStop(i / 6, c));
      stroke = gr;
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash([Math.max(0.01, len * 1.05 * grow), 9999]);
    const line = (col: string | CanvasGradient, width: number, al: number) => {
      g.strokeStyle = col;
      g.lineWidth = R * width;
      g.globalAlpha = alpha * al;
      g.stroke(path);
    };
    line(stroke, 2.45, 0.2);
    line(stroke, 2.08, 0.95);
    line('#fff', 1.88, 0.9);
    line('#0c1036', 1.76, 1);
    line(stroke, 1.76, l.holding ? 0.6 : 0.36);
    g.setLineDash([]);
    if (grow < 1) return;
    const [ex, ey] = toPx(this.layout, ...l.n.path![l.n.path!.length - 1]);
    g.beginPath();
    g.arc(ex, ey, R * 0.55, 0, TAU);
    g.globalAlpha = alpha * 0.6;
    g.fillStyle = '#0c1036';
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = R * 0.1;
    g.globalAlpha = alpha * 0.95;
    g.stroke();
    if (l.state !== 'done') this.flow(l.n, clamp01((t - l.n.t) / (l.n.end - l.n.t)), alpha * 0.95);
  }

  protected drawBall(game: GameLogic, l: LiveNote, t: number) {
    const { g } = this;
    const [x, y] = game.ball(l, t);
    const R = this.layout.noteR;
    const hue = l.holding ? this.hueOf(l) : HUES.grey;
    g.globalCompositeOperation = 'lighter';
    this.blob(x, y, R * (l.holding ? 2.5 : 1.5), hue, l.holding ? 0.9 : 0.5);
    g.globalCompositeOperation = 'source-over';
    this.drawKnob(l.n, (t - l.n.t) / (l.n.end - l.n.t), x, y, l.holding ? (l.n.color ? 'pink' : 'cyan') : 'grey', 1, 1);
    g.globalAlpha = l.holding ? 0.95 : 0.4;
    g.strokeStyle = l.holding ? '#fff' : hue;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, this.layout.hitR * (l.holding ? 1.22 + Math.sin(this.time * 18) * 0.03 : 1), 0, TAU);
    g.stroke();
  }

  protected drawHead(l: LiveNote, t: number, beat: number, approach: number) {
    const { g } = this;
    const { n } = l;
    // Once it is on its way, the knob is drawn where it is by now.
    if (n.type === 'slider' && l.state !== 'idle') return;
    let [x, y] = toPx(this.layout, n.x, n.y);
    const R = this.layout.noteR;
    const since = t - (n.t - approach);
    let alpha = clamp01(since / (approach * 0.3));
    let scale = 0.7 + 0.3 * easeOut(clamp01(since / (approach * 0.35)));
    if (l.state === 'done' || l.state === 'active') {
      const age = t - (l.state === 'active' ? n.t : l.doneAt);
      if (l.judge === 'miss') {
        alpha = 1 - clamp01(age / 0.22);
        y += age * 70;
      } else {
        alpha = 1 - clamp01(age / 0.14);
        scale = 1 + clamp01(age / 0.14) * 0.45;
      }
      if (alpha <= 0) return;
    }
    if (l.state === 'armed') scale = 1.1;
    const shaking = t - l.earlyAt;
    if (shaking < 0.22) x += Math.sin(shaking * 60) * 6 * (1 - shaking / 0.22);
    const hue: Hue = l.judge === 'miss' ? 'grey' : n.type === 'flick' ? 'gold' : n.color ? 'pink' : 'cyan';
    const dist = n.t - t;
    // Gentle bounce on the beat right before it should be hit.
    if (l.state === 'idle' && dist < 0.12 && dist > -0.05) scale *= 1.05;
    const s = R * 4 * scale;
    if (n.type === 'slider') this.drawKnob(n, 0, x, y, hue, scale, alpha);
    else {
      g.globalAlpha = alpha;
      g.drawImage(this.notes.get(hue)!, x - s / 2, y - s / 2, s, s);
    }
    g.fillStyle = '#fff';
    if (n.type === 'flick') this.arrow(x, y, R * scale, alpha, n.dir!, beat);
    else if (n.type === 'tap') {
      g.font = `italic 800 ${Math.round(R * 0.95 * scale)}px Kanit, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n.num), x - R * 0.04, y + R * 0.06);
    }
    if (l.state === 'idle' && dist > -0.15) {
      const u = clamp01(dist / approach);
      g.globalAlpha = alpha * (0.45 + 0.55 * (1 - u));
      g.strokeStyle = this.fever > 0.5 ? RAINBOW[l.index % 7] : HUES[hue];
      g.lineWidth = 2.4 + 2 * (1 - u);
      g.beginPath();
      g.arc(x, y, R * (1 + 2.1 * u), 0, TAU);
      g.stroke();
      if (dist < 0.06) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.globalAlpha = alpha * 0.9;
        g.stroke();
      }
    }
  }

  protected arrow(x: number, y: number, R: number, alpha: number, dir: number, beat: number) {
    const { g } = this;
    const a = this.layout.mirror ? Math.PI - dir : dir;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#fff';
    const chevron = (cx: number, w: number, al: number, lw: number) => {
      g.globalAlpha = alpha * al;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(cx - w * 0.5, -w);
      g.lineTo(cx + w * 0.5, 0);
      g.lineTo(cx - w * 0.5, w);
      g.stroke();
    };
    chevron(-R * 0.14, R * 0.36, 0.95, R * 0.17);
    chevron(R * 0.2, R * 0.36, 0.95, R * 0.17);
    // Two more chevrons sail out of the note to show the swipe.
    const ph = (beat * 2) % 1;
    g.strokeStyle = HUES.gold;
    for (const k of [0, 1]) {
      const u = (ph + k * 0.5) % 1;
      chevron(R * (1.15 + u * 0.9), R * 0.32, Math.sin(Math.PI * u) * 0.95, R * 0.13);
    }
    g.restore();
  }

  protected drawTrail(dt: number) {
    const { g, trail } = this;
    for (const p of trail) p.age += dt;
    while (trail.length && trail[0].age > 0.2) trail.shift();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (let i = 0; i < trail.length; i++) {
      const u = 1 - trail[i].age / 0.2;
      g.globalAlpha = u * 0.55;
      g.strokeStyle = this.fever > 0.5 ? RAINBOW[i % 7] : this.colors[0];
      g.lineWidth = 3 + 15 * u;
      g.beginPath();
      g.moveTo(trail[i].fx, trail[i].fy);
      g.lineTo(trail[i].x, trail[i].y);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }

  protected drawParts(dt: number) {
    const { g } = this;
    const keep: Particle[] = [];
    for (const p of this.parts) {
      p.age += dt;
      const u = p.age / p.life;
      if (u < 0) {
        keep.push(p);
        continue;
      }
      if (u >= 1) {
        if (p.k === 'coin') this.onCoin();
        if (p.k === 'orb') {
          this.onOrb(p.power ?? 1);
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * TAU;
            keep.push({ k: 'spark', x: p.tx!, y: p.ty!, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, age: 0, life: 0.25, size: 2, hue: p.hue });
          }
          if (this.ringed) keep.push({ k: 'ring', x: p.tx!, y: p.ty!, vx: 0, vy: 0, age: 0, life: 0.3, size: 16, hue: p.hue, power: 0.5 });
        }
        continue;
      }
      keep.push(p);
      g.globalCompositeOperation = p.k === 'text' || p.k === 'dust' || p.k === 'cross' || p.k === 'coin' ? 'source-over' : 'lighter';
      switch (p.k) {
        case 'spark': {
          const drag = Math.exp(-dt * 3.4);
          p.vx *= drag;
          p.vy = p.vy * drag + 260 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          g.globalAlpha = 1 - u * u;
          g.strokeStyle = p.hue;
          g.lineCap = 'round';
          g.lineWidth = p.size * (1 - u * 0.6);
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          g.stroke();
          break;
        }
        case 'dust':
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          g.globalAlpha = (1 - u) * 0.7;
          g.fillStyle = p.hue;
          g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
          break;
        case 'cross': {
          const r = p.size * (0.62 + 0.25 * Math.max(0, 1 - u * 6));
          g.globalAlpha = Math.min(1, (1 - u) * 2);
          g.lineCap = 'round';
          for (const [col, w] of [['#05061a', 0.52], [p.hue, 0.3]] as const) {
            g.strokeStyle = col;
            g.lineWidth = p.size * w;
            g.beginPath();
            for (const s of [-1, 1]) {
              g.moveTo(p.x - r, p.y - r * s);
              g.lineTo(p.x + r, p.y + r * s);
            }
            g.stroke();
          }
          break;
        }
        case 'ring':
          g.globalAlpha = (1 - u) * (p.power ?? 1);
          g.strokeStyle = p.hue;
          g.lineWidth = 7 * (1 - u) + 0.6;
          g.beginPath();
          g.arc(p.x, p.y, p.size * (1 + easeOut(u) * 1.5), 0, TAU);
          g.stroke();
          break;
        case 'flash':
          this.blob(p.x, p.y, p.size * (0.8 + u * 0.7), p.hue, (1 - u) * (p.power ?? 1));
          break;
        case 'orb':
          for (let k = 0; k < 7; k++) {
            const q = clamp01(u ** 1.5 - k * 0.035);
            const i = 1 - q;
            this.blob(i * i * p.x + 2 * i * q * p.cx! + q * q * p.tx!, i * i * p.y + 2 * i * q * p.cy! + q * q * p.ty!, p.size * (1.5 - k * 0.15), p.hue, 0.95 - k * 0.12);
          }
          break;
        case 'coin': {
          const q = u ** 1.3, i = 1 - q;
          const r = p.size * 1.1 * (u < 0.15 ? 0.5 + u / 0.3 : 1);
          const w = r * Math.max(0.15, Math.abs(Math.cos(p.age * 13)));
          g.globalAlpha = 0.8;
          g.drawImage(this.coin, i * i * p.x + 2 * i * q * p.cx! + q * q * p.tx! - w, i * i * p.y + 2 * i * q * p.cy! + q * q * p.ty! - r, w * 2, r * 2);
          break;
        }
        case 'text': {
          const c = this.words.get(p.text!)!;
          const pop = u < 0.16 ? 0.55 + (u / 0.16) * 0.63 : 1 + 0.18 * Math.max(0, 1 - (u - 0.16) / 0.14);
          const w = (c.width / this.dpr) * pop;
          const h = (c.height / this.dpr) * pop;
          g.globalAlpha = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1;
          g.drawImage(c, p.x - w / 2, p.y - h / 2 - u * 12, w, h);
          break;
        }
      }
    }
    this.parts = keep;
  }
}
