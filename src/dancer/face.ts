import * as THREE from 'three';

export type Mood = 'smile' | 'joy' | 'cool' | 'wink' | 'wow' | 'worried' | 'sad' | 'star';

const S = 512;

/** Face drawn on a small canvas and wrapped on the front of the head. */
export class Face {
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private key = '';

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw('smile', false, 0);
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

    // Cheeks.
    for (const x of [118, 394]) {
      const b = g.createRadialGradient(x, 318, 4, x, 318, 46);
      b.addColorStop(0, 'rgba(255,96,140,.55)');
      b.addColorStop(1, 'rgba(255,96,140,0)');
      g.fillStyle = b;
      g.fillRect(x - 50, 268, 100, 100);
    }

    const closed = blink || mood === 'joy';
    this.eye(158, mood, closed || false, q, -1);
    this.eye(354, mood, closed || mood === 'wink', q, 1);

    // Brows.
    g.strokeStyle = '#5a2390';
    g.lineWidth = 12;
    const lift = mood === 'wow' || mood === 'star' ? -16 : mood === 'cool' ? 6 : 0;
    const tilt = mood === 'worried' || mood === 'sad' ? -20 : mood === 'cool' ? 14 : -4;
    for (const s of [-1, 1]) {
      const cx = 256 + s * 100;
      g.beginPath();
      g.moveTo(cx - s * 34, 150 + lift + tilt);
      g.quadraticCurveTo(cx, 134 + lift + tilt * 0.2, cx + s * 40, 152 + lift - tilt * 0.4);
      g.stroke();
    }

    // Nose.
    g.strokeStyle = 'rgba(190,84,92,.75)';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(252, 306);
    g.quadraticCurveTo(258, 312, 264, 306);
    g.stroke();

    this.mouth(mood);
    this.texture.needsUpdate = true;
  }

  private eye(x: number, mood: Mood, closed: boolean, lookX: number, side: number) {
    const { g } = this;
    const y = 232;
    g.strokeStyle = '#2a1048';
    if (closed) {
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(x - 44, y + 10);
      g.quadraticCurveTo(x, y - 36, x + 44, y + 10);
      g.stroke();
      return;
    }
    const w = mood === 'wow' ? 52 : 49;
    const h = mood === 'cool' ? 45 : mood === 'wow' || mood === 'star' ? 66 : 60;
    g.save();
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.clip();
    const ix = x + lookX * 12 - side * 2;
    const iris = g.createLinearGradient(0, y - 50, 0, y + 50);
    iris.addColorStop(0, '#3b1480');
    iris.addColorStop(0.5, '#8a3df0');
    iris.addColorStop(1, '#ff8af0');
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(ix, y + 4, 38, 52, 0, 0, Math.PI * 2);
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
      g.ellipse(ix, y + 4, 15, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(ix + 13, y - 17, 11, 14, 0, 0, Math.PI * 2);
      g.ellipse(ix - 13, y + 24, 6, 7, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (mood === 'cool') {
      g.fillStyle = 'rgba(42,16,72,.28)';
      g.fillRect(x - w, y - h, w * 2, 16);
    }
    g.restore();
    // Upper lash line with a flick at the outer corner.
    g.lineWidth = 14;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(x + side * (w - 5), y - h * 0.36);
    g.lineTo(x + side * (w + 15), y - h * 0.62);
    g.stroke();
  }

  private mouth(mood: Mood) {
    const { g } = this;
    const y = 366;
    g.strokeStyle = '#a02c50';
    g.lineWidth = 10;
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
        g.moveTo(228, y + 4);
        g.quadraticCurveTo(262, y + 16, 290, y - 8);
        g.stroke();
        break;
      case 'worried':
        g.moveTo(222, y + 8);
        g.quadraticCurveTo(239, y - 12, 256, y + 6);
        g.quadraticCurveTo(273, y + 22, 290, y + 2);
        g.stroke();
        break;
      case 'sad':
        g.moveTo(226, y + 16);
        g.quadraticCurveTo(256, y - 14, 286, y + 16);
        g.stroke();
        break;
      default:
        g.moveTo(220, y - 6);
        g.quadraticCurveTo(256, y + 26, 292, y - 6);
        g.stroke();
    }
  }
}
