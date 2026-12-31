import type { Mode } from '../core/store.ts';
import type { ScoreBoard } from '../game/scoring.ts';
import { ICON } from './icons.ts';

/** In-game overlay. Only touches the DOM when a value changes. */
export class Hud {
  private readonly el: HTMLElement;
  private readonly q = new Map<string, HTMLElement>();
  private readonly last = new Map<string, string>();
  private shown = 0;
  /** Where the coins fly to. Measured when it may have moved. */
  private spot: [number, number] | null = null;
  /** The last banner and when it came, for a video. */
  said = { text: '', kind: '', at: -Infinity };

  constructor(el: HTMLElement) {
    this.el = el;
    el.innerHTML = `
      <div class="hud-progress"><i data-k="progress"></i></div>
      <div class="hud-top">
        <div class="hud-left">
          <div class="hp" data-k="hpBox" role="img" aria-label="Health">${ICON.heart}<div><i class="lost" data-k="hpLost"></i><i data-k="hp"></i></div></div>
          <div class="hud-score"><b data-k="score">0</b><span><em data-k="acc">100.0%</em><em class="kos" aria-label="Enemies beaten">${ICON.fist}<i data-k="kos">0</i></em><em class="coins" data-k="purse" aria-label="Gold">${ICON.coin}<i data-k="coins">0</i></em></span>
            <div class="energy" data-k="energyBox">${ICON.heart}<div><i data-k="energy"></i></div></div></div>
        </div>
        <button class="hud-skip" data-act="quit">Skip</button>
        <button class="icon-btn" data-act="pause" aria-label="Pause">${ICON.pause}</button>
      </div>
      <div class="hp boss-hp" data-k="bossBox" role="img" aria-label="Health of the boss"><div><i class="lost" data-k="bossLost"></i><i data-k="boss"></i></div>${ICON.boss}</div>
      <div class="hud-hurt" data-k="hurt"></div>
      <div class="hud-combo" data-k="comboBox"><small>COMBO</small><b data-k="combo">0x</b></div>
      <div class="hud-fever" data-k="feverBox"><i data-k="fever"></i><span>FEVER</span></div>
      <div class="hud-banner" data-k="banner" aria-live="polite"></div>
      <div class="hud-caption" data-k="caption"></div>
      <div class="hud-count" data-k="count"></div>`;
    for (const n of el.querySelectorAll<HTMLElement>('[data-k]')) this.q.set(n.dataset.k!, n);
  }

  show(on: boolean, tutorial = false, mode: Mode = 'dance') {
    this.el.hidden = !on;
    this.el.classList.toggle('tutorial', tutorial);
    this.el.classList.toggle('fight', mode !== 'dance');
    this.el.classList.toggle('boss', mode === 'boss');
    this.el.classList.remove('done');
    this.shown = 0;
    this.said = { text: '', kind: '', at: -Infinity };
    this.last.clear();
    this.spot = null;
    for (const k of ['banner', 'caption', 'count', 'hurt']) this.q.get(k)!.className = `hud-${k}`;
  }

  /** The fight is over: what is about the targets goes. */
  close() {
    this.el.classList.add('done');
    this.caption('', '');
  }

  /** Runs every overlay animation once, hidden by the loading screen, to avoid a stall mid-song. */
  warm(frame: number) {
    if (frame === 0) this.show(true, false, 'boss');
    this.el.classList.toggle('fight', frame % 3 > 0);
    const box = this.q.get('comboBox')!;
    box.classList.toggle('on', frame % 12 < 9);
    box.classList.toggle('hot', frame % 8 > 3);
    for (const k of ['hpBox', 'energyBox']) this.q.get(k)!.classList.toggle('low', frame % 10 > 4);
    this.q.get('feverBox')!.classList.toggle('on', frame % 6 > 2);
    this.q.get('score')!.textContent = (7 ** (frame % 8)).toLocaleString('en-US');
    this.q.get('acc')!.textContent = `${(100 - frame * 1.7).toFixed(1)}%`;
    this.q.get('combo')!.textContent = `${frame * 7}x`;
    this.q.get('coins')!.textContent = String(frame * 7);
    if (frame % 4 === 0) this.clink();
    for (const k of ['progress', 'energy', 'hp', 'hpLost', 'boss', 'bossLost', 'fever']) this.q.get(k)!.style.transform = `scaleX(${Math.min(1, frame / 36).toFixed(3)})`;
    if (frame % 5 === 0) this.replay('combo', 'bump');
    if (frame === 2) this.banner('READY?');
    if (frame === 6) this.hurt(false);
    if (frame === 12) this.banner('25 COMBO!');
    if (frame === 20) this.banner('FULL COMBO!', 'fever');
    if (frame === 32) this.count('3');
    if (frame === 44) {
      box.className = 'hud-combo';
      for (const k of ['hpBox', 'energyBox']) this.q.get(k)!.classList.remove('low');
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

  /** The middle of the coin next to the counter, in CSS pixels of the game. */
  get purse(): [number, number] {
    if (!this.spot) {
      const box = this.el.getBoundingClientRect(), coin = this.q.get('purse')!.firstElementChild!.getBoundingClientRect();
      this.spot = [coin.left + coin.width / 2 - box.left, coin.top + coin.height / 2 - box.top];
    }
    return this.spot;
  }

  /** A coin has arrived. */
  clink() {
    this.replay('purse', 'bump');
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

  /** `bossHp` is the health of the boss, if there is one. `flying`: coins that have not arrived yet. */
  update(b: ScoreBoard, progress: number, feverOn: boolean, bossHp?: number, flying = 0) {
    this.shown += (b.score - this.shown) * 0.25;
    if (Math.abs(b.score - this.shown) < 2) this.shown = b.score;
    this.text('score', Math.round(this.shown).toLocaleString('en-US'));
    const acc = `${(b.accuracy * 100).toFixed(1)}%`, kos = String(b.kos);
    // Other digits, another width: the coin next to them moves.
    if (acc.length !== this.last.get('acc')?.length || kos.length !== this.last.get('kos')?.length) this.spot = null;
    this.text('acc', acc);
    if (this.text('combo', `${b.combo}x`) && b.combo > 0) this.replay('combo', 'bump');
    this.flag('comboBox', 'on', b.combo >= 3);
    this.flag('comboBox', 'hot', feverOn || b.combo >= 50);
    this.bar('progress', progress);
    this.bar('hp', b.hp);
    // The same length, but it follows late: the difference is the damage just taken.
    this.bar('hpLost', b.hp);
    this.bar('energy', b.hp);
    for (const k of ['hpBox', 'energyBox']) this.flag(k, 'low', b.hp < 0.3);
    this.text('kos', kos);
    this.text('coins', String(b.coins - flying));
    if (bossHp !== undefined) {
      this.bar('boss', bossHp);
      this.bar('bossLost', bossHp);
      this.flag('bossBox', 'low', bossHp < 0.25);
    }
    this.bar('fever', b.fever);
    this.flag('feverBox', 'on', feverOn);
  }

  /** Red flash at the edges of the stage when a blow gets through. */
  hurt(calm: boolean) {
    this.q.get('hurt')!.classList.toggle('calm', calm);
    this.replay('hurt', 'go');
    this.replay('hpBox', 'hit');
  }

  banner(text: string, kind = '') {
    this.said = { text, kind, at: performance.now() };
    const n = this.q.get('banner')!;
    n.textContent = text;
    n.className = `hud-banner ${kind}`;
    this.replay('banner', 'go');
  }

  caption(title: string, text: string, kind = '') {
    const key = title + text;
    if (this.last.get('cap') === key) return;
    this.last.set('cap', key);
    const n = this.q.get('caption')!;
    n.innerHTML = title ? `<b>${title}</b><span>${text}</span>` : '';
    n.className = `hud-caption ${title ? 'on' : ''} ${kind}`;
  }

  count(text: string) {
    this.q.get('count')!.textContent = text;
    this.replay('count', 'go');
  }
}
