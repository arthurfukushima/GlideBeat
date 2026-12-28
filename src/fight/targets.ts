// Draws what lies over a fight: a target on every enemy, ribbons, hit effects. During play nothing else on
// screen is as bright, nothing is drawn over a target, and a miss is red and obvious.

import { toPx } from '../game/layout.ts';
import type { GameLogic, LiveNote } from '../game/logic.ts';
import { canvas, clamp01, easeOut, type Hue, HUES, Playfield, RAINBOW, TAU } from '../game/playfield.ts';
import type { Judge } from '../game/scoring.ts';

/** Behind and around everything that has to be read. */
const INK = '#05061a';
/** Which of the two main colours a note has: from the map, or in a boss battle by whose turn it is. */
const shade = (l: LiveNote) => l.hue ?? l.n.color;

export class Targets extends Playfield {
  protected override ringed = false;

  protected override makeSprites() {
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
      this.notes.set(`${hue}-knob`, this.knob(col, INK));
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
      this.word(j, stops, ink, size, j === 'miss' ? INK : stops[1], 8);
    }
  }

  protected override hueOf(l: LiveNote): string {
    if (this.fever > 0.5) return RAINBOW[(l.index + Math.floor(this.time * 4)) % RAINBOW.length];
    return l.n.type === 'flick' ? HUES.gold : shade(l) ? HUES.pink : HUES.cyan;
  }

  override popup(j: Judge, x: number, y: number) {
    // Older popups step aside so only the latest reads, on each side.
    const mid = this.w / 2;
    for (const p of this.parts) if (p.k === 'text' && (this.layout.hands === 1 || p.x < mid === x < mid)) p.age = Math.max(p.age, p.life * 0.62);
    const half = this.layout.noteR * 2.2;
    // With two hands the text also stays on its own side of the line.
    const [left, right] = this.layout.hands === 1 ? [0, this.w] : x < mid ? [0, mid] : [mid, this.w];
    this.add({ k: 'text', x: Math.max(left + half, Math.min(right - half, x)), y: Math.max(this.layout.top + 30, y - this.layout.noteR * 1.6), life: j === 'miss' ? 0.8 : 0.45, hue: '#fff', text: j });
  }

  override hit(l: LiveNote, j: Judge, x: number, y: number, o: { target: [number, number]; part: string }) {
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

  protected override orb(x: number, y: number, [tx, ty]: [number, number], hue: string, power: number) {
    this.add({ k: 'orb', x, y, tx, ty, cx: (x + tx) / 2, cy: (y + ty) / 2 - 30, life: 0.22, hue, size: 5 + 3 * power, power });
  }

  override tick(x: number, y: number, ok: boolean, l: LiveNote) {
    if (!ok) return;
    this.add({ k: 'ring', x, y, life: 0.16, hue: '#ffffff', size: this.layout.noteR * 0.7, power: 0.5 });
  }

  override draw(game: GameLogic | null, t: number, beat: number, dt: number, approach: number) {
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
  protected override middle(dt: number) {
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

  protected override drawRibbon(l: LiveNote, t: number, approach: number) {
    const { g } = this;
    const { path, len } = this.pathOf(l.n);
    const since = t - (l.n.t - approach);
    let alpha = clamp01(since / (approach * 0.35));
    const grow = easeOut(clamp01(since / (approach * 0.35)));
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
    const line = (col: string | CanvasGradient, width: number, al: number) => {
      g.strokeStyle = col;
      g.lineWidth = R * width;
      g.globalAlpha = alpha * al;
      g.stroke(path);
    };
    line(INK, 2.34, 0.7);
    line('#fff', 2.08, 1);
    line(stroke, 1.86, 1);
    line(INK, 1.42, 0.45);
    g.setLineDash([]);
    if (grow < 1) return;
    const [ex, ey] = toPx(this.layout, ...l.n.path![l.n.path!.length - 1]);
    g.beginPath();
    g.arc(ex, ey, R * 0.55, 0, TAU);
    g.fillStyle = INK;
    g.globalAlpha = alpha * 0.7;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = R * 0.13;
    g.globalAlpha = alpha;
    g.stroke();
    if (l.state !== 'done') this.flow(l.n, clamp01((t - l.n.t) / (l.n.end - l.n.t)), alpha);
  }

  protected override drawBall(game: GameLogic, l: LiveNote, t: number) {
    const [x, y] = game.ball(l, t);
    // Red as soon as nobody holds it: it can still be caught.
    this.drawKnob(l.n, (t - l.n.t) / (l.n.end - l.n.t), x, y, l.holding ? (shade(l) ? 'pink' : 'cyan') : 'red', l.holding ? 1.08 : 1.08 + Math.sin(this.time * 16) * 0.06, 1);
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

  protected override drawHead(l: LiveNote, t: number, beat: number, approach: number) {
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
    if (n.type === 'slider') this.drawKnob(n, 0, x, y, hue, scale, alpha);
    else {
      g.globalAlpha = alpha;
      g.drawImage(this.notes.get(hue)!, x - s / 2, y - s / 2, s, s);
    }
    g.fillStyle = INK;
    // Hit or missed: it only fades, and must not look like something still to touch.
    if (l.state === 'done' || l.state === 'active') return;
    if (n.type === 'flick') this.arrow(x, y, R * scale, alpha, n.dir!, beat);
    else if (n.type === 'tap') {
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

  protected override arrow(x: number, y: number, R: number, alpha: number, dir: number, beat: number) {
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
}
