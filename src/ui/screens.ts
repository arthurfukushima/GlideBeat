import { DIFFICULTIES, type Difficulty, type Hands } from '../charts/types.ts';
import { bestKey, type Mode, save } from '../core/store.ts';
import { choices, HAIR_COLOURS, HAIRSTYLES, hidden, type Outfit, type Slot, worn } from '../dancer/wardrobe.ts';
import type { ScoreBoard } from '../game/scoring.ts';
import { SONGS, type SongDef } from '../songs/index.ts';
import { badge, cover, ICON } from './icons.ts';

const NAMES: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

/** Shown while the game itself is loading, or when that failed. */
export const bootScreen = (failed: boolean) => `
  <section class="screen title">
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    ${failed ? '<p class="tag">The dancer could not be loaded. Check the connection.</p><div class="stack"><button class="btn main" id="boot-retry">Try again</button></div>' : '<div class="splash"><span>Loading</span></div>'}
  </section>`;

export const splashScreen = () => `
  <section class="screen title">
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    <button class="splash" data-act="enter"><span>Tap to start</span></button>
  </section>`;

export const titleScreen = (hands: Hands, fighting: boolean) => `
  <section class="screen title">
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    <p class="tag">${hands === 2 ? 'Two thumbs' : 'One thumb'}. Every beat is a ${fighting ? 'blow' : 'move'}.</p>
    <div class="stack">
      <button class="btn main" data-act="play-menu">Play</button>
      <button class="btn" data-act="style">${ICON.style} Style your dancer</button>
      <div class="row">
        <button class="btn" data-act="tutorial">${ICON.help} How to play</button>
        <button class="btn" data-act="settings">${ICON.settings} Settings</button>
      </div>
    </div>
  </section>`;

export type StyleTab = 'hair' | Slot;
export const STYLE_TABS: { id: StyleTab; name: string }[] = [{ id: 'hair', name: 'Hair' }, { id: 'top', name: 'Top' }, { id: 'dress', name: 'Dress' }, { id: 'bottom', name: 'Bottoms' }, { id: 'shoes', name: 'Shoes' }, { id: 'gloves', name: 'Gloves' }];

/** What a tab offers and which of it she has on. */
function offer(outfit: Outfit, tab: StyleTab) {
  if (tab === 'hair') return { pieces: HAIRSTYLES, piece: outfit.hair, colours: HAIR_COLOURS, colour: outfit.hairColour };
  if (hidden(outfit, tab)) return { pieces: choices(outfit, tab), colours: [], note: 'She wears a dress instead.' };
  const { piece, colour } = worn(outfit, tab);
  return { pieces: choices(outfit, tab), piece: piece.id, colours: piece.colours, colour: colour?.id };
}
const pick = (act: string, id: string, on: boolean) => `class="${act === 'colour' ? 'swatch' : 'chip'} ${on ? 'on' : ''}" data-act="${act}" data-id="${id}" aria-pressed="${on}"`;

/** `outfit`: what she has on. `coming`: a piece of this tab on its way to her. */
export function styleSheet(outfit: Outfit, tab: StyleTab, coming?: string) {
  const { pieces, piece, colours, colour, note } = offer(outfit, tab), { name } = STYLE_TABS.find((t) => t.id === tab)!;
  const chips = pieces.map((p) => `<button ${pick('piece', p.id, p.id === (coming ?? piece))}${p.id === coming ? ' aria-busy="true"' : ''}>${p.name}</button>`).join('');
  const swatches = colours.map((c) => `<button ${pick('colour', c.id, c.id === colour)} aria-label="${c.name}" title="${c.name}" style="--c:${c.main};--d:${c.dark}"></button>`).join('');
  const tabs = STYLE_TABS.map((t) => `<button class="${t.id === tab ? 'on' : ''}" data-act="style-tab" data-tab="${t.id}" aria-pressed="${t.id === tab}">${t.name}</button>`).join('');
  return `
    <div class="rack" id="pieces" role="group" aria-label="${name}">${chips}</div>
    <div class="rack" id="colours" role="group" aria-label="${name}: colour">${swatches || `<p>${note ?? 'No colours for this one.'}</p>`}</div>
    <div class="tabs" role="group" aria-label="What to change">${tabs}</div>`;
}

export const styleScreen = () => `
  <section class="screen style">
    <header><button class="icon-btn" data-act="close-style" aria-label="Back">${ICON.back}</button><h2>Style</h2><span class="icon-btn blank"></span></header>
    <p class="hint">Drag to turn her</p>
    <div class="sheet" id="style-sheet"></div>
  </section>`;

export const firstTimeScreen = (fighting: boolean) => `
  <section class="screen center dim">
    <div class="card">
      <h2>First time here?</h2>
      <p>A 40-second warm-up shows you ${fighting ? 'how to punch, chain blows and kick' : 'taps, slides and flicks'}.</p>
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
  const kinds = (['dance', 'street', 'boss'] as const).map((m) => `<button class="${m === mode ? 'on' : ''}" data-act="mode" data-m="${m}" aria-pressed="${m === mode}">${{ dance: 'Dance', street: 'Street', boss: 'Boss' }[m]}</button>`).join('');
  const modes = ([1, 2] as const).map((h) => `<button class="${h === hands ? 'on' : ''}" data-act="hands" data-h="${h}" aria-pressed="${h === hands}">${h === 1 ? '1 hand' : '2 hands'}</button>`).join('');
  return `
  <section class="screen select">
    <header><button class="icon-btn" data-act="home" aria-label="Back">${ICON.back}</button><h2>Pick a track</h2><button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.settings}</button></header>
    <div class="sheet">
      <div class="songs">${rows}</div>
      <div class="modes">
        <div class="tabs hands kinds" role="group" aria-label="Dance or fight">${kinds}</div>
        <div class="tabs hands" role="group" aria-label="Hands">${modes}</div>
      </div>
      <div class="tabs" role="group" aria-label="Difficulty">${tabs}</div>
      <button class="btn main" data-act="start">${ICON.play} ${mode === 'dance' ? 'Dance' : 'Fight'}</button>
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

/** `boss` is the health the boss has left, from 0 to 1; undefined without one. */
export const failScreen = (mode: Mode, percent: number, kos: number, boss?: number) => `
  <section class="screen center dim">
    <div class="card">
      <h2 class="bad">${mode === 'dance' ? 'Out of energy' : 'Knocked out'}</h2>
      <p>${mode === 'dance' ? `You made it through ${percent}% of the song.` : boss === undefined ? `You beat ${kos} ${kos === 1 ? 'enemy' : 'enemies'} and lasted ${percent}% of the song.` : `The boss had ${percentLeft(boss)} of his health left, ${percent}% into the song.`}</p>
      <button class="btn main" data-act="retry">${ICON.retry} Try again</button>
      <button class="btn ghost" data-act="quit">Choose another song</button>
      <small>${mode === 'dance' ? 'Easy never fails' : "You can't be knocked out on Easy"}, and Settings has a no-fail option.</small>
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

const CHEER: Record<string, string> = { SS: 'ULTIMATE', S: 'SENSATIONAL', A: 'GREAT SHOW', B: 'NICE MOVES', C: 'KEEP DANCING', D: 'WARMING UP' };
const FIGHT_CHEER: typeof CHEER = { SS: 'UNTOUCHABLE', S: 'UNSTOPPABLE', A: 'GREAT FIGHT', B: 'STRONG FORM', C: 'STILL STANDING', D: 'BATTERED' };

/** `boss` is the health the boss has left, from 0 to 1; undefined without one. */
export function resultScreen(s: SongDef, d: Difficulty, hands: Hands, mode: Mode, b: ScoreBoard, isBest: boolean, boss?: number) {
  const lost = !!boss;
  const cheer = (mode === 'dance' ? CHEER : FIGHT_CHEER)[b.rank];
  const fight = mode === 'dance' ? '' : `<span>${lost ? `Boss ${percentLeft(boss)} HP left` : boss === 0 ? 'Boss knocked out' : `${b.kos} enemies beaten`}</span><span>${boss === undefined ? '' : 'You '}${Math.round(b.hp * 100)}% HP left</span>`;
  const lines: [string, string, string] = lost ? ['HE IS STILL STANDING', 'BOSS WINS', `${b.rank} RANK`] : b.fullCombo ? [cheer, 'FULL COMBO', `${b.rank} RANK`] : [boss === undefined ? 'STAGE CLEAR' : 'BOSS BEATEN', cheer, `${b.rank} RANK`];
  const cell = (k: string, v: number, c: string) => `<div class="${c}"><b>${v}</b><small>${k}</small></div>`;
  return `
  <section class="screen results">
    <div class="sheet clear">
      ${badge(lines, b.stars)}
      <p class="song-line">${s.title} · ${NAMES[d]}${hands === 2 ? ' · 2 hands' : ''}${{ dance: '', street: ' · Street', boss: ' · Boss' }[mode]}</p>
      <div class="big-score"><b id="final-score">0</b>${isBest ? '<em>New best</em>' : ''}</div>
      <div class="facts"><span>${(b.accuracy * 100).toFixed(1)}% accuracy</span><span>${b.maxCombo}x max combo</span>${fight}</div>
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
      ${toggle('bossBehind', 'Boss fight in the background', 'Behind the targets. Off: above them', s.bossBehind)}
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
