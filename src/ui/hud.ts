import type { ScoreBoard } from '../game/scoring.ts';
import { ICON } from './icons.ts';

/** In-game overlay. Only touches the DOM when a value changes. */
export class Hud {
  private readonly el: HTMLElement;
  private readonly q = new Map<string, HTMLElement>();
  private readonly last = new Map<string, string>();
  private shown = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    el.innerHTML = `
      <div class="hud-progress"><i data-k="progress"></i></div>
      <div class="hud-top">
        <div class="hud-score"><b data-k="score">0</b><span data-k="acc">100.0%</span>
          <div class="energy" data-k="energyBox">${ICON.heart}<div><i data-k="energy"></i></div></div></div>
        <button class="icon-btn" data-act="pause" aria-label="Pause">${ICON.pause}</button>
      </div>
      <div class="hud-combo" data-k="comboBox"><small>COMBO</small><b data-k="combo">0x</b></div>
      <div class="hud-fever" data-k="feverBox"><i data-k="fever"></i><span>FEVER</span></div>
      <div class="hud-banner" data-k="banner" aria-live="polite"></div>
      <div class="hud-caption" data-k="caption"></div>
      <div class="hud-count" data-k="count"></div>`;
    for (const n of el.querySelectorAll<HTMLElement>('[data-k]')) this.q.set(n.dataset.k!, n);
  }

  show(on: boolean, tutorial = false) {
    this.el.hidden = !on;
    this.el.classList.toggle('tutorial', tutorial);
    this.shown = 0;
    this.last.clear();
    for (const k of ['banner', 'caption', 'count']) this.q.get(k)!.className = `hud-${k}`;
  }

  /** Runs every overlay animation once, hidden by the loading screen, to avoid a stall mid-song. */
  warm(frame: number) {
    if (frame === 0) this.show(true);
    const box = this.q.get('comboBox')!;
    box.classList.toggle('on', frame % 12 < 9);
    box.classList.toggle('hot', frame % 8 > 3);
    this.q.get('energyBox')!.classList.toggle('low', frame % 10 > 4);
    this.q.get('feverBox')!.classList.toggle('on', frame % 6 > 2);
    this.q.get('score')!.textContent = (7 ** (frame % 8)).toLocaleString('en-US');
    this.q.get('acc')!.textContent = `${(100 - frame * 1.7).toFixed(1)}%`;
    this.q.get('combo')!.textContent = `${frame * 7}x`;
    for (const k of ['progress', 'energy', 'fever']) this.q.get(k)!.style.transform = `scaleX(${Math.min(1, frame / 36).toFixed(3)})`;
    if (frame % 5 === 0) this.replay('combo', 'bump');
    if (frame === 2) this.banner('READY?');
    if (frame === 12) this.banner('25 COMBO!');
    if (frame === 20) this.banner('FULL COMBO!', 'fever');
    if (frame === 32) this.count('3');
    if (frame === 44) {
      box.className = 'hud-combo';
      this.q.get('energyBox')!.classList.remove('low');
      this.q.get('feverBox')!.classList.remove('on');
      this.show(false);
    }
  }

  private text(k: string, v: string) {
    if (this.last.get(k) === v) return false;
    this.last.set(k, v);
    this.q.get(k)!.textContent = v;
    return true;
  }

  private bar(k: string, v: number) {
    const s = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`;
    if (this.last.get(k) === s) return;
    this.last.set(k, s);
    this.q.get(k)!.style.transform = s;
  }

  private flag(k: string, cls: string, on: boolean) {
    const key = `${k}.${cls}`;
    if (this.last.get(key) === String(on)) return;
    this.last.set(key, String(on));
    this.q.get(k)!.classList.toggle(cls, on);
  }

  private replay(k: string, cls: string) {
    const n = this.q.get(k)!;
    n.classList.remove(cls);
    void n.offsetWidth;
    n.classList.add(cls);
  }

  update(b: ScoreBoard, progress: number, feverOn: boolean) {
    this.shown += (b.score - this.shown) * 0.25;
    if (Math.abs(b.score - this.shown) < 2) this.shown = b.score;
    this.text('score', Math.round(this.shown).toLocaleString('en-US'));
    this.text('acc', `${(b.accuracy * 100).toFixed(1)}%`);
    if (this.text('combo', `${b.combo}x`) && b.combo > 0) this.replay('combo', 'bump');
    this.flag('comboBox', 'on', b.combo >= 3);
    this.flag('comboBox', 'hot', feverOn || b.combo >= 50);
    this.bar('progress', progress);
    this.bar('energy', b.energy);
    this.flag('energyBox', 'low', b.energy < 0.3);
    this.bar('fever', b.fever);
    this.flag('feverBox', 'on', feverOn);
  }

  banner(text: string, kind = '') {
    const n = this.q.get('banner')!;
    n.textContent = text;
    n.className = `hud-banner ${kind}`;
    this.replay('banner', 'go');
  }

  caption(title: string, text: string) {
    const key = title + text;
    if (this.last.get('cap') === key) return;
    this.last.set('cap', key);
    const n = this.q.get('caption')!;
    n.innerHTML = title ? `<b>${title}</b><span>${text}</span>` : '';
    n.classList.toggle('on', !!title);
  }

  count(text: string) {
    this.q.get('count')!.textContent = text;
    this.replay('count', 'go');
  }
}
