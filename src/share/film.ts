// Makes the video of a replay: one picture out of the stage, the targets and a HUD of its own, 30 times a second, and
// the sound of the game. Browsers that can't record an MP4 with the usual codecs don't offer it.

import type { Session } from '../game/session.ts';
import type { ScoreBoard } from '../game/scoring.ts';
import type { Hud } from '../ui/hud.ts';
import { ICON } from '../ui/icons.ts';

/** Pixels across. The height follows from the shape of the player's window. */
const WIDTH = 720;
const FPS = 30;
/** Seconds of the card at the end. */
export const CARD = 3;
/** Megabytes to aim for. Recorders take up to a third more than they are told when there is a lot going on. */
const AIM = 22;
/** Bits per second. The picture of a short song would otherwise get more than it needs. */
const PICTURE_MOST = 3_000_000;
export const SOUND = 128_000;
/** The best codecs first: for the same size, "high" looks better than "baseline", which every phone can make. */
const TYPES = ['avc1.640028', 'avc1.4D0028', 'avc1.42E01E'].map((avc) => `video/mp4;codecs=${avc},mp4a.40.2`);
/** Where to play, on the last picture. */
const ADDRESS = 'arthurfukushima.github.io/GlideBeat';

const RANK: Record<string, string> = { SS: '#ffc44d', S: '#ffc44d', A: '#7dffb0', B: '#4fe6ff', C: '#c3a6ff', D: '#c3a6ff' };
const INK = '#05061a';
/** The drawing of an icon, in a box of 24. */
const shape = (icon: string) => new Path2D(/ d="([^"]+)"/.exec(icon)![1]);
const clamp = (x: number) => Math.min(1, Math.max(0, x));

const type = () => (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype) ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t)));
export const canFilm = () => !!type();

interface Scene {
  stage: HTMLCanvasElement;
  field: HTMLCanvasElement;
  hud: Hud;
  /** The player's window, in CSS pixels, and where the targets begin. */
  width: number;
  height: number;
  split: number;
  /** A boss battle takes place behind the targets. */
  behind: boolean;
}
/** What the last picture says about the run. */
export interface Credits { title: string; kind: string; board: ScoreBoard; lost: boolean }

export class Film {
  /** Seconds the whole video will take. */
  readonly length: number;
  private readonly el = document.createElement('canvas');
  private readonly g = this.el.getContext('2d', { alpha: false })!;
  private readonly recorder: MediaRecorder;
  private readonly picture: MediaStream;
  private readonly parts: Blob[] = [];
  private readonly done: Promise<void>;
  private readonly credits: Credits;
  private readonly heart = shape(ICON.heart);
  private readonly horns = shape(ICON.boss);
  private began = 0;
  /** When the first picture was taken, which is where the video starts. */
  private first = 0;
  private due = 0;
  private stopped = false;
  /** Since when the last picture is up, or 0. */
  private over = 0;
  /** The score on its way up, and the combo with the time it last grew. */
  private shown = 0;
  private combo = { n: 0, at: 0 };
  private veil = 1;
  private scene!: Scene;

  /** `length`: seconds of the replay. */
  constructor(o: { scene: Scene; sound: MediaStream; length: number; credits: Credits }) {
    const { width, height } = o.scene;
    this.length = o.length + CARD;
    this.credits = o.credits;
    this.el.width = WIDTH;
    // The encoder wants even numbers.
    this.el.height = Math.round((WIDTH * height) / width / 2) * 2;
    // With 0, a picture is only taken when it is asked for.
    const live = 'requestFrame' in (globalThis.CanvasCaptureMediaStreamTrack?.prototype ?? {});
    this.picture = this.el.captureStream(live ? 0 : FPS);
    this.recorder = new MediaRecorder(new MediaStream([...this.picture.getVideoTracks(), ...o.sound.getAudioTracks()]), {
      mimeType: type(), videoBitsPerSecond: Math.round(Math.min(PICTURE_MOST, (AIM * 8e6) / this.length - SOUND)), audioBitsPerSecond: SOUND,
    });
    this.recorder.ondataavailable = (e) => { if (e.data.size) this.parts.push(e.data); };
    this.done = new Promise((ok, no) => {
      this.recorder.onstop = () => ok();
      this.recorder.onerror = () => no(new Error('The recorder stopped'));
    });
    this.done.catch(() => {});
  }

  /** The recorder gave up by itself. */
  get broken() {
    return !!this.began && !this.recording && !this.stopped;
  }

  get recording() {
    return this.recorder.state === 'recording';
  }

  /** Seconds so far. */
  get time() {
    return this.began ? (performance.now() - this.began) / 1000 : 0;
  }

  start() {
    this.began = this.due = performance.now();
    this.recorder.start();
  }

  /** The run is over: from now on the last picture. */
  end() {
    this.over = performance.now();
  }

  /** Where a moment is in the video, in seconds. */
  at(perf: number) {
    return (perf - this.first) / 1000;
  }

  /** What was recorded. The recorder writes it in pieces, which not every app can play: see mp4.ts. */
  async finish() {
    this.stopped = true;
    this.recorder.stop();
    await this.done;
    this.close();
    return new Blob(this.parts, { type: 'video/mp4' });
  }

  close() {
    if (this.recording) this.recorder.stop();
    for (const track of this.picture.getTracks()) track.stop();
    // Safari holds on to the memory of a canvas for a while.
    this.el.width = this.el.height = 0;
  }

  // ---------------------------------------------------------------- pictures

  /** Call it right after the stage was drawn: a moment later its canvas is empty. */
  frame(s: Session, scene: Scene) {
    const now = performance.now();
    // Screens draw more often than that, and never exactly on time.
    if (!this.recording || now < this.due - 4) return;
    this.due = Math.max(this.due + 1000 / FPS, now - 1000 / FPS);
    this.scene = scene;
    const { g, el } = this, { width, height } = scene;
    // A window that has changed since the start gets dark edges.
    const k = Math.min(el.width / width, el.height / height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = INK;
    g.fillRect(0, 0, el.width, el.height);
    g.setTransform(k, 0, 0, k, (el.width - width * k) / 2, (el.height - height * k) / 2);
    const { stage, field } = scene;
    g.drawImage(stage, 0, 0, width, parseFloat(stage.style.height));
    if (this.over) this.card(now);
    else {
      if (s.duel) this.dim(s.state === 'play');
      g.drawImage(field, 0, 0, width, height);
      this.info(s, now);
      this.shout(now, s);
    }
    (this.picture.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack).requestFrame?.();
    // The browser takes it once all of this is done.
    if (!this.first) queueMicrotask(() => { this.first = performance.now(); });
  }

  /** The same as #veil in styles.css. */
  private dim(on: boolean) {
    const { g } = this, { width, height, split, behind } = this.scene;
    this.veil += on ? 1 - this.veil : -Math.min(this.veil, 1 / FPS / 0.4);
    if (!this.veil) return;
    const from = split / height, down = g.createLinearGradient(0, 0, 0, height);
    const stops: [number, string][] = behind ? [[from - 0.1, '#080a2000'], [from + 0.08, '#080a2094'], [1, '#080a209c']]
      : [[from - 0.06, '#080a2000'], [from - 0.015, '#080a2099'], [from + 0.02, '#080a20ee'], [from + 0.06, '#080a20'], [1, '#060717']];
    for (const [at, colour] of stops) down.addColorStop(clamp(at), colour);
    g.globalAlpha = this.veil;
    g.fillStyle = down;
    g.fillRect(0, 0, width, height);
    g.globalAlpha = 1;
  }

  private text(words: string, x: number, y: number, size: number, o: { colour?: string | CanvasGradient; ink?: string; align?: CanvasTextAlign; most?: number; light?: boolean; edge?: number } = {}) {
    const { g } = this, font = (px: number) => (o.light ? `600 ${px}px Kanit, sans-serif` : `italic 800 ${px}px Kanit, sans-serif`);
    g.font = font(size);
    // A long title gets smaller.
    const wide = o.most ? g.measureText(words).width / o.most : 0;
    if (wide > 1) g.font = font(size / wide);
    g.textAlign = o.align ?? 'left';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    g.lineWidth = size * (o.edge ?? 0.18);
    g.strokeStyle = o.ink ?? `${INK}b0`;
    g.strokeText(words, x, y);
    g.fillStyle = o.colour ?? '#eef0ff';
    g.fillText(words, x, y);
  }

  private bar(x: number, y: number, w: number, h: number, share: number, colour: string | CanvasGradient, right = false) {
    const { g } = this, full = w * clamp(share);
    const pill = (at: number, wide: number, fill: string | CanvasGradient) => {
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(at, y, wide, h, h / 2);
      g.fill();
    };
    pill(x, w, `${INK}c0`);
    g.strokeStyle = '#ffffff50';
    g.lineWidth = 1.2;
    g.stroke();
    if (full > 0.5) pill(right ? x + w - full : x, full, colour);
  }

  private icon(path: Path2D, x: number, y: number, size: number, colour: string) {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.scale(size / 24, size / 24);
    g.fillStyle = colour;
    g.fill(path);
    g.restore();
  }

  /** Score, health, combo and the name of the song, about where the game has them. */
  private info(s: Session, now: number) {
    const { g } = this, { width, split, behind } = this.scene, { board } = s.logic, fight = s.mode !== 'dance';
    const shadow = g.createLinearGradient(0, 0, 0, 100);
    shadow.addColorStop(0, `${INK}b8`);
    shadow.addColorStop(1, `${INK}00`);
    g.fillStyle = shadow;
    g.fillRect(0, 0, width, 100);

    const line = g.createLinearGradient(0, 0, width, 0);
    line.addColorStop(0, '#4fe6ff');
    line.addColorStop(1, '#ff5fc4');
    g.fillStyle = '#ffffff1f';
    g.fillRect(0, 0, width, 4);
    g.fillStyle = line;
    g.fillRect(0, 0, width * s.progress, 4);

    const wide = Math.min(width * 0.46, 200), left = 39, right = width - 14;
    const fever = g.createLinearGradient(fight ? left : 14, 0, fight ? left + wide : right, 0);
    (s.feverOn ? ['#ff5f7e', '#ffb14d', '#f7ff6a', '#5dffa0', '#4fd8ff', '#a978ff', '#ff6fd0'] : ['#ffc44d', '#ff7a5c', '#ff5fc4']).forEach((c, i, all) => fever.addColorStop(i / (all.length - 1), c));
    const health = board.hp < 0.3 ? '#ff8a5c' : '#7dffb0';
    this.shown += (board.score - this.shown) * 0.45;
    if (Math.abs(board.score - this.shown) < 2) this.shown = board.score;
    const score = Math.round(this.shown).toLocaleString('en-US'), top = fight ? 62 : 34;
    if (fight) {
      this.icon(this.heart, 12, 11, 22, health);
      this.bar(left, 14, wide, 13, board.hp, health);
      this.bar(left, 31, wide, 6, board.fever, fever);
    } else {
      this.icon(this.heart, 12, 60, 17, health);
      this.bar(34, 65, 86, 7, board.hp, health);
      this.bar(14, split + 8, width - 28, 7, board.fever, fever);
    }
    this.text(score, 14, top, 27);
    this.text(`${(board.accuracy * 100).toFixed(1)}%`, 14, top + 19, 15, { colour: '#cfd5ff', light: true });
    this.text('GLIDEBEAT', right, 24, 15, { colour: line, align: 'right' });
    this.text(this.credits.title, right, fight ? 50 : 44, 17, { align: 'right', most: width - 160 });
    if (s.duel) {
      const long = Math.min(width * 0.4, 170);
      this.bar(right - long - 27, 66, long, 13, s.duel.hp, s.duel.hp < 0.25 ? '#ff4d5e' : '#ff8a3c', true);
      this.icon(this.horns, right - 22, 61, 22, '#ff8a3c');
    }

    const { combo } = this;
    if (board.combo !== combo.n) Object.assign(combo, { n: board.combo, at: now });
    // The ending of a boss battle belongs to the two of them.
    if (combo.n < 3 || (s.duel && s.state !== 'play')) return;
    const hot = s.feverOn || combo.n >= 50, look = { colour: hot ? '#fff0c4' : '#d9f7ff', ink: hot ? '#7a1550' : '#11306e', edge: 0.24 };
    const beside = !!s.duel && behind, u = (now - combo.at) / 160, size = 32 * (1 + (u < 1 ? 0.24 * Math.sin(Math.PI * u) : 0));
    const at = beside ? 14 : width / 2, align = beside ? 'left' : 'center', y = beside ? 132 : s.duel ? split + 26 : fight ? split - 3 : split - 18;
    if (s.duel && !beside) return this.text(`COMBO ${combo.n}x`, at, y, 24, { ...look, align });
    this.text('COMBO', at, y - 28, 15, { ...look, align });
    this.text(`${combo.n}x`, at, y, size, { ...look, align });
  }

  /** The big words, with the same movement as .hud-banner. */
  private shout(now: number, s: Session) {
    const { g } = this, { text, kind, at } = this.scene.hud.said, { width, split } = this.scene, u = (now - at) / 1150;
    if (u >= 1 || !text) return;
    const hot = kind.includes('fever'), ko = kind.includes('ko');
    const size = ko ? 84 : s.duel ? (hot ? 42 : 36) : hot ? 62 : 46, y = ko ? split * 0.3 + 90 : s.duel ? 130 : split * 0.42 + size;
    const grow = u < 0.16 ? 2 - u / 0.16 : u < 0.72 ? 1 + (0.04 * (u - 0.16)) / 0.56 : 1.04 + (0.08 * (u - 0.72)) / 0.28;
    g.save();
    g.globalAlpha = clamp(u < 0.16 ? u / 0.16 : (1 - u) / 0.28);
    g.translate(width / 2, y - size * 0.35);
    g.scale(grow, grow);
    this.text(text, 0, size * 0.35, size, { align: 'center', most: width - 44, colour: hot ? '#ffe9a8' : '#fff', ink: hot ? '#7a1550' : '#11306e', edge: 0.2 });
    g.restore();
  }

  /** The last picture: how it went, and where to do better. */
  private card(now: number) {
    const { g, credits: { title, kind, board, lost } } = this, { width, height } = this.scene, mid = width / 2, h = (share: number) => height * share;
    const shade = g.createLinearGradient(0, 0, 0, height);
    // As behind the results: #shade in styles.css.
    for (const [at, c] of [[0, '#070926b0'], [0.17, '#05040f00'], [0.34, '#05040f00'], [0.56, '#070926d9'], [0.72, '#070926f2']] as const) shade.addColorStop(at, c);
    g.fillStyle = shade;
    g.fillRect(0, 0, width, height);
    const u = clamp((now - this.over) / 350), centre = { align: 'center', most: width - 40 } as const;
    g.globalAlpha = u;
    this.text(title, mid, h(0.575), 30, centre);
    this.text(kind + (lost ? ' · Boss wins' : board.fullCombo ? ' · Full combo' : ''), mid, h(0.575) + 24, 16, { ...centre, light: true, colour: '#cfd5ff' });

    // Rank and score side by side, in the middle together.
    const score = board.score.toLocaleString('en-US'), y = h(0.72);
    g.font = 'italic 800 74px Kanit, sans-serif';
    const first = g.measureText(board.rank).width + 16;
    g.font = 'italic 800 50px Kanit, sans-serif';
    const x = mid - (first + g.measureText(score).width) / 2;
    this.text(board.rank, x, y, 74, { colour: RANK[board.rank], ink: '#2a0f5c', edge: 0.12 });
    this.text(score, x + first, y - 6, 50);
    this.text(`${(board.accuracy * 100).toFixed(1)}% accuracy · ${board.maxCombo}x max combo`, mid, y + 28, 16, { ...centre, light: true });

    const pill = { w: Math.min(width - 60, 270), h: 54, y: h(0.83) }, colours = g.createLinearGradient(-pill.w / 2, 0, pill.w / 2, 0);
    [['#63f0ff', 0], ['#a9b8ff', 0.45], ['#ff86d3', 1]].forEach(([c, at]) => colours.addColorStop(at as number, c as string));
    g.save();
    g.translate(mid, pill.y + pill.h / 2);
    const pop = 1 + 0.12 * Math.sin(Math.PI * clamp((now - this.over) / 300)) * (1 - u * 0.5);
    g.scale(pop, pop);
    g.fillStyle = colours;
    g.beginPath();
    g.roundRect(-pill.w / 2, -pill.h / 2, pill.w, pill.h, 17);
    g.fill();
    this.text('Beat my score', 0, 9, 27, { align: 'center', colour: '#170a35', edge: 0, ink: '#0000' });
    g.restore();
    this.text(ADDRESS, mid, pill.y + pill.h + 30, 18, { ...centre, light: true });
    g.globalAlpha = 1;
  }
}
