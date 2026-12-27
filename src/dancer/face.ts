import * as THREE from 'three';
import { HAIR_COLOURS, type HairColour } from './wardrobe.ts';

export type Mood = 'smile' | 'joy' | 'cool' | 'wink' | 'wow' | 'worried' | 'sad' | 'star';

const S = 1024;
/** The part of the model sheet's front view that the canvas covers. Everything below is drawn in sheet pixels. */
const VIEW = { x: 280, y: 295, w: 140, h: 145 };
const MID = 350;
const PEN = '#41241b';
const LID = '#44291f';
const MOUTH = '#a34f45';
const TONGUE = '#e98f84';
const EYE = 35, EYE_ROW = 363.6;
const TAU = Math.PI * 2;
type P = [number, number];

/** The sheet's face, drawn on a canvas that lies on the front of the head. */
export class Face {
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private key = '';
  private side = 0;
  /** They have the colour of her hair. */
  brows: HairColour['brow'] = HAIR_COLOURS[0].brow;

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    // Uploaded premultiplied and decoded in the shader, so soft edges don't pick up grey from empty pixels.
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.premultiplyAlpha = true;
    this.texture.anisotropy = 4;
    this.texture.flipY = false;
    this.draw('smile', false, 0);
  }

  /** `look` turns the eyes sideways, from -1 to 1. `side` is 1 in profile, 0 from the front and up to 3/4:
   *  the sheet draws a slimmer iris and a longer smile there. */
  draw(mood: Mood, blink: boolean, look: number, side = 0) {
    const q = Math.round(look * 4) / 4;
    this.side = Math.round(side * 3) / 3;
    const key = `${mood}${blink}${q},${this.side}${this.brows}`;
    if (key === this.key) return;
    this.key = key;
    const { g } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, S, S);
    g.setTransform(S / VIEW.w, 0, 0, S / VIEW.h, (-VIEW.x * S) / VIEW.w, (-VIEW.y * S) / VIEW.h);
    g.lineCap = g.lineJoin = 'round';

    this.shadow();
    for (const s of [-1, 1]) this.blush(s, mood === 'joy' || mood === 'star' ? 1.35 : 1);
    this.nose();
    const closed = blink || mood === 'joy';
    for (const s of [-1, 1]) {
      if (closed || (mood === 'wink' && s > 0)) this.closedEye(s, mood !== 'joy' && mood !== 'wink');
      else this.eye(s, mood, q);
      this.brow(s, mood);
    }
    this.mouth(mood);
    this.texture.needsUpdate = true;
  }

  private line(points: P[], width: number, color: string) {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    this.path(points);
    g.stroke();
  }

  /** Smooth path through points. */
  private path(p: P[], start = true) {
    const { g } = this;
    if (start) g.moveTo(...p[0]);
    else g.lineTo(...p[0]);
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
      g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
  }

  /** What the fringe casts on the forehead. */
  private shadow() {
    const { g } = this;
    // Fades out down the forehead, so it still looks right when the fringe shifts against it.
    const soft = g.createLinearGradient(0, 288, 0, 342);
    soft.addColorStop(0, 'rgba(238,182,160,.55)');
    soft.addColorStop(0.45, 'rgba(238,182,160,.2)');
    soft.addColorStop(1, 'rgba(238,182,160,0)');
    g.fillStyle = soft;
    g.fillRect(VIEW.x, VIEW.y, VIEW.w, 60);
  }

  private blush(s: number, k: number) {
    const { g } = this;
    const x = MID + s * 41;
    const b = g.createRadialGradient(0, 0, 1, 0, 0, 16);
    b.addColorStop(0, `rgba(246,178,152,${0.46 * k})`);
    b.addColorStop(0.55, `rgba(246,178,152,${0.24 * k})`);
    b.addColorStop(1, 'rgba(246,178,152,0)');
    g.save();
    g.translate(x, 389);
    g.scale(1, 0.68);
    g.fillStyle = b;
    g.fillRect(-16, -16, 32, 32);
    g.restore();
    for (let i = 0; i < 4; i++) this.line([[x - 9 + i * 4.4, 390.4], [x - 6.6 + i * 4.4, 387.6], [x - 4.6 + i * 4.4, 384.8]], 0.75, 'rgba(224,140,116,.72)');
  }

  private nose() {
    const { g } = this;
    const b = g.createRadialGradient(MID + 1.6, 383.4, 0.5, MID + 1.6, 383.4, 6);
    b.addColorStop(0, 'rgba(240,170,146,.4)');
    b.addColorStop(1, 'rgba(240,170,146,0)');
    g.fillStyle = b;
    g.fillRect(MID - 6, 376, 16, 16);
    this.line([[MID + 0.1, 386.3], [MID - 0.4, 387.8], [MID + 0.2, 389.4]], 0.95, '#7a4636');
  }

  private brow(s: number, mood: Mood) {
    const lift = mood === 'wow' || mood === 'star' ? -4.5 : mood === 'joy' ? -2.5 : mood === 'cool' ? 2.4 : 0;
    // Positive tilt lowers the inner end.
    const tilt = mood === 'worried' || mood === 'sad' ? -4.5 : mood === 'cool' ? 2.6 : 0;
    const at = (d: number, dy: number): P => [MID + s * d, 326.4 + lift + dy];
    const top = [at(21.6, 1 + tilt), at(27, -1.2 + tilt * 0.6), at(35, -2 + tilt * 0.1), at(43, -0.6 - tilt * 0.3), at(50, 2.4 - tilt * 0.5)];
    const low = [at(50, 2.4 - tilt * 0.5), at(42, 0.9 - tilt * 0.3), at(34, 0.3 + tilt * 0.1), at(27, 1.2 + tilt * 0.6), at(21.6, 3 + tilt)];
    const { g, brows: [hairs, below, above] } = this;
    g.fillStyle = hairs;
    g.beginPath();
    this.path(top);
    this.path(low, false);
    g.closePath();
    g.fill();
    this.line(low, 0.6, below);
    this.line([low[4], top[0]], 0.6, below);
    this.line(top, 0.9, above);
  }

  /** Traced from the sheet's close-up. d counts outwards from the middle of the iris, y downwards. */
  private eye(s: number, mood: Mood, look: number) {
    const { g } = this;
    const cx = MID + s * EYE;
    const wide = mood === 'wow' || mood === 'star' ? 1.1 : 1;
    // A lowered lid makes the cool look.
    const low = mood === 'cool' ? 5.4 : mood === 'sad' ? 2.4 : mood === 'worried' ? 1 : 0;
    const at = (d: number, y: number): P => [cx + s * d, EYE_ROW + (y < 0 ? y * wide + low * Math.min(1, -y / 14) : y * (mood === 'cool' ? 0.9 : wide))];
    const all = (...p: P[]) => p.map(([d, y]) => at(d, y));
    const lidLow = all([-13, -7.3], [-8.9, -11.6], [-5.1, -14.1], [0.3, -15.1], [6.2, -13.5], [12.2, -9.5], [15.9, -4], [17.2, 0.4], [16.3, 4.2], [14.9, 7.8]);
    const lidTop = all([14.9, 7.8], [17.6, 3.2], [20, -1.6], [18.9, -5.7], [16.5, -10.4], [10, -16.8], [1.9, -19.5], [-3.5, -19.1], [-8.9, -16.2], [-11.6, -12.6], [-13, -7.3]);
    const white = all([14.9, 7.8], [12.9, 10.8], [10.2, 13], [6, 14.3], [0, 14.9], [-5, 14], [-8.8, 10.6], [-11, 5.6], [-12.4, 0], [-13, -7.3]);
    g.save();
    g.beginPath();
    this.path(lidLow);
    this.path(white, false);
    g.closePath();
    g.fillStyle = '#fffefb';
    g.fill();
    g.clip();
    // Shade under the lid, deeper towards the outer corner.
    g.fillStyle = '#dad7d8';
    g.beginPath();
    this.path(lidLow);
    this.path(all([15.2, 3], [13.6, -2], [8.6, -8.2], [0.3, -11.8], [-6.4, -9.6], [-11.6, -4.8]), false);
    g.closePath();
    g.fill();

    // Iris: light below, dark above, the dark coming down at both sides of the pupil.
    const ix = cx + look * 4 - s * this.side * 2.4, iy = EYE_ROW + 0.2;
    const rx = 9.4 - this.side * 3.4, ry = 13.7;
    const whole = () => { g.beginPath(); g.ellipse(ix, iy, rx, ry, 0, 0, TAU); };
    g.save();
    whole();
    g.clip();
    const light = g.createLinearGradient(0, iy - 1, 0, iy + ry);
    light.addColorStop(0, '#8e6353');
    light.addColorStop(0.55, '#b0866f');
    light.addColorStop(1, '#cba488');
    g.fillStyle = light;
    g.fillRect(ix - rx, iy - ry, rx * 2, ry * 2);
    const dark = g.createLinearGradient(0, iy - ry, 0, iy + 4);
    dark.addColorStop(0, '#43322c');
    dark.addColorStop(0.5, '#574037');
    dark.addColorStop(1, '#6b4a3e');
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(ix - rx - 1, iy - ry - 1);
    g.lineTo(ix + rx + 1, iy - ry - 1);
    g.lineTo(ix + rx + 1, iy + 4.4);
    g.quadraticCurveTo(ix + 6.6, iy + 2.4, ix + 3, iy - 0.6);
    g.lineTo(ix - 3, iy - 0.6);
    g.quadraticCurveTo(ix - 6.6, iy + 2, ix - rx - 1, iy + 4);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(96,60,48,.75)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(ix, iy, rx - 1.7, ry - 1.7, 0, Math.PI * 0.62, Math.PI * 0.86);
    g.stroke();
    g.beginPath();
    g.ellipse(ix, iy, rx - 1.7, ry - 1.7, 0, Math.PI * 0.14, Math.PI * 0.3);
    g.stroke();
    g.restore();
    if (mood === 'star') {
      g.fillStyle = '#ffe9a6';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 3.4 : 7.8;
        const a = (i / 10) * TAU - Math.PI / 2;
        g.lineTo(ix + Math.cos(a) * r, iy + 1 + Math.sin(a) * r);
      }
      g.fill();
    } else {
      g.fillStyle = '#3a2822';
      g.beginPath();
      g.ellipse(ix + 0.4, iy + 0.9, rx * 0.355, 5, 0, 0, TAU);
      g.fill();
    }
    whole();
    g.strokeStyle = '#35211b';
    g.lineWidth = 1.25;
    g.stroke();
    // The light comes from the same side in both eyes.
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(ix - rx * 0.44, iy - 7, rx * 0.255, 2.55, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,244,234,.55)';
    g.beginPath();
    g.ellipse(ix + rx * 0.52, iy + 7.4, rx * 0.135, 0.8, -0.7, 0, TAU);
    g.fill();
    g.restore();

    g.fillStyle = LID;
    g.beginPath();
    this.path(lidLow);
    this.path(lidTop, false);
    g.closePath();
    g.fill();
    // Short lashes: one that curls at the outer corner, a hint of two more, and loose hairs at the inner end.
    if (this.side < 0.5) {
      g.beginPath();
      this.path(all([15.6, -10.8], [17.4, -11.2], [19.4, -12.1]));
      this.path(all([19.4, -12.1], [18.4, -9.8], [16.6, -8.6]), false);
      g.fill();
      this.line(all([19, -4.8], [20.4, -5.5]), 0.8, LID);
    }
    this.line(all([9.4, -17], [11.2, -19]), 0.8, LID);
    this.line(all([-8, -16], [-11.6, -13.6]), 0.8, LID);
    this.line(all([-10.8, -12.4], [-13.2, -9.4]), 0.9, LID);
    // Crease over the inner half.
    this.line(all([2.2, -21.6], [-2.4, -22.2], [-6.8, -20.9]), 0.75, '#80503f');
    this.line(all([-6.8, -20.9], [-10.4, -18.6], [-12.6, -16.8]), 0.95, '#6b4032');
  }

  /** `down` is a blink; otherwise the eye smiles. */
  private closedEye(s: number, down: boolean) {
    const X = (d: number) => MID + s * (EYE + d);
    const b = down ? 7 : -8;
    const y = down ? 366 : 368;
    this.line([[X(-14), y], [X(-6), y + b * 0.8], [X(4), y + b * 0.95], [X(13), y + b * 0.35], [X(17.5), y - (down ? 1.5 : -1)]], 2.5, LID);
    for (const [d, dy] of down ? [[11, 3.6], [15.6, 0.6]] : [[12, -3.4], [16.4, -0.6]]) this.line([[X(d), y + dy], [X(d + 3), y + dy + (down ? 1.8 : -1.4)]], 1.1, LID);
    if (down) this.line([[X(-11), 353], [X(0), 351], [X(11), 353.6]], 0.8, '#a87c68');
  }

  private mouth(mood: Mood) {
    const { g } = this;
    const y = 407, w = 16.4 + this.side * 16.6;
    const open = (w: number, h: number) => {
      const lips = () => {
        g.beginPath();
        this.path([[MID - w, y - 2.4], [MID - w * 0.5, y - 0.6], [MID, y], [MID + w * 0.5, y - 0.6], [MID + w, y - 2.4]]);
        this.path([[MID + w, y - 2.4], [MID + w * 0.72, y + h * 0.66], [MID, y + h], [MID - w * 0.72, y + h * 0.66], [MID - w, y - 2.4]], false);
        g.closePath();
      };
      lips();
      g.fillStyle = MOUTH;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = TONGUE;
      g.beginPath();
      g.ellipse(MID, y + h * 1.02, w * 0.66, h * 0.48, 0, 0, TAU);
      g.fill();
      g.restore();
      lips();
      g.strokeStyle = PEN;
      g.lineWidth = 1.3;
      g.stroke();
    };
    switch (mood) {
      case 'joy': case 'star': open(13.5, 12.5); break;
      case 'wink': open(10.5, 8.5); break;
      case 'wow':
        g.beginPath();
        g.ellipse(MID, y + 2.6, 4.4, 5.8, 0, 0, TAU);
        g.fillStyle = MOUTH;
        g.fill();
        g.strokeStyle = PEN;
        g.lineWidth = 1.3;
        g.stroke();
        break;
      case 'cool': this.line([[MID - 9, y + 1.6], [MID, y + 2.8], [MID + 8, y + 0.6], [MID + 13, y - 3.2]], 1.4, PEN); break;
      case 'worried': this.line([[MID - 9, y + 3], [MID - 4.6, y - 0.6], [MID, y + 2.4], [MID + 4.6, y + 4], [MID + 9, y + 0.6]], 1.4, PEN); break;
      case 'sad': this.line([[MID - 9, y + 4.6], [MID, y + 0.8], [MID + 9, y + 4.6]], 1.4, PEN); break;
      default:
        for (const s of [-1, 1]) this.line([[MID + s * 1.6, y + 3.1], [MID + s * w * 0.55, y + 2], [MID + s * w, y - 1.2]], 1.05, '#5a362a');
        this.line([[MID - 3, y + 3.1], [MID + 3, y + 3.1]], 0.7, '#a5786a');
        for (const s of [-1, 1]) this.line([[MID + s * (w + 0.2), y - 1.4], [MID + s * (w - 3), y + 0.3 - this.side * 0.8]], 1.4 - this.side * 0.4, '#4a2c22');
    }
  }
}
