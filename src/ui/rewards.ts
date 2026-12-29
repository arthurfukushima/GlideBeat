// The show after a run: the lines of the reward come in one by one, light flies into the XP bar and coins into the purse.
// Everything has been saved before it starts, so it can be skipped or left at any time.

import { audio } from '../core/audio.ts';
import { type Growth, levelOf, type Reward, REWARDS } from '../meta/progress.ts';
import type { Loot, Point } from './loot.ts';

/** Seconds between two lines, and how long the numbers take to catch up. */
const EVERY = 0.3;
const CATCH = 0.45;
const XP = '#4fe6ff';
const PARTY = ['#4fe6ff', '#ff5fc4', '#ffc44d', '#ffffff'];

export class RewardShow {
  private readonly q: (name: string) => HTMLElement;
  private readonly lines: HTMLElement[];
  private readonly reward: Reward;
  private readonly growth: Growth;
  private readonly loot: Loot;
  private readonly onLevel: () => void;
  private readonly onEnd: () => void;
  private wait: number;
  private next = 0;
  /** What the numbers show, and what they are on their way to. */
  private readonly now: { xp: number; gold: number };
  private readonly to: { xp: number; gold: number };
  private readonly rate = { xp: 0, gold: 0 };
  private level: number;
  private linger = 0.55;
  over = false;

  /** `panel`: made by rewardPanel in screens.ts. `wait`: seconds before it starts. `onEnd` comes once, also after a skip. */
  constructor(o: { panel: HTMLElement; reward: Reward; growth: Growth; loot: Loot; wait: number; onLevel: () => void; onEnd: () => void }) {
    this.q = (name) => o.panel.querySelector<HTMLElement>(`[data-r=${name}]`)!;
    this.lines = [...o.panel.querySelectorAll<HTMLElement>('.gain')];
    this.reward = o.reward;
    this.growth = o.growth;
    this.loot = o.loot;
    this.onLevel = o.onLevel;
    this.onEnd = o.onEnd;
    this.wait = o.wait;
    this.now = { ...o.growth.before };
    this.to = { ...o.growth.before };
    this.level = o.growth.from;
    this.draw();
  }

  /** There is a new level that has not been shown yet. */
  get promises() {
    return !this.over && this.growth.to > this.growth.from;
  }

  update(dt: number) {
    if (this.over) return;
    this.wait -= dt;
    if (this.wait <= 0 && this.next < this.lines.length) {
      this.show(this.next++);
      this.wait += EVERY;
    }
    let busy = this.next < this.lines.length;
    for (const k of ['xp', 'gold'] as const) {
      const left = this.to[k] - this.now[k];
      if (left <= 0) continue;
      busy = true;
      this.now[k] = Math.min(this.to[k], this.now[k] + this.rate[k] * dt);
    }
    this.draw();
    const { level } = levelOf(this.now.xp);
    if (level > this.level) this.levelUp(level);
    if (busy || this.now.gold < this.growth.after.gold) return;
    if ((this.linger -= dt) <= 0) this.end();
  }

  /** Straight to the result. */
  skip() {
    if (this.over) return;
    this.loot.clear();
    for (const line of this.lines) line.classList.add('on');
    Object.assign(this.now, this.growth.after);
    const rose = this.level < this.growth.to;
    this.level = this.growth.to;
    this.draw();
    if (rose) {
      audio.sfx('level');
      this.onLevel();
    }
    this.end();
  }

  /** The screen has changed: nothing more may happen. */
  stop() {
    this.over = true;
    this.loot.clear();
  }

  private end() {
    this.over = true;
    this.onEnd();
  }

  private aim(k: 'xp' | 'gold', by: number) {
    this.to[k] = Math.min(this.growth.after[k], this.to[k] + by);
    this.rate[k] = Math.max(this.rate[k] * 0.6, (this.to[k] - this.now[k]) / CATCH);
  }

  private show(i: number) {
    const { xp, gold } = this.reward.lines[i], line = this.lines[i], { loot } = this;
    line.classList.add('on');
    audio.sfx('xp', { rate: 1 + i * 0.09 });
    // The first line is the one with all the enemies: it sends the most.
    const many = (n: number) => Math.min(18, Math.ceil(n / 5));
    if (xp) loot.send('orb', loot.at(line.querySelector('.x')!), this.tip(), many(xp), { hue: XP, done: this.arrival('xp', xp) });
    if (gold) loot.send('coin', loot.at(line.querySelector('.g')!), loot.at(this.q('coin')), many(gold), { done: this.arrival('gold', gold) });
  }

  /** The first to arrive sets the number going. */
  private arrival(k: 'xp' | 'gold', by: number) {
    let first = true;
    return () => {
      if (this.over) return;
      if (first) this.aim(k, by);
      first = false;
      this.bump(k === 'gold' ? 'purse' : 'bar');
      if (k === 'gold') audio.sfx('coin', { gain: 0.4, rate: 0.95 + Math.random() * 0.12 });
    };
  }

  /** Where the filled part of the bar ends. */
  private tip(): Point {
    const bar = this.q('bar'), [x, y] = this.loot.at(bar), { into, need } = levelOf(this.now.xp);
    return [x + bar.offsetWidth * (into / need - 0.5), y];
  }

  private bump(name: string) {
    const el = this.q(name);
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  private levelUp(level: number) {
    const { loot } = this, badge = loot.at(this.q('level')), first = this.level === this.growth.from;
    loot.burst(badge, 46, PARTY);
    loot.burst(loot.at(this.q('bar')), 30, [XP, '#ffffff'], 240);
    loot.ring(badge, 90, XP);
    loot.ring(badge, 150, '#ff5fc4', 0.1);
    loot.send('coin', badge, loot.at(this.q('coin')), 9, { wait: 0.15, done: this.arrival('gold', (level - this.level) * REWARDS.level) });
    this.level = level;
    this.bump('level');
    audio.sfx('level', { gain: first ? 1 : 0.6 });
    if (first) this.onLevel();
  }

  private draw() {
    const { level, into, need } = levelOf(this.now.xp + 1e-6), set = (name: string, text: string) => {
      const el = this.q(name);
      if (el.textContent !== text) el.textContent = text;
    };
    set('level', String(level));
    set('xp', `${Math.floor(into)} / ${need} XP`);
    set('gold', Math.floor(this.now.gold + 1e-6).toLocaleString('en-US'));
    this.q('fill').style.transform = `scaleX(${(into / need).toFixed(4)})`;
  }
}
