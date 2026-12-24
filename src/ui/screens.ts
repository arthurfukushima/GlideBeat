import { DIFFICULTIES, type Difficulty, type Hands } from '../charts/types.ts';
import { bestKey, type Mode, save } from '../core/store.ts';
import { isUnlocked, type Item, type Slot, WARDROBE } from '../dancer/wardrobe.ts';
import type { ScoreBoard } from '../game/scoring.ts';
import { SONGS, type SongDef } from '../songs/index.ts';
import { badge, cover, ICON } from './icons.ts';

const NAMES: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export const splashScreen = () => `
  <section class="screen title">
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    <button class="splash" data-act="enter"><span>Tap to start</span></button>
  </section>`;

export const titleScreen = (hands: Hands) => `
  <section class="screen title">
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    <p class="tag">${hands === 2 ? 'Two thumbs' : 'One thumb'}. Every beat is a blow.</p>
    <div class="stack">
      <button class="btn main" data-act="play-menu">Play</button>
      <button class="btn" data-act="style">${ICON.style} Style your fighter</button>
      <div class="row">
        <button class="btn" data-act="tutorial">${ICON.help} How to play</button>
        <button class="btn" data-act="settings">${ICON.settings} Settings</button>
      </div>
    </div>
  </section>`;

/** Tabs of the style screen. `close` moves the camera to the head. */
export const STYLE_TABS = [
  { id: 'hair', name: 'Hair', close: true, slots: [['hair', 'Hairstyle'], ['hairColor', 'Hair colour']] },
  { id: 'face', name: 'Face', close: true, slots: [['skin', 'Skin tone'], ['eyes', 'Eye colour']] },
  { id: 'top', name: 'Top', close: false, slots: [['top', 'Top'], ['topColor', 'Top colour']] },
  { id: 'bottom', name: 'Bottoms', close: false, slots: [['bottom', 'Bottoms'], ['bottomColor', 'Bottoms colour']] },
  { id: 'shoes', name: 'Shoes', close: false, slots: [['shoes', 'Shoes']] },
  { id: 'extras', name: 'Extras', close: true, slots: [['headwear', 'Headwear'], ['headwearColor', 'Headwear colour'], ['glasses', 'Glasses']] },
] satisfies { id: string; name: string; close: boolean; slots: [Slot, string][] }[];

/** Equal diagonal bands, one per colour. */
const bands = (c: string[]) => `linear-gradient(135deg, ${c.map((x, i) => `${x} ${(i / c.length) * 100}% ${((i + 1) / c.length) * 100}%`).join(', ')})`;

function rack(slot: Slot, label: string) {
  const items = (WARDROBE[slot] as Item[]).map((x) => {
    const on = save.style[slot] === x.id;
    const data = `data-act="wear" data-slot="${slot}" data-id="${x.id}" aria-pressed="${on}" ${isUnlocked(slot, x.id) ? '' : 'disabled'}`;
    return x.swatch
      ? `<button class="swatch ${on ? 'on' : ''}" ${data} aria-label="${x.name}" title="${x.name}" style="--c:${bands(x.swatch)}"></button>`
      : `<button class="chip ${on ? 'on' : ''}" ${data}>${x.name}</button>`;
  }).join('');
  return `<div class="rack" role="group" aria-label="${label}">${items}</div>`;
}

export function styleSheet(tab: string) {
  const now = STYLE_TABS.find((t) => t.id === tab)!;
  const tabs = STYLE_TABS.map((t) => `<button class="${t === now ? 'on' : ''}" data-act="style-tab" data-tab="${t.id}" aria-pressed="${t === now}">${t.name}</button>`).join('');
  return `<div class="racks">${now.slots.map(([slot, label]) => rack(slot as Slot, label)).join('')}</div><div class="tabs" role="group" aria-label="What to change">${tabs}</div>`;
}

export const styleScreen = (tab: string) => `
  <section class="screen style">
    <header><button class="icon-btn" data-act="close-style" aria-label="Back">${ICON.back}</button><h2>Style</h2><span class="icon-btn blank"></span></header>
    <div class="sheet" id="style-sheet">${styleSheet(tab)}</div>
  </section>`;

export const firstTimeScreen = () => `
  <section class="screen center dim">
    <div class="card">
      <h2>First time here?</h2>
      <p>A 40-second warm-up shows you how to punch, chain blows and kick.</p>
      <button class="btn main" data-act="tutorial">Start warm-up</button>
      <button class="btn ghost" data-act="skip-tutorial">Skip to songs</button>
    </div>
  </section>`;

export function selectScreen(index: number, diff: Difficulty, hands: Hands, mode: Mode) {
  const rows = SONGS.map((s, i) => {
    const best = save.best[bestKey(s.id, diff, hands, mode)];
    return `<button class="song ${i === index ? 'on' : ''}" data-act="song" data-i="${i}" aria-pressed="${i === index}" style="--a:${s.colors[0]};--b:${s.colors[1]}">
      ${cover(s.id, s.colors)}
      <span class="song-text"><b>${s.title}</b><small>${s.style} · ${Math.round(s.bpm)} BPM</small></span>
      <span class="song-side">${best ? `<em class="rank r-${best.rank}">${best.rank}</em><small>${best.score.toLocaleString('en-US')}</small>` : `<small class="lv">Lv</small><em class="level">${s.levels[diff]}</em>`}</span>
    </button>`;
  }).join('');
  const tabs = DIFFICULTIES.map((d) => `<button class="${d === diff ? 'on' : ''} d-${d}" data-act="diff" data-d="${d}" aria-pressed="${d === diff}">${NAMES[d]}<i>${SONGS[index].levels[d]}</i></button>`).join('');
  const arenas = (['street', 'boss'] as const).map((m) => `<button class="${m === mode ? 'on' : ''}" data-act="mode" data-m="${m}" aria-pressed="${m === mode}">${m === 'boss' ? 'Boss' : 'Street'}</button>`).join('');
  const modes = ([1, 2] as const).map((h) => `<button class="${h === hands ? 'on' : ''}" data-act="hands" data-h="${h}" aria-pressed="${h === hands}">${h === 1 ? '1 hand' : '2 hands'}</button>`).join('');
  return `
  <section class="screen select">
    <header><button class="icon-btn" data-act="home" aria-label="Back">${ICON.back}</button><h2>Pick a track</h2><button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.settings}</button></header>
    <div class="sheet">
      <div class="songs">${rows}</div>
      <div class="modes">
        <div class="tabs hands" role="group" aria-label="Fight">${arenas}</div>
        <div class="tabs hands" role="group" aria-label="Hands">${modes}</div>
      </div>
      <div class="tabs" role="group" aria-label="Difficulty">${tabs}</div>
      <button class="btn main" data-act="start">${ICON.play} Fight</button>
    </div>
  </section>`;
}

export const loadingScreen = (s: SongDef, sub: string) => `
  <section class="screen center intro" style="--a:${s.colors[0]};--b:${s.colors[1]}">
    <div class="intro-card">${cover(s.id, s.colors)}<h2>${s.title}</h2><p>${sub}</p><div class="loader"><i></i></div></div>
  </section>`;

export const pauseScreen = (tutorial: boolean) => `
  <section class="screen center dim">
    <div class="card">
      <h2>Paused</h2>
      <button class="btn main" data-act="resume">${ICON.play} Resume</button>
      <button class="btn" data-act="retry">${ICON.retry} Restart</button>
      <button class="btn ghost" data-act="quit">${tutorial ? 'Skip warm-up' : 'Quit song'}</button>
    </div>
  </section>`;

/** `boss` is the health the boss has left, from 0 to 1; undefined in a street fight. */
export const failScreen = (percent: number, kos: number, boss?: number) => `
  <section class="screen center dim">
    <div class="card">
      <h2 class="bad">Knocked out</h2>
      <p>${boss === undefined ? `You beat ${kos} ${kos === 1 ? 'enemy' : 'enemies'} and lasted ${percent}% of the song.` : `The boss had ${percentLeft(boss)} of his health left, ${percent}% into the song.`}</p>
      <button class="btn main" data-act="retry">${ICON.retry} Try again</button>
      <button class="btn ghost" data-act="quit">Choose another song</button>
      <small>You can't be knocked out on Easy, and Settings has a no-fail option.</small>
    </div>
  </section>`;

export const readyScreen = () => `
  <section class="screen center dim">
    <div class="card">
      <h2>You're warmed up</h2>
      <p>Hits fill the Fever bar. When it's full, everything scores double.</p>
      <button class="btn main" data-act="to-select">Pick a song</button>
      <button class="btn ghost" data-act="tutorial">Do it again</button>
    </div>
  </section>`;

const percentLeft = (hp: number) => `${Math.max(hp > 0 ? 1 : 0, Math.round(hp * 100))}%`;

const CHEER: Record<string, string> = { SS: 'UNTOUCHABLE', S: 'UNSTOPPABLE', A: 'GREAT FIGHT', B: 'STRONG FORM', C: 'STILL STANDING', D: 'BATTERED' };

/** `boss` is the health the boss has left, from 0 to 1; undefined in a street fight. */
export function resultScreen(s: SongDef, d: Difficulty, hands: Hands, b: ScoreBoard, isBest: boolean, boss?: number) {
  const lost = !!boss;
  const lines: [string, string, string] = lost ? ['HE IS STILL STANDING', 'BOSS WINS', `${b.rank} RANK`] : b.fullCombo ? [CHEER[b.rank], 'FULL COMBO', `${b.rank} RANK`] : [boss === undefined ? 'STAGE CLEAR' : 'BOSS BEATEN', CHEER[b.rank], `${b.rank} RANK`];
  const cell = (k: string, v: number, c: string) => `<div class="${c}"><b>${v}</b><small>${k}</small></div>`;
  return `
  <section class="screen results">
    <div class="sheet clear">
      ${badge(lines, b.stars)}
      <p class="song-line">${s.title} · ${NAMES[d]}${hands === 2 ? ' · 2 hands' : ''}${boss === undefined ? '' : ' · Boss'}</p>
      <div class="big-score"><b id="final-score">0</b>${isBest ? '<em>New best</em>' : ''}</div>
      <div class="facts"><span>${(b.accuracy * 100).toFixed(1)}% accuracy</span><span>${b.maxCombo}x max combo</span><span>${lost ? `Boss ${percentLeft(boss)} HP left` : boss === 0 ? 'Boss knocked out' : `${b.kos} enemies beaten`}</span><span>${boss === undefined ? '' : 'You '}${Math.round(b.hp * 100)}% HP left</span></div>
      ${lost ? '<p class="song-line">60% accuracy beats him.</p>' : ''}
      <div class="cells">${cell('Perfect', b.counts.perfect, 'c-p')}${cell('Great', b.counts.great, 'c-g')}${cell('Good', b.counts.good, 'c-o')}${cell('Miss', b.counts.miss, 'c-m')}</div>
      <div class="row"><button class="btn ${lost ? 'main' : ''}" data-act="retry">${ICON.retry} Again</button><button class="btn ${lost ? '' : 'main'}" data-act="to-select">Next song</button></div>
    </div>
  </section>`;
}

const slider = (k: string, label: string, v: number) => `
  <label class="field"><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${v}" data-set="${k}" /></label>`;
const toggle = (k: string, label: string, hint: string, v: boolean) => `
  <label class="field"><span>${label}<small>${hint}</small></span><input type="checkbox" class="switch" ${v ? 'checked' : ''} data-set="${k}" /></label>`;

export function settingsScreen() {
  const s = save.settings;
  const q = (['auto', 'high', 'medium', 'low'] as const).map((v) => `<option value="${v}" ${s.quality === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('');
  return `
  <section class="screen settings dim">
    <header><button class="icon-btn" data-act="close-settings" aria-label="Back">${ICON.back}</button><h2>Settings</h2><span class="icon-btn blank"></span></header>
    <div class="list">
      ${slider('music', 'Music volume', s.music)}
      ${slider('sfx', 'Effects volume', s.sfx)}
      <div class="field"><span>Timing<small>Fix hits that feel early or late</small></span>
        <div class="stepper"><button data-act="offset" data-v="-5" aria-label="5 milliseconds earlier">−</button><b id="offset">${s.offset} ms</b><button data-act="offset" data-v="5" aria-label="5 milliseconds later">+</button></div></div>
      <button class="btn" data-act="calibrate">Calibrate by tapping</button>
      ${toggle('leftHanded', 'Left-handed', 'Mirrors the play area', s.leftHanded)}
      ${toggle('noFail', 'No fail', 'Songs never stop early', s.noFail)}
      ${toggle('reducedFlash', 'Reduced flashing', 'Calmer lights, no screen shake', s.reducedFlash)}
      <label class="field"><span>Graphics<small>Auto lowers quality if frames run slow</small></span><select data-set="quality">${q}</select></label>
      ${SONGS.some((x) => x.recorded) ? `<p class="credit">AI-generated with Google Flow Music: ${SONGS.filter((x) => x.recorded).map((x) => x.title).join(', ')}</p>` : ''}
    </div>
  </section>`;
}

export const calibrateScreen = () => `
  <section class="screen center dim calibrate">
    <div class="card">
      <h2>Tap with the click</h2>
      <p id="cal-text">Tap the circle in time with the sound. Listen more than you look.</p>
      <button class="cal-pad" id="cal-pad" aria-label="Tap in time"><i></i></button>
      <div class="cal-dots">${'<i></i>'.repeat(10)}</div>
      <button class="btn ghost" data-act="close-calibrate">Cancel</button>
    </div>
  </section>`;
