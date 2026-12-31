import { DIFFICULTIES, type Difficulty, type Hands } from '../charts/types.ts';
import { canBuzz } from '../core/haptics.ts';
import { bestKey, bill, dailySong, type Mode, save, TWO_HANDS } from '../core/store.ts';
import { choices, HAIR_COLOURS, HAIRSTYLES, hidden, type Outfit, type Slot, worn } from '../dancer/wardrobe.ts';
import type { ScoreBoard } from '../game/scoring.ts';
import { bonusFor, dayOf, paid, streakOn } from '../meta/daily.ts';
import type { Challenge } from '../meta/challenge.ts';
import { type Growth, levelOf, type Line, REWARDS, songLevel } from '../meta/progress.ts';
import { colourKey, type Item, ITEMS, opening, owns, pieceKey } from '../meta/shop.ts';
import { SONGS, type SongDef } from '../songs/index.ts';
import { badge, cover, ICON } from './icons.ts';

const NAMES: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

/** What a run is called, in words. */
export const kindOf = (d: Difficulty, mode: Mode, hands: Hands = 1) => `${NAMES[d]}${hands === 2 ? ' · 2 hands' : ''}${{ dance: '', street: ' · Street', boss: ' · Boss' }[mode]}`;

const number = (n: number) => n.toLocaleString('en-US');
const level = () => levelOf(save.xp).level;
/** What a player has: level with XP bar, and gold. The reward screen moves the parts with a `data-r`. */
function purse({ xp, gold }: { xp: number; gold: number }, title = true) {
  const { level, into, need } = levelOf(xp);
  return `<div class="wallet">
    <b class="lvl" data-r="level" aria-label="Level ${level}">${level}</b>
    <div class="xp"><span>${title ? '<b>Level</b>' : ''}<small data-r="xp">${into} / ${need} XP</small></span><div class="bar" data-r="bar"><i data-r="fill" style="transform:scaleX(${(into / need).toFixed(4)})"></i></div></div>
    <span class="gold" data-r="purse" aria-label="${number(gold)} gold"><i data-r="coin">${ICON.coin}</i><b data-r="gold">${number(gold)}</b></span>
  </div>`;
}
/** Level and gold as they are now, for the menus. */
export const wallet = () => purse(save);

/** Songs and clothes that have opened since the player last looked at them. */
const newSong = (id: string) => songLevel(id) > save.seen.songs && songLevel(id) <= level();
const newItem = (item: Item) => item.level > save.seen.shop && item.level <= level() && !owns(save.owned, item.key);
const anyNew = (tab?: StyleTab) => [...ITEMS.values()].some((item) => (!tab || item.tab === tab) && newItem(item));

/** Today's song, and where the days in a row stand. `gold` is what the next bonus pays: today's, or once that is done tomorrow's. */
function today() {
  const day = dayOf(), id = dailySong(SONGS.map((s) => s.id), day), streak = streakOn(save.daily, day);
  return { song: SONGS.find((s) => s.id === id)!, done: paid(save.daily, day), streak, gold: bonusFor(streak + 1) };
}

/** The way to today's song from the title screen. */
function dailyCard() {
  const { song, done, streak, gold } = today();
  return `<button class="daily ${done ? 'done' : ''}" data-act="daily">
    ${cover(song.id, song.colors)}
    <span class="daily-text"><small>Today's song</small><b>${song.title}</b><small>${done ? `Done · +${gold} tomorrow` : 'Get a C or better'}</small></span>
    <span class="daily-side">${done ? `<i aria-label="Done">${ICON.check}</i>` : `<b>+${gold}${ICON.coin}</b>`}${streak ? `<small>${ICON.flame}${streak} ${streak === 1 ? 'day' : 'days'}</small>` : ''}</span>
  </button>`;
}

/** The reward of a run. RewardShow fills it: it starts with what the player had before. */
function rewardPanel(lines: Line[], growth: Growth) {
  const row = ({ label, count, xp, gold }: Line) => `<li class="gain"><span>${label}${count === undefined ? '' : ` <b>${count}</b>`}</span><b class="x">${xp ? `+${xp} XP` : ''}</b><b class="g">${gold ? `+${gold}${ICON.coin}` : ''}</b></li>`;
  return `<div class="reward" id="reward">${purse(growth.before)}<ul>${lines.map(row).join('')}</ul></div>`;
}

/** What new levels bring: songs, what is new in the shop, and gold. */
export function levelCard({ from, to }: Growth) {
  const songs = SONGS.filter((s) => songLevel(s.id) > from && songLevel(s.id) <= to), items = opening(from, to);
  const colours = items.filter((i) => i.kind === 'colour' || i.kind === 'hairColour').length;
  const shop = [...items.filter((i) => i.kind === 'piece' || i.kind === 'hair').map((i) => i.name), ...(colours ? [`${colours} new ${colours === 1 ? 'colour' : 'colours'}`] : [])];
  return `
  <section class="screen center levelup" role="dialog" aria-label="Level ${to}">
    <div class="rays"></div>
    <div class="card">
      <h2>Level up!</h2>
      <b class="lvl big">${to}</b>
      ${songs.map((s) => `<div class="prize">${cover(s.id, s.colors)}<span><small>New song</small><b>${s.title}</b></span></div>`).join('')}
      ${shop.length ? `<div class="prize"><i class="tile">${ICON.style}</i><span><small>New in the shop</small><b>${new Intl.ListFormat('en-GB').format(shop)}</b></span></div>` : ''}
      <div class="prize"><i class="tile">${ICON.coin}</i><span><small>Level bonus</small><b>${number((to - from) * REWARDS.level)} gold</b></span></div>
      <button class="btn main" data-act="close-level">Nice!</button>
    </div>
  </section>`;
}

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
    ${wallet()}
    <h1 class="logo" aria-label="GlideBeat"><span>GLIDE</span><span>BEAT</span></h1>
    ${save.tutorialDone ? '' : `<p class="tag">${hands === 2 ? 'Two thumbs' : 'One thumb'}. Every beat is a ${fighting ? 'blow' : 'move'}.</p>`}
    <div class="stack">
      ${save.tutorialDone ? dailyCard() : ''}
      <button class="btn main" data-act="play-menu">Play</button>
      <button class="btn ${anyNew() ? 'new' : ''}" data-act="style">${ICON.style} Style your dancer</button>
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
const pick = (act: string, id: string, on: boolean, more = '') => `class="${act === 'colour' ? 'swatch' : 'chip'} ${on ? 'on' : ''} ${more}" data-act="${act}" data-id="${id}" aria-pressed="${on}"`;

/** `outfit`: what she has on. `coming`: a piece of this tab on its way to her. */
export function styleSheet(outfit: Outfit, tab: StyleTab, coming?: string) {
  const { pieces, piece, colours, colour, note } = offer(outfit, tab), { name } = STYLE_TABS.find((t) => t.id === tab)!;
  /** What it takes to get something: a price, or first of all a level. Nothing for what is hers. */
  const state = (key: string) => {
    const item = owns(save.owned, key) ? undefined : ITEMS.get(key);
    if (!item) return { cls: '', tag: '', say: '' };
    const locked = item.level > level(), fresh = newItem(item) ? ' new' : '';
    return { cls: (locked ? 'locked' : 'sale') + fresh, tag: locked ? `<small>${ICON.lock}${item.level}</small>` : `<small>${ICON.coin}${number(item.price)}</small>`, say: locked ? `, opens at level ${item.level}` : `, ${item.price} gold` };
  };
  const chips = pieces.map((p) => {
    const { cls, tag, say } = state(tab === 'hair' ? `hair:${p.id}` : pieceKey(p.id));
    return `<button ${pick('piece', p.id, p.id === (coming ?? piece), cls)}${p.id === coming ? ' aria-busy="true"' : ''}${say ? ` aria-label="${p.name}${say}"` : ''}>${p.name}${tag}</button>`;
  }).join('');
  const swatches = colours.map((c) => {
    // A piece that isn't hers brings one colour along. The others cost extra, which the bar above says.
    const { cls, say } = state(tab === 'hair' ? `hairColour:${c.id}` : colourKey(piece!, c.id));
    return `<button ${pick('colour', c.id, c.id === colour, cls)} aria-label="${c.name}${say}" title="${c.name}" style="--c:${c.main};--d:${c.dark}">${cls.includes('locked') ? ICON.lock : ''}</button>`;
  }).join('');
  const tabs = STYLE_TABS.map((t) => `<button class="${t.id === tab ? 'on' : ''} ${anyNew(t.id) ? 'new' : ''}" data-act="style-tab" data-tab="${t.id}" aria-pressed="${t.id === tab}">${t.name}</button>`).join('');
  return `
    <div class="rack" id="pieces" role="group" aria-label="${name}">${chips}</div>
    <div class="rack" id="colours" role="group" aria-label="${name}: colour">${swatches || `<p>${note ?? 'No colours for this one.'}</p>`}</div>
    <div class="tabs" role="group" aria-label="What to change">${tabs}</div>`;
}

/** What she is trying on, and what it takes to keep it. Empty while everything is hers. */
export function buyBar(outfit: Outfit) {
  const { items, locked, price } = bill(outfit, level()), short = price - save.gold;
  if (!items.length && !locked.length) return '';
  const names = (list: Item[]) => (list.length > 2 ? `${list.length} things` : list.map((i) => i.name).join(' + '));
  const [last] = [...locked].sort((x, y) => y.level - x.level);
  const button = !items.length ? `<button class="btn main" disabled>${ICON.lock} Opens at level ${last.level}</button>`
    : short > 0 ? `<button class="btn main" disabled>${ICON.coin} ${number(short)} gold short</button>`
    : `<button class="btn main" data-act="buy">Buy for ${number(price)} ${ICON.coin}</button>`;
  return `<p><small>Trying on</small><b>${names(items.length ? items : locked)}</b>${items.length && last ? `<small>${names(locked)}: ${locked.length > 1 ? 'up to ' : ''}level ${last.level}</small>` : ''}</p><button class="icon-btn" data-act="untry" aria-label="Take it off again">${ICON.retry}</button>${button}`;
}

export const styleScreen = () => `
  <section class="screen style">
    <header><button class="icon-btn" data-act="close-style" aria-label="Back">${ICON.back}</button><h2>Style</h2><span class="icon-btn blank"></span></header>
    <div id="wallet">${wallet()}</div>
    <p class="hint">Drag to turn her</p>
    <div class="below"><div id="buy-bar" aria-live="polite"></div><div class="sheet" id="style-sheet"></div></div>
  </section>`;

export function selectScreen(index: number, diff: Difficulty, hands: Hands, mode: Mode) {
  const now = level(), opens = songLevel(SONGS[index].id), daily = today();
  const rows = SONGS.map((s, i) => {
    const best = save.best[bestKey(s.id, diff, hands, mode)], opens = songLevel(s.id), locked = opens > now;
    return `<button class="song ${i === index ? 'on' : ''} ${locked ? 'locked' : newSong(s.id) ? 'new' : ''}" data-act="song" data-i="${i}" aria-pressed="${i === index}" style="--a:${s.colors[0]};--b:${s.colors[1]}">
      ${cover(s.id, s.colors)}
      <span class="song-text"><b>${s.title}</b>${s === daily.song && !daily.done ? `<small class="today">Today's song · +${daily.gold}${ICON.coin}</small>` : `<small>${s.style} · ${Math.round(s.bpm)} BPM</small>`}</span>
      <span class="song-side">${locked ? `<small class="lv">Level ${opens}</small>${ICON.lock}` : best ? `<em class="rank r-${best.rank}">${best.rank}</em><small>${best.score.toLocaleString('en-US')}</small>` : `<small class="lv">Lv</small><em class="level">${s.levels[diff]}</em>`}</span>
    </button>`;
  }).join('');
  const tabs = DIFFICULTIES.map((d) => `<button class="${d === diff ? 'on' : ''} d-${d}" data-act="diff" data-d="${d}" aria-pressed="${d === diff}">${NAMES[d]}<i>${SONGS[index].levels[d]}</i></button>`).join('');
  const kinds = (['dance', 'street', 'boss'] as const).map((m) => `<button class="${m === mode ? 'on' : ''}" data-act="mode" data-m="${m}" aria-pressed="${m === mode}">${{ dance: 'Dance', street: 'Street', boss: 'Boss' }[m]}</button>`).join('');
  const modes = ([1, 2] as const).map((h) => `<button class="${h === hands ? 'on' : ''}" data-act="hands" data-h="${h}" aria-pressed="${h === hands}">${h === 1 ? '1 hand' : '2 hands'}</button>`).join('');
  return `
  <section class="screen select">
    <header><button class="icon-btn" data-act="home" aria-label="Back">${ICON.back}</button><h2>Pick a track</h2><button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.settings}</button></header>
    ${wallet()}
    <div class="sheet">
      <div class="songs">${rows}</div>
      <div class="modes ${TWO_HANDS ? 'both' : ''}">
        <div class="tabs hands kinds" role="group" aria-label="Dance or fight">${kinds}</div>
        ${TWO_HANDS ? `<div class="tabs hands" role="group" aria-label="Hands">${modes}</div>` : ''}
      </div>
      <div class="tabs" role="group" aria-label="Difficulty">${tabs}</div>
      ${opens > now ? `<button class="btn main" disabled>${ICON.lock} Opens at level ${opens}</button>` : `<button class="btn main" data-act="start">${ICON.play} ${mode === 'dance' ? 'Dance' : 'Fight'}</button>`}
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
export const failScreen = (mode: Mode, percent: number, kos: number, boss: number | undefined, lines: Line[], growth: Growth) => `
  <section class="screen center dim">
    <div class="card">
      <h2 class="bad">${mode === 'dance' ? 'Out of energy' : 'Knocked out'}</h2>
      <p>${mode === 'dance' ? `You made it through ${percent}% of the song.` : boss === undefined ? `You beat ${kos} ${kos === 1 ? 'enemy' : 'enemies'} and lasted ${percent}% of the song.` : `The boss had ${percentLeft(boss)} of his health left, ${percent}% into the song.`}</p>
      ${rewardPanel(lines, growth)}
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

/** Somebody sent the player their score. `c` holds only what the game knows by that name: src/meta/challenge.ts. */
export function challengeScreen(c: Challenge) {
  const song = SONGS.find((s) => s.id === c.song)!;
  return `
  <section class="screen center dim">
    <div class="card challenge">
      <h2>Can you beat this?</h2>
      <div class="prize">${cover(song.id, song.colors)}<span><b>${song.title}</b><small>${{ dance: 'Dance', street: 'Street', boss: 'Boss' }[c.mode]} · ${NAMES[c.diff]}</small></span></div>
      <p>Score to beat<b>${number(c.score)}</b></p>
      <button class="btn main" data-act="accept">Take it on</button>
      <button class="btn ghost" data-act="decline">Not now</button>
    </div>
  </section>`;
}

/** Over the results: the ways to share the run. `seconds`: how long a video of it is, or 0 if there can't be one. */
export const shareCard = (link: boolean, seconds: number) => `
  <section class="screen center dim sharing" role="dialog" aria-label="Share">
    <div class="card">
      <h2>Share</h2>
      ${link ? `<button class="btn" data-act="send-link">${ICON.share} Challenge a friend</button><small>A link with your score to beat</small>` : ''}
      ${seconds ? `<button class="btn" data-act="film">${ICON.film} Share a video</button><small>Records a replay of your run, ${clock(seconds)}</small>` : ''}
      <button class="btn ghost" data-act="close-share">Close</button>
    </div>
  </section>`;

/** Instead of the way to send a link, where a browser has none: the link itself. */
export const linkField = (link: string) => `<label class="link">Copy this link<input readonly value="${link}" /></label>`;

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** While the replay runs, and then while the file is finished. */
export const filmScreen = () => `
  <section class="filming" aria-label="Making your video">
    <div class="bar"><i id="film-bar"></i></div>
    <p><b>Making your video</b><span id="film-left"></span></p>
    <button class="btn" data-act="cancel-film">Cancel</button>
  </section>`;

/** The finished video. `url` is one the game made itself. */
export const clipScreen = (url: string, bytes: number, seconds: number, canSend: boolean) => `
  <section class="screen center dim clip">
    <div class="card">
      <h2>Your video</h2>
      <video src="${url}" autoplay muted loop playsinline controls></video>
      <small>${clock(seconds)} · ${(bytes / 1e6).toFixed(1)} MB${bytes > 30e6 ? ', which some apps find too large' : ''}</small>
      ${canSend ? `<button class="btn main" data-act="send-video">${ICON.share} Share</button>` : ''}
      <button class="btn ${canSend ? '' : 'main'}" data-act="save-video">${ICON.save} Save</button>
      <button class="btn ghost" data-act="close-clip">Back to the results</button>
    </div>
  </section>`;

const percentLeft = (hp: number) => `${Math.max(hp > 0 ? 1 : 0, Math.round(hp * 100))}%`;

const CHEER: Record<string, string> = { SS: 'ULTIMATE', S: 'SENSATIONAL', A: 'GREAT SHOW', B: 'NICE MOVES', C: 'KEEP DANCING', D: 'WARMING UP' };
const FIGHT_CHEER: typeof CHEER = { SS: 'UNTOUCHABLE', S: 'UNSTOPPABLE', A: 'GREAT FIGHT', B: 'STRONG FORM', C: 'STILL STANDING', D: 'BATTERED' };

/** `boss` is the health the boss has left, from 0 to 1; undefined without one. `dare`: how a challenge went. `share`: whether there is a way to. */
export function resultScreen(s: SongDef, d: Difficulty, hands: Hands, mode: Mode, b: ScoreBoard, isBest: boolean, boss: number | undefined, gains: Line[], growth: Growth, dare: { beaten: boolean; text: string } | null, share: boolean) {
  const lost = !!boss;
  const cheer = (mode === 'dance' ? CHEER : FIGHT_CHEER)[b.rank];
  const fight = mode === 'dance' ? '' : `<span>${lost ? `Boss ${percentLeft(boss)} HP left` : boss === 0 ? 'Boss knocked out' : ''}</span><span>${boss === undefined ? '' : 'You '}${Math.round(b.hp * 100)}% HP left</span>`;
  const lines: [string, string, string] = lost ? ['HE IS STILL STANDING', 'BOSS WINS', `${b.rank} RANK`] : b.fullCombo ? [cheer, 'FULL COMBO', `${b.rank} RANK`] : [boss === undefined ? 'STAGE CLEAR' : 'BOSS BEATEN', cheer, `${b.rank} RANK`];
  const cell = (k: string, v: number, c: string) => `<div class="${c}"><b>${v}</b><small>${k}</small></div>`;
  return `
  <section class="screen results">
    <div class="sheet clear">
      ${badge(lines, b.stars)}
      <p class="song-line">${s.title} · ${kindOf(d, mode, hands)}</p>
      <div class="big-score"><b id="final-score">0</b>${isBest ? '<em>New best</em>' : ''}</div>
      ${dare ? `<p class="dare ${dare.beaten ? 'beaten' : ''}">${dare.text}</p>` : ''}
      <div class="facts"><span>${(b.accuracy * 100).toFixed(1)}% accuracy</span><span>${b.maxCombo}x max combo</span>${fight}</div>
      ${lost ? '<p class="song-line">60% accuracy beats him.</p>' : ''}
      <div class="cells">${cell('Perfect', b.counts.perfect, 'c-p')}${cell('Great', b.counts.great, 'c-g')}${cell('Good', b.counts.good, 'c-o')}${cell('Miss', b.counts.miss, 'c-m')}</div>
      ${rewardPanel(gains, growth)}
      <div class="row ${share ? 'three' : ''}">${share ? `<button class="btn" data-act="share" aria-label="Share">${ICON.share}</button>` : ''}<button class="btn ${lost ? 'main' : ''}" data-act="retry">${ICON.retry} Again</button><button class="btn ${lost ? '' : 'main'}" data-act="to-select">Next song</button></div>
    </div>
  </section>`;
}

const slider = (k: string, label: string, v: number) => `
  <label class="field"><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${v}" style="--v:${v}" data-set="${k}" /></label>`;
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
      ${canBuzz() ? toggle('vibration', 'Vibration', 'Feel your hits and misses', s.vibration) : ''}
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
