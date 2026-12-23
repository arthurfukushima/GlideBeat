import * as THREE from 'three';
import { DEFAULT_STYLE, type Eyes, type Skin, worn } from './wardrobe.ts';

export type Mood = 'smile' | 'joy' | 'cool' | 'wink' | 'wow' | 'worried' | 'sad' | 'star';

const S = 512;
const LINER = '#230c3c';

/** Face drawn on a small canvas and wrapped on the front of the head. */
export class Face {
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private key = '';
  private skin: Skin = worn(DEFAULT_STYLE, 'skin');
  private eyes: Eyes = worn(DEFAULT_STYLE, 'eyes');
  private brow = worn(DEFAULT_STYLE, 'hairColor').brow;

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw('smile', false, 0);
  }

  /** Takes effect on the next draw. */
  setColors(skin: Skin, eyes: Eyes, brow: string) {
    if (skin === this.skin && eyes === this.eyes && brow === this.brow) return;
    this.skin = skin;
    this.eyes = eyes;
    this.brow = brow;
    this.key = '';
  }

  draw(mood: Mood, blink: boolean, look: number) {
    const q = Math.round(look * 4) / 4;
    const key = `${mood}${blink}${q}`;
    if (key === this.key) return;
    this.key = key;
    const { g } = this;
    g.clearRect(0, 0, S, S);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Blush, swept up along the cheekbones.
    for (const s of [-1, 1]) {
      g.save();
      g.translate(256 + s * 146, 304);
      g.rotate(s * -0.45);
      g.scale(1.5, 0.8);
      const b = g.createRadialGradient(0, 0, 2, 0, 0, 40);
      b.addColorStop(0, `rgba(${this.skin.blush},.36)`);
      b.addColorStop(1, `rgba(${this.skin.blush},0)`);
      g.fillStyle = b;
      g.fillRect(-42, -42, 84, 84);
      g.restore();
    }

    const closed = blink || mood === 'joy';
    this.eye(158, mood, closed || false, q, -1);
    this.eye(354, mood, closed || mood === 'wink', q, 1);

    // Brows: full near the nose, arched, tapering out.
    g.fillStyle = this.brow;
    const lift = mood === 'wow' || mood === 'star' ? -16 : mood === 'cool' ? 6 : 0;
    const tilt = mood === 'worried' || mood === 'sad' ? -20 : mood === 'cool' ? 14 : -4;
    for (const s of [-1, 1]) {
      const cx = 256 + s * 104;
      const [y0, y1, y2] = [158 + lift + tilt, 136 + lift + tilt * 0.1, 152 + lift - tilt * 0.5];
      g.beginPath();
      g.moveTo(cx - s * 44, y0 - 7);
      g.quadraticCurveTo(cx + s * 12, y1 - 10, cx + s * 52, y2);
      g.quadraticCurveTo(cx + s * 12, y1 + 6, cx - s * 42, y0 + 8);
      g.closePath();
      g.fill();
    }

    // Nose.
    g.strokeStyle = this.skin.line;
    g.globalAlpha = 0.6;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(252, 306);
    g.quadraticCurveTo(258, 312, 264, 306);
    g.stroke();
    g.globalAlpha = 1;

    g.save();
    g.translate(256, 374);
    g.scale(1.24, 1.16);
    g.translate(-256, -366);
    this.mouth(mood);
    g.restore();
    this.texture.needsUpdate = true;
  }

  private eye(x: number, mood: Mood, closed: boolean, lookX: number, side: number) {
    const { g } = this;
    const y = 232;
    this.shadow(x, y, side);
    g.strokeStyle = g.fillStyle = LINER;
    if (closed) {
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(x - 46, y + 10);
      g.quadraticCurveTo(x, y - 30, x + 46, y + 10);
      g.stroke();
      this.wing(x + side * 42, y + 6, side);
      return;
    }
    const w = 52;
    const h = mood === 'cool' ? 36 : mood === 'wow' || mood === 'star' ? 56 : 47;
    // Almond shape: the outer corner sits higher than the inner one.
    const outer = [x + side * w, y - 8] as const;
    const inner = [x - side * w, y + 12] as const;
    const upper = () => g.bezierCurveTo(x - side * w * 0.62, y - h * 1.12, x + side * w * 0.5, y - h * 1.38, ...outer);
    g.save();
    g.beginPath();
    g.moveTo(...inner);
    upper();
    g.bezierCurveTo(x + side * w * 0.72, y + h * 0.98, x - side * w * 0.4, y + h * 1.12, ...inner);
    g.fillStyle = '#fff';
    g.fill();
    g.clip();
    const ix = x + lookX * 12 - side * 2;
    const iris = g.createLinearGradient(0, y - 50, 0, y + 50);
    this.eyes.iris.forEach((c, i) => iris.addColorStop(i / 2, c));
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(ix, y, 35, 45, 0, 0, Math.PI * 2);
    g.fill();
    if (mood === 'star') {
      g.fillStyle = '#fff6b0';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 12 : 28;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        g.lineTo(ix + Math.cos(a) * r, y + 4 + Math.sin(a) * r);
      }
      g.fill();
    } else {
      g.fillStyle = '#1d0a3d';
      g.beginPath();
      g.ellipse(ix, y, 14, 20, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(ix + 12, y - 15, 9, 11, 0, 0, Math.PI * 2);
      g.ellipse(ix - 12, y + 19, 5, 6, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Shade cast by the upper lid.
    g.fillStyle = 'rgba(42,16,72,.24)';
    g.fillRect(x - w, y - h * 1.2, w * 2, h * (mood === 'cool' ? 0.72 : 0.42));
    g.restore();
    // Lash line, winged liner and a thin lower line.
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(...inner);
    upper();
    g.stroke();
    this.wing(outer[0], outer[1], side);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(...outer);
    g.quadraticCurveTo(x + side * w * 0.66, y + h * 0.62, x + side * w * 0.1, y + h * 0.8);
    g.stroke();
  }

  private wing(x: number, y: number, side: number) {
    const { g } = this;
    g.fillStyle = LINER;
    g.beginPath();
    g.moveTo(x - side * 14, y - 9);
    g.quadraticCurveTo(x + side * 12, y - 10, x + side * 31, y - 28);
    g.quadraticCurveTo(x + side * 20, y + 2, x - side * 4, y + 8);
    g.closePath();
    g.fill();
  }

  /** Eyeshadow in the darkest iris colour. */
  private shadow(x: number, y: number, side: number) {
    const { g } = this;
    g.save();
    g.translate(x + side * 14, y - 22);
    g.scale(1.45, 1);
    const s = g.createRadialGradient(0, 0, 8, 0, 0, 48);
    s.addColorStop(0, this.eyes.iris[1]);
    s.addColorStop(1, `${this.eyes.iris[1]}00`);
    g.globalAlpha = 0.42;
    g.fillStyle = s;
    g.fillRect(-50, -50, 100, 100);
    g.restore();
  }

  /** Closed lips. `tilt` raises the outer corner on one side for a smirk. */
  private lips(w: number, curve: number, tilt = 0) {
    const { g } = this;
    const y = 368;
    const [lx, ly, rx, ry] = [256 - w, y - curve + tilt, 256 + w, y - curve - tilt];
    g.fillStyle = this.skin.lip;
    g.beginPath();
    g.moveTo(lx, ly);
    g.quadraticCurveTo(256 - w * 0.5, y - 11, 256 - 9, y - 13);
    g.quadraticCurveTo(256, y - 8, 256 + 9, y - 13);
    g.quadraticCurveTo(256 + w * 0.5, y - 11, rx, ry);
    g.quadraticCurveTo(256 + w * 0.45, y + 21, 256, y + 21);
    g.quadraticCurveTo(256 - w * 0.45, y + 21, lx, ly);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.4)';
    g.beginPath();
    g.ellipse(256 + 5, y + 11, 10, 3.4, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(70,8,34,.7)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(lx, ly);
    g.quadraticCurveTo(256, y + 7, rx, ry);
    g.stroke();
  }

  private mouth(mood: Mood) {
    const { g } = this;
    const y = 366;
    g.strokeStyle = this.skin.lip;
    g.lineWidth = 13;
    const open = (w: number, h: number) => {
      g.beginPath();
      g.moveTo(256 - w, y - 8);
      g.quadraticCurveTo(256, y + 2, 256 + w, y - 8);
      g.quadraticCurveTo(256 + w * 0.7, y + h, 256, y + h);
      g.quadraticCurveTo(256 - w * 0.7, y + h, 256 - w, y - 8);
      g.closePath();
      g.fillStyle = '#7d1836';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#fff';
      g.fillRect(256 - w, y - 12, w * 2, 14);
      g.fillStyle = '#ff7d9c';
      g.beginPath();
      g.ellipse(256, y + h, w * 0.55, h * 0.45, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.stroke();
    };
    g.beginPath();
    switch (mood) {
      case 'joy': case 'star': open(46, 46); break;
      case 'wink': open(34, 30); break;
      case 'wow':
        g.ellipse(256, y + 8, 18, 24, 0, 0, Math.PI * 2);
        g.fillStyle = '#7d1836';
        g.fill();
        g.stroke();
        break;
      case 'cool':
        this.lips(33, 6, 5);
        break;
      case 'worried':
        g.moveTo(222, y + 8);
        g.quadraticCurveTo(239, y - 12, 256, y + 6);
        g.quadraticCurveTo(273, y + 22, 290, y + 2);
        g.stroke();
        break;
      case 'sad':
        this.lips(28, -9);
        break;
      default:
        this.lips(36, 9);
    }
  }
}
