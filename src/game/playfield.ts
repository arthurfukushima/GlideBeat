// Draws what lies over the fight: a target on every enemy, ribbons, hit effects.

import type { ChartNote } from '../charts/types.ts';
import { type Layout, toPx } from './layout.ts';
import type { GameLogic, LiveNote } from './logic.ts';
import type { Judge } from './scoring.ts';

const TAU = Math.PI * 2;
const HUES = { cyan: '#4fe6ff', pink: '#ff5fc4', gold: '#ffc44d', red: '#ff3352' } as const;
/** Behind and around everything that has to be read. */
const INK = '#05061a';
type Hue = keyof typeof HUES;
/** Which of the two main colours a note has: from the map, or in a boss battle by whose turn it is. */
const shade = (l: LiveNote) => l.hue ?? l.n.color;
const RAINBOW = ['#ff5f7e', '#ffb14d', '#f7ff6a', '#5dffa0', '#4fd8ff', '#a978ff', '#ff6fd0'];
export const JUDGE_TEXT: Record<Judge, string> = { perfect: 'PERFECT!', great: 'GREAT!', good: 'GOOD', miss: 'MISS' };

interface Particle {
  k: 'spark' | 'ring' | 'text' | 'orb' | 'cross';
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; size: number;
  hue: string;
  text?: Judge;
  tx?: number; ty?: number; cx?: number; cy?: number;
  sprite?: HTMLCanvasElement;
  power?: number;
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export class Playfield {
  readonly el: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  layout!: Layout;
  private dpr = 1;
  private w = 0;
  private hgt = 0;
  private readonly notes = new Map<string, HTMLCanvasElement>();
  private readonly glows = new Map<string, HTMLCanvasElement>();
  private readonly words = new Map<Judge, HTMLCanvasElement>();
  private parts: Particle[] = [];
  private readonly paths = new WeakMap<ChartNote, { key: string; path: Path2D; len: number }>();
  /** Pieces of the glowing line behind each finger. */
  private readonly trail: { x: number; y: number; fx: number; fy: number; age: number }[] = [];
  private readonly fingers = new Map<number, [number, number]>();
  /** Fades after a thumb strays over the middle line. */
  private crossed = 0;
  private shake = 0;
  private time = 0;
  colors: [string, string] = [HUES.cyan, HUES.pink];
  fever = 0;
  calm = false;
  /** Called when an energy orb reaches the fighter. */
  onOrb: (power: number) => void = () => {};

  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.g = el.getContext('2d')!;
  }

  resize(w: number, h: number, layout: Layout) {
    this.layout = layout;
    this.w = w;
    this.hgt = h;
    this.dpr = Math.min(2, devicePixelRatio || 1);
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
    this.draw(game, t, t * 2, 1 / 60, 1.2);
  }

  // ---------------------------------------------------------------- prepared images

  private makeSprites() {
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
      // A dark surround cuts it out of whatever is behind it.
      const dark = g.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.7);
      dark.addColorStop(0, `${INK}e6`);
      dark.addColorStop(0.35, `${INK}99`);
      dark.addColorStop(1, `${INK}00`);
      g.fillStyle = dark;
      g.fillRect(-s / 2, -s / 2, s, s);
      // Solid and bright: nothing else on screen looks like this.
      const body = g.createRadialGradient(0, -r * 0.3, r * 0.1, 0, 0, r);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(0.45, col);
      body.addColorStop(1, col);
      g.fillStyle = body;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = r * 0.13;
      g.beginPath();
      g.arc(0, 0, r * 0.94, 0, TAU);
      g.stroke();
      this.notes.set(hue, c);
    }

    const texts: [Judge, string[], string][] = [
      ['perfect', ['#fff3b8', '#ffb347', '#ff5f9e'], '#7a1550'],
      ['great', ['#e8fbff', '#6fe9ff', '#4f8bff'], '#12276b'],
      ['good', ['#f0ffe6', '#9dff8a', '#3fc98a'], '#0d4a3a'],
      ['miss', ['#ffffff', '#ff8a9c', '#ff3352'], '#4a0014'],
    ];
    for (const [j, stops, ink] of texts) {
      // A hit is easy to feel. A miss has to be told.
      const size = Math.round(this.layout.noteR * (j === 'miss' ? 1.05 : 0.6));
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
      g.shadowColor = j === 'miss' ? INK : stops[1];
      g.shadowBlur = 8 * dpr;
      g.lineWidth = size * 0.24;
      g.strokeStyle = ink;
      g.strokeText(JUDGE_TEXT[j], x, y);
      g.shadowBlur = 0;
      g.fillStyle = fill;
      g.fillText(JUDGE_TEXT[j], x, y);
      this.words.set(j, c);
    }
  }

  /** Soft round glow in any colour, cached. */
  private glow(col: string) {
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

  private blob(x: number, y: number, size: number, col: string, alpha: number) {
    if (alpha <= 0) return;
    this.g.globalAlpha = Math.min(1, alpha);
    this.g.drawImage(this.glow(col), x - size, y - size, size * 2, size * 2);
  }

  // ---------------------------------------------------------------- effects

  private add(p: Partial<Particle> & Pick<Particle, 'k' | 'x' | 'y' | 'life' | 'hue'>) {
    if (this.parts.length > 320) this.parts.splice(0, 40);
    this.parts.push({ vx: 0, vy: 0, age: 0, size: 6, ...p });
  }

  private hueOf(l: LiveNote): string {
    if (this.fever > 0.5) return RAINBOW[(l.index + Math.floor(this.time * 4)) % RAINBOW.length];
    return l.n.type === 'flick' ? HUES.gold : shade(l) ? HUES.pink : HUES.cyan;
  }

  popup(j: Judge, x: number, y: number) {
    // Older popups step aside so only the latest reads, on each side.
    const mid = this.w / 2;
    for (const p of this.parts) if (p.k === 'text' && (this.layout.hands === 1 || p.x < mid === x < mid)) p.age = Math.max(p.age, p.life * 0.62);
    const half = this.layout.noteR * 2.2;
    // With two hands the text also stays on its own side of the line.
    const [left, right] = this.layout.hands === 1 ? [0, this.w] : x < mid ? [0, mid] : [mid, this.w];
    this.add({ k: 'text', x: Math.max(left + half, Math.min(right - half, x)), y: Math.max(this.layout.top + 30, y - this.layout.noteR * 1.6), life: j === 'miss' ? 0.8 : 0.45, hue: '#fff', text: j });
  }

  hit(l: LiveNote, j: Judge, x: number, y: number, o: { target: [number, number]; part: string }) {
    const hue = this.hueOf(l);
    this.popup(j, x, y);
    if (j === 'miss') {
      this.shake = this.calm ? 0 : 0.5;
      this.add({ k: 'cross', x, y, life: 0.6, hue: HUES.red, size: this.layout.noteR });
      return;
    }
    const power = j === 'perfect' ? 1 : j === 'great' ? 0.7 : 0.4;
    const r = this.layout.noteR;
    // Short and tight, so it is never taken for the ring that closes on a target.
    this.add({ k: 'ring', x, y, life: 0.16, hue: '#ffffff', size: r * 0.8, power });
    // Few sparks: the blow itself is right here to see.
    const n = Math.round((this.calm ? 3 : 7) * power) + 2;
    const base = l.n.type === 'flick' && l.n.dir !== undefined ? (this.layout.mirror ? Math.PI - l.n.dir : l.n.dir) : null;
    for (let i = 0; i < n; i++) {
      const a = base !== null && i % 3 ? base + (Math.random() - 0.5) * 0.9 : Math.random() * TAU;
      const v = 130 + Math.random() * 330 * power + (base !== null && i % 3 ? 180 : 0);
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.35, hue: i % 4 ? hue : '#ffffff', size: 2 + Math.random() * 2.4 });
    }
    if (o.part !== 'head') this.orb(x, y, o.target, hue, power);
  }

  private orb(x: number, y: number, [tx, ty]: [number, number], hue: string, power: number) {
    this.add({ k: 'orb', x, y, tx, ty, cx: (x + tx) / 2, cy: (y + ty) / 2 - 30, life: 0.22, hue, size: 5 + 3 * power, power });
  }

  tick(x: number, y: number, ok: boolean, l: LiveNote) {
    if (!ok) return;
    this.add({ k: 'ring', x, y, life: 0.16, hue: '#ffffff', size: this.layout.noteR * 0.7, power: 0.5 });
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

  private pathOf(n: ChartNote) {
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

  draw(game: GameLogic | null, t: number, beat: number, dt: number, approach: number) {
    const { g, layout: L } = this;
    this.time += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.w, this.hgt);
    if (game) {
      if (L.hands === 2) this.middle(dt);
      this.drawTrail(dt);
      // Effects lie under the targets, so nothing ever hides one.
      this.drawParts(dt);
      g.globalCompositeOperation = 'source-over';
      g.save();
      if (this.shake > 0.01) {
        g.translate(Math.sin(this.time * 70) * this.shake * 5, 0);
        this.shake *= Math.exp(-dt * 11);
      }
      this.drawNotes(game, t, beat, approach);
      g.restore();
    } else this.drawParts(dt);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** The line neither thumb should cross. */
  private middle(dt: number) {
    const { g, layout: L } = this;
    const x = L.width / 2;
    const line = g.createLinearGradient(0, L.top, 0, L.top + L.height * 0.2);
    line.addColorStop(0, '#c9d2ff00');
    line.addColorStop(1, '#c9d2ff');
    g.fillStyle = line;
    g.globalAlpha = 0.4;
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
  private drawLink(a: LiveNote, b: LiveNote, t: number, approach: number) {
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

  private drawNotes(game: GameLogic, t: number, beat: number, approach: number) {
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

  private drawRibbon(l: LiveNote, t: number, approach: number) {
    const { g } = this;
    const { path, len } = this.pathOf(l.n);
    const since = t - (l.n.t - approach);
    let alpha = clamp01(since / (approach * 0.35));
    const grow = easeOut(clamp01(since / (approach * 0.55)));
    if (l.state === 'done') alpha = 1 - clamp01((t - l.doneAt) / 0.22);
    const missed = l.state === 'active' && !l.touched;
    const R = this.layout.noteR;
    alpha *= 0.7 + 0.3 * this.turnOf(l, t);
    let stroke: string | CanvasGradient = shade(l) ? HUES.pink : HUES.cyan;
    if (missed || (l.state === 'active' && !l.holding)) stroke = HUES.red;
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
    g.strokeStyle = INK;
    g.globalAlpha = alpha * 0.75;
    g.lineWidth = R * 1.25;
    g.stroke(path);
    g.strokeStyle = '#fff';
    g.globalAlpha = alpha * 0.9;
    g.lineWidth = R * 0.9;
    g.stroke(path);
    g.strokeStyle = stroke;
    g.globalAlpha = alpha;
    g.lineWidth = R * 0.7;
    g.stroke(path);
    if (grow >= 1) {
      g.setLineDash([1, 12]);
      g.lineDashOffset = -this.time * 40;
      g.strokeStyle = INK;
      g.globalAlpha = alpha * 0.85;
      g.lineWidth = 3.4;
      g.stroke(path);
      g.lineDashOffset = 0;
      // End marker.
      const [ex, ey] = toPx(this.layout, ...l.n.path![l.n.path!.length - 1]);
      g.setLineDash([]);
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(ex, ey, R * 0.3, 0, TAU);
      g.fill();
    }
    g.setLineDash([]);
  }

  private drawBall(game: GameLogic, l: LiveNote, t: number) {
    const { g } = this;
    const [x, y] = game.ball(l, t);
    const R = this.layout.noteR;
    // Red as soon as nobody holds it: it can still be caught.
    const s = R * 4 * (l.holding ? 0.9 : 1 + Math.sin(this.time * 16) * 0.06);
    g.globalAlpha = 1;
    g.drawImage(this.notes.get(l.holding ? (shade(l) ? 'pink' : 'cyan') : 'red')!, x - s / 2, y - s / 2, s, s);
    // Wide enough to show around a thumb.
    this.halo(x, y, this.layout.hitR * (l.holding ? 1.22 + Math.sin(this.time * 18) * 0.03 : 1), l.holding ? '#fff' : HUES.red, 3, 1);
  }

  /** A ring with dark edges, readable on any background. */
  private halo(x: number, y: number, r: number, col: string, width: number, alpha: number) {
    const { g } = this;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.strokeStyle = INK;
    g.globalAlpha = alpha * 0.7;
    g.lineWidth = width + 4;
    g.stroke();
    g.strokeStyle = col;
    g.globalAlpha = alpha;
    g.lineWidth = width;
    g.stroke();
  }

  /** 1 when it is this note's turn, for its thumb. Later notes wait at 0, but always light up in time. */
  private turnOf(l: LiveNote, t: number) {
    const near = clamp01(1 - (l.n.t - t - 0.3) / 0.3);
    if (l.prev && l.prev.state !== 'done') return near;
    return Math.max(near, l.prev ? clamp01((t - l.prev.doneAt) / 0.12) : 1);
  }

  private drawHead(l: LiveNote, t: number, beat: number, approach: number) {
    const { g } = this;
    const { n } = l;
    let [x, y] = toPx(this.layout, n.x, n.y);
    const R = this.layout.noteR;
    const since = t - (n.t - approach);
    let alpha = clamp01(since / (approach * 0.3));
    let scale = 0.7 + 0.3 * easeOut(clamp01(since / (approach * 0.35)));
    if (l.state === 'done' || l.state === 'active') {
      const age = t - (l.state === 'active' ? n.t : l.doneAt);
      if (l.judge === 'miss') {
        alpha = 1 - clamp01((l.state === 'active' ? age - 0.15 : age) / 0.25);
      } else {
        alpha = 0.8 * (1 - clamp01(age / 0.1));
        scale = 1 + clamp01(age / 0.1) * 0.3;
      }
      if (alpha <= 0) return;
    }
    if (l.state === 'armed') scale = 1.1;
    const shaking = t - l.earlyAt;
    if (shaking < 0.22) x += Math.sin(shaking * 60) * 6 * (1 - shaking / 0.22);
    const turn = this.turnOf(l, t);
    // The next one stands out; the ones after it are smaller and wait in the shade.
    scale *= 0.8 + 0.3 * turn;
    alpha *= 0.74 + 0.26 * turn;
    const hue: Hue = l.judge === 'miss' ? 'red' : n.type === 'flick' ? 'gold' : shade(l) ? 'pink' : 'cyan';
    const dist = n.t - t;
    // Gentle bounce on the beat right before it should be hit.
    if (l.state === 'idle' && dist < 0.12 && dist > -0.05) scale *= 1.05;
    const s = R * 4 * scale;
    g.globalAlpha = alpha;
    g.drawImage(this.notes.get(hue)!, x - s / 2, y - s / 2, s, s);
    g.fillStyle = INK;
    // Hit or missed: it only fades, and must not look like something still to touch.
    if (l.state === 'done' || l.state === 'active') return;
    if (n.type === 'flick') this.arrow(x, y, R * scale, alpha, n.dir!, beat);
    else {
      g.font = `italic 800 ${Math.round(R * 1.1 * scale)}px Kanit, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n.num), x - R * 0.04, y + R * 0.06);
    }
    if (l.state === 'idle' && dist > -0.15) {
      const u = clamp01(dist / approach);
      this.halo(x, y, R * (scale + 2 * u), dist < 0.08 ? '#fff' : HUES[hue], 3 + 2.5 * turn, alpha * (0.35 + 0.65 * turn));
    }
  }

  private arrow(x: number, y: number, R: number, alpha: number, dir: number, beat: number) {
    const { g } = this;
    const a = this.layout.mirror ? Math.PI - dir : dir;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    const chevron = (cx: number, w: number, al: number, lw: number) => {
      g.globalAlpha = alpha * al;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(cx - w * 0.5, -w);
      g.lineTo(cx + w * 0.5, 0);
      g.lineTo(cx - w * 0.5, w);
      g.stroke();
    };
    chevron(-R * 0.2, R * 0.4, 1, R * 0.21);
    chevron(R * 0.22, R * 0.4, 1, R * 0.21);
    // Two more chevrons sail out of the note to show the swipe.
    const ph = (beat * 2) % 1;
    for (const k of [0, 1]) {
      const u = (ph + k * 0.5) % 1;
      for (const [col, w] of [[INK, 0.34], [HUES.gold, 0.18]] as const) {
        g.strokeStyle = col;
        chevron(R * (1.3 + u * 0.9), R * 0.36, Math.sin(Math.PI * u), R * w);
      }
    }
    g.restore();
  }

  private drawTrail(dt: number) {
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

  private drawParts(dt: number) {
    const { g } = this;
    const keep: Particle[] = [];
    for (const p of this.parts) {
      p.age += dt;
      const u = p.age / p.life;
      if (u >= 1) {
        if (p.k === 'orb') {
          this.onOrb(p.power ?? 1);
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * TAU;
            keep.push({ k: 'spark', x: p.tx!, y: p.ty!, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, age: 0, life: 0.25, size: 2, hue: p.hue });
          }
        }
        continue;
      }
      keep.push(p);
      g.globalCompositeOperation = p.k === 'text' || p.k === 'cross' ? 'source-over' : 'lighter';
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
        case 'cross': {
          const r = p.size * (0.62 + 0.25 * Math.max(0, 1 - u * 6));
          g.globalAlpha = Math.min(1, (1 - u) * 2);
          g.lineCap = 'round';
          for (const [col, w] of [[INK, 0.52], [p.hue, 0.3]] as const) {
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
        case 'orb':
          for (let k = 0; k < 7; k++) {
            const q = clamp01(u ** 1.5 - k * 0.035);
            const i = 1 - q;
            this.blob(i * i * p.x + 2 * i * q * p.cx! + q * q * p.tx!, i * i * p.y + 2 * i * q * p.cy! + q * q * p.ty!, p.size * (1.5 - k * 0.15), p.hue, 0.95 - k * 0.12);
          }
          break;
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
