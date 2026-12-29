// Development page: every animation of the dancer, from any angle and frame by frame. `npm run moves` opens it.
// Everything that is chosen is kept in the address, so the page is the same after a change to the code reloads it:
//   ?clip=street.jabL  (clips.ts)   &f=7  stopped at that frame   &cam=yaw,pitch,distance,x,y,z  seen from where she faces
//   &bpm=120  &judge=good  &tier=3  &speed=0.25  &both  &once  &alone  without the boss
//   &wear=sundress:sky,none,sandals  &hair=bob:pink  (wear.ts)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Dancer } from '../dancer/dancer.ts';
import { loadClothes, loadDancer, loadHair } from '../dancer/model.ts';
import { choices, choose, HAIRSTYLES, hairOf, inDress, type Outfit, type Slot, starterOutfit, worn } from '../dancer/wardrobe.ts';
import { BACK, HIGH } from '../fight/shoulder.ts';
import { Spar } from '../stage/spar.ts';
import { type Clip, CLIPS, type Conditions, Show, STEP } from './clips.ts';
import { wearFrom } from './wear.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const DEG = Math.PI / 180;
const q = new URLSearchParams(location.search);
const within = (v: string | null, or: number, min: number, max: number) => (v !== null && Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : or);

// ---------------------------------------------------------------- what is chosen

const SPEEDS = [1, 0.5, 0.25, 0.1];
const state = {
  clip: CLIPS.find((c) => c.id === q.get('clip')) ?? CLIPS[0],
  playing: !q.has('f'), loop: !q.has('once'), both: q.has('both'), boss: !q.has('alone'),
  speed: SPEEDS.find((s) => s === Number(q.get('speed'))) ?? 1,
  bpm: within(q.get('bpm'), 120, 60, 220),
  judge: (['perfect', 'great', 'good'] as const).find((j) => j === q.get('judge')) ?? 'perfect',
  tier: within(q.get('tier'), 1, 0, 3),
};
const dressed = (): Outfit => {
  try {
    if (q.has('wear') || q.has('hair')) return wearFrom(q);
  } catch (e) {
    console.warn(e);
  }
  return starterOutfit();
};
let outfit = dressed();

/** The camera, seen from where she stands and faces. One fighter and two each have their own. */
interface Eye { yaw: number; pitch: number; far: number; x: number; y: number; z: number }
const eyes: Record<'solo' | 'duo', Eye> = { solo: { yaw: 0, pitch: 4, far: 4.9, x: 0, y: 0.92, z: 0 }, duo: { yaw: -90, pitch: 4, far: 7, x: 0, y: 1.05, z: 0 } };
const kind = () => (state.clip.duo ? 'duo' : 'solo');
{
  const cam = q.get('cam')?.split(',').map(Number);
  if (cam?.length === 6 && cam.every(Number.isFinite)) {
    const [yaw, pitch, far, x, y, z] = cam;
    eyes[kind()] = { yaw, pitch, far, x, y, z };
  }
}

// ---------------------------------------------------------------- the scene

const view = $('view');
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('c'), antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1d1840');
const { style } = hairOf(outfit);
const dancer = new Dancer(await loadDancer(), await loadHair(style.id), style);
dancer.wear(outfit, await loadClothes(outfit));
const spar = new Spar(dancer);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2c2766', transparent: true, opacity: 0.75 }));
floor.position.y = -0.002;
// Half a metre between lines, to see feet slide.
const grid = new THREE.GridHelper(8, 16, '#5a51b0', '#3a3480');
grid.position.y = -0.001;
scene.add(dancer.group, dancer.reflection, ...dancer.shadowMeshes, spar.giant.group, floor, grid);
const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
const orbit = new OrbitControls(cam, renderer.domElement);
orbit.enableDamping = false;
orbit.minDistance = 0.6;
orbit.maxDistance = 20;

let show: Show;
let dirty = true;

/** Puts the camera where `eyes` says. */
function place() {
  const { yaw, pitch, far, x, y, z } = eyes[kind()], { centre } = show, a = yaw * DEG + centre.yaw, b = pitch * DEG;
  orbit.target.set(x + centre.x, y, z + centre.z);
  cam.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(far).add(orbit.target);
  orbit.update();
  dancer.viewer.copy(cam.position);
  dirty = true;
}
/** The other way round, after it was turned by hand. */
function noted() {
  const { centre } = show, d = cam.position.clone().sub(orbit.target), far = d.length(), t = orbit.target;
  const yaw = (Math.atan2(d.x, d.z) - centre.yaw) / DEG;
  eyes[kind()] = { yaw: yaw - Math.round(yaw / 360) * 360, pitch: Math.asin(d.y / far) / DEG, far, x: t.x - centre.x, y: t.y, z: t.z - centre.z };
  dancer.viewer.copy(cam.position);
  dirty = true;
}
let turning = false;
orbit.addEventListener('change', () => { if (turning) noted(); });
orbit.addEventListener('start', () => { turning = true; });
orbit.addEventListener('end', () => {
  noted();
  turning = false;
  // Her face is drawn for the angle it is seen from.
  if (!state.playing) again();
  remember();
});

const ANGLES: Record<string, () => Partial<Eye>> = {
  Front: () => ({ yaw: 0, pitch: 4 }),
  '¾': () => ({ yaw: eyes[kind()].yaw === 40 ? -40 : 40, pitch: 8 }),
  // Once more for the other side.
  Side: () => ({ yaw: eyes[kind()].yaw === -90 ? 90 : -90, pitch: 4 }),
  Back: () => ({ yaw: 180, pitch: 4 }),
  Top: () => ({ yaw: 0, pitch: 89 }),
  // As steep as the camera of the street fight looks down at her.
  Street: () => ({ yaw: 180, pitch: Math.atan2(HIGH - 1, BACK) / DEG }),
};
for (const [name, eye] of Object.entries(ANGLES)) button($('angles'), name, () => {
  const home = kind() === 'duo' ? { x: 0, y: 1.05, z: 0 } : { x: 0, y: 0.92, z: 0 };
  Object.assign(eyes[kind()], home, eye());
  place();
  if (!state.playing) again();
  remember();
}).title = { Side: 'Press again for the other side', '¾': 'Press again for the other side', Street: 'From behind and above, as in the street fight' }[name] ?? '';

// ---------------------------------------------------------------- playing

const conditions = (): Conditions => ({ spb: 60 / state.bpm, judge: state.judge, tier: state.tier });
/** Where the timeline is being dragged to, and frames that are due. */
let wanted: number | null = null, due = 0;

/** Starts a clip, or the same one again after something about it changed. */
function perform(clip: Clip, frame?: number) {
  state.clip = clip;
  show = new Show(dancer, spar, clip, conditions());
  if (frame !== undefined) show.seek(frame);
  due = 0;
  wanted = null;
  place();
  track();
  labels();
  remember();
}
/** The same frame once more, from the start of the clip. */
function again() {
  const { frame } = show;
  show.rewind();
  show.seek(frame);
  dirty = true;
}
function go(frame: number) {
  state.playing = false;
  wanted = frame;
}
function play(on = !state.playing) {
  state.playing = on;
  if (on && show.frame >= show.last) wanted = show.first;
  due = 0;
  labels();
  remember();
}

let before = performance.now();
function tick(now: number) {
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  requestAnimationFrame(tick);
  if (wanted !== null) {
    show.seek(wanted);
    wanted = null;
    dirty = true;
    labels();
    remember();
  } else if (state.playing) {
    due += (dt * state.speed) / STEP;
    for (; due >= 1; due--) {
      if (show.frame < show.last) show.step();
      else if (state.loop) show.rewind();
      else {
        play(false);
        break;
      }
      dirty = true;
    }
  }
  const w = view.clientWidth, h = view.clientHeight, size = renderer.getSize(new THREE.Vector2());
  if (size.x !== w || size.y !== h) {
    renderer.setSize(w, h);
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  cam.aspect = w / h;
  // Narrow windows show just as much from side to side.
  cam.fov = (2 * Math.atan(Math.tan(13 * DEG) * Math.max(1, (state.clip.duo ? 1.25 : 0.8) / cam.aspect))) / DEG;
  cam.updateProjectionMatrix();
  spar.giant.group.visible = state.clip.duo && state.boss;
  renderer.render(scene, cam);
  clock();
}

// ---------------------------------------------------------------- list

function button(into: HTMLElement, text: string, run: () => void) {
  const b = document.createElement('button');
  b.textContent = text;
  // Otherwise space would press it again instead of playing.
  b.onclick = () => { b.blur(); run(); };
  into.append(b);
  return b;
}
let rows = new Map<Clip, HTMLButtonElement>();
function list() {
  const words = $<HTMLInputElement>('search').value.toLowerCase().split(/\s+/).filter(Boolean), box = $('list');
  const folded = new Map([...box.querySelectorAll('details')].map((d) => [d.dataset.group, !d.open]));
  box.replaceChildren();
  rows = new Map();
  const found = CLIPS.filter((c) => (state.both || !c.mirrored || c === state.clip) && words.every((w) => `${c.group} ${c.name}`.toLowerCase().includes(w)));
  for (const group of new Set(found.map((c) => c.group))) {
    const clips = found.filter((c) => c.group === group), box2 = document.createElement('details'), head = document.createElement('summary'), n = document.createElement('small');
    box2.dataset.group = group;
    box2.open = !!words.length || clips.includes(state.clip) || !(folded.get(group) ?? group === 'Still poses');
    n.textContent = ` ${clips.length}`;
    head.append(group, n);
    box2.append(head);
    for (const c of clips) rows.set(c, button(box2, c.name, () => { state.playing = true; perform(c); }));
    box.append(box2);
  }
  if (!found.length) box.textContent = 'Nothing found';
  mark();
}
function mark() {
  for (const [c, b] of rows) b.classList.toggle('on', c === state.clip);
  rows.get(state.clip)?.scrollIntoView({ block: 'nearest' });
}
/** The next clip in the list that can be seen. */
function next(by: number) {
  const seen = [...rows].filter(([, b]) => (b.parentElement as HTMLDetailsElement).open).map(([c]) => c);
  const i = seen.indexOf(state.clip), to = i < 0 ? seen[0] : seen[i + by];
  if (!to) return;
  state.playing = true;
  perform(to);
}

// ---------------------------------------------------------------- bar

const at = (frame: number) => `${((frame - show.first) / (show.last - show.first)) * 100}%`;
let needle: HTMLElement;
function track() {
  const box = $('track');
  box.replaceChildren(...show.spans.map(({ from, pose }, i) => {
    const s = document.createElement('span');
    s.textContent = s.title = pose;
    s.style.left = at(from);
    s.style.right = `calc(100% - ${at(show.spans[i + 1]?.from ?? show.last)})`;
    return s;
  }));
  const line = (name: string, frame: number, title = '') => {
    const i = document.createElement('i');
    i.className = name;
    i.title = title;
    i.style.left = at(frame);
    box.append(i);
    return i;
  };
  if (show.first < 0) line('zero', 0);
  if (show.contact !== null) line('hit', show.contact);
  needle = line('now', show.frame);
}
const seconds = (frame: number) => (frame * STEP).toFixed(2);
function clock() {
  needle.style.left = at(show.frame);
  $('clock').textContent = `${seconds(show.frame)} s · frame ${show.frame}`;
  $('what').querySelector('span')!.textContent = `pose ${show.pose}`;
}
function labels() {
  const { clip } = state;
  document.title = `${clip.name} · GlideBeat animations`;
  $('what').querySelector('b')!.textContent = `${clip.group.replace('Boss: ', 'Boss, ')}: ${clip.name}`;
  $('play').textContent = state.playing ? '❚❚ Pause' : '▶ Play';
  $('loop').classList.toggle('on', state.loop);
  $('both').classList.toggle('on', state.both);
  $('boss').classList.toggle('on', state.boss);
  $<HTMLButtonElement>('boss').disabled = !clip.duo;
  // What the clip doesn't listen to.
  const still = 'pair' in clip.play ? clip.play.miss : !clip.play.act || clip.group === 'Still poses' || /stumble|hurt/.test(clip.name);
  $<HTMLSelectElement>('judge').disabled = still;
  $<HTMLSelectElement>('tier').disabled = still && !clip.duo;
  for (const b of $('speeds').children) b.classList.toggle('on', Number((b as HTMLElement).dataset.speed) === state.speed);
  mark();
}
for (const s of SPEEDS) button($('speeds'), `${{ 1: '1', 0.5: '½', 0.25: '¼', 0.1: '⅒' }[s]}×`, () => { state.speed = s; labels(); remember(); }).dataset.speed = String(s);
const press = (id: string, run: () => void) => { $(id).onclick = () => { $(id).blur(); run(); }; };
press('play', () => play());
press('less', () => go((wanted ?? show.frame) - 1));
press('more', () => go((wanted ?? show.frame) + 1));
press('loop', () => { state.loop = !state.loop; labels(); remember(); });
press('both', () => { state.both = !state.both; list(); labels(); remember(); });
press('boss', () => { state.boss = !state.boss; dirty = true; labels(); remember(); });
press('copy', async () => {
  const text = describe();
  try {
    await navigator.clipboard.writeText(text);
    $('copy').textContent = 'Copied';
  } catch {
    prompt('Copy this line:', text);
  }
  setTimeout(() => { $('copy').textContent = 'Copy for Claude'; }, 1200);
});
$('search').oninput = list;
{
  const change = (id: 'bpm' | 'judge' | 'tier', set: (v: string) => void) => {
    const e = $<HTMLInputElement | HTMLSelectElement>(id);
    e.value = String(state[id]);
    e.onchange = () => {
      set(e.value);
      e.value = String(state[id]);
      e.blur();
      // Lengths may change, so a stopped clip stays at its frame as far as there is one.
      perform(state.clip, state.playing ? undefined : show.frame);
    };
  };
  change('bpm', (v) => { state.bpm = within(v || null, state.bpm, 60, 220); });
  change('judge', (v) => { state.judge = v as Conditions['judge']; });
  change('tier', (v) => { state.tier = Number(v); });

  const box = $('track');
  const drag = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    go(Math.round(show.first + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (show.last - show.first)));
  };
  box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); drag(e); };
  box.onpointermove = (e) => { if (e.buttons) drag(e); };
}
addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement, typing = el.matches('input, select');
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    if (typing && el.id !== 'search') return;
    next(e.key === 'ArrowUp' ? -1 : 1);
  } else if (typing) return;
  else if (e.key === ' ') play();
  else if (e.key === 'ArrowLeft') go((wanted ?? show.frame) - 1);
  else if (e.key === 'ArrowRight') go((wanted ?? show.frame) + 1);
  else return;
  e.preventDefault();
});

// ---------------------------------------------------------------- clothes

const SLOT_NAMES: [Slot, string][] = [['top', 'Top'], ['dress', 'Dress'], ['bottom', 'Bottom'], ['shoes', 'Shoes'], ['gloves', 'Gloves']];
/** The outfit the way wear.ts reads it. */
const worded = () => {
  const word = (slot: Slot) => {
    const { piece, colour } = worn(outfit, slot);
    return colour ? `${piece.id}:${colour.id}` : piece.id;
  };
  return { wear: [inDress(outfit) ? 'dress' as const : 'top' as const, 'bottom' as const, 'shoes' as const, 'gloves' as const].map(word).join(','), hair: `${outfit.hair}:${outfit.hairColour}` };
};
function wardrobe() {
  const box = $('wear');
  box.replaceChildren();
  const choice = (name: string, options: { id: string; name: string }[], now: string, pick: (id: string) => Outfit) => {
    const label = document.createElement('label'), s = document.createElement('select');
    s.append(...options.map((o) => new Option(o.name, o.id, false, o.id === now)));
    s.onchange = () => { s.blur(); void dress(pick(s.value)); };
    label.append(name, s);
    box.append(label);
  };
  choice('Hair', HAIRSTYLES, outfit.hair, (hair) => ({ ...chosen, hair }));
  for (const [slot, name] of SLOT_NAMES) choice(name, choices(outfit, slot), slot === 'top' && inDress(outfit) ? 'none' : worn(outfit, slot).piece.id, (id) => choose(chosen, slot, id));
}
/** What she is about to wear. Its files may still be loading when something else is picked. */
let chosen = outfit;
async function dress(to: Outfit) {
  chosen = to;
  const { style } = hairOf(to);
  const [hair, clothes] = await Promise.all([loadHair(style.id), loadClothes(to)]);
  // Something else was chosen in the meantime.
  if (chosen !== to) return;
  if (style.id !== outfit.hair) dancer.setHair(hair, style);
  outfit = to;
  dancer.wear(outfit, clothes);
  wardrobe();
  perform(state.clip, show.frame);
}

// ---------------------------------------------------------------- words and address

/** One line that says exactly what can be seen now. */
function describe() {
  const { clip } = state, { yaw, pitch } = eyes[kind()], turn = Math.round(yaw);
  const from = Math.abs(turn) < 23 ? 'the front' : Math.abs(turn) > 157 ? 'behind' : `${Math.abs(turn) < 68 ? 'the front and ' : Math.abs(turn) > 112 ? 'behind and ' : ''}her ${turn > 0 ? 'left' : 'right'}`;
  const height = pitch > 65 ? ', from above' : pitch > 20 ? ', from higher up' : pitch < -10 ? ', from below' : '';
  const { wear, hair } = worded();
  return [
    `${clip.group}: ${clip.name}`, `${seconds(show.frame)} s (frame ${show.frame}${show.contact === null ? '' : `, lands at ${show.contact}`})`, `pose ${show.pose}`,
    `seen from ${from} (${turn}°)${height}`, `${state.bpm} bpm`,
    ...($<HTMLSelectElement>('judge').disabled ? [] : [state.judge]), ...(state.tier === 1 || $<HTMLSelectElement>('tier').disabled ? [] : [`combo level ${state.tier}`]),
    `wearing ${wear.replaceAll(',', ' + ')}, hair ${hair}`,
  ].join('; ');
}

let writing = 0;
function remember() {
  clearTimeout(writing);
  writing = window.setTimeout(() => {
    const { yaw, pitch, far, x, y, z } = eyes[kind()], p: Record<string, string | number | false> = {
      clip: state.clip.id, f: !state.playing && show.frame, cam: [yaw, pitch, far, x, y, z].map((v) => Number(v.toFixed(2))).join(','),
      bpm: state.bpm !== 120 && state.bpm, judge: state.judge !== 'perfect' && state.judge, tier: state.tier !== 1 && state.tier, speed: state.speed !== 1 && state.speed,
      both: state.both && 1, once: !state.loop && 1, alone: !state.boss && 1, ...worded(),
    };
    history.replaceState(null, '', `?${Object.entries(p).filter(([, v]) => v !== false).map(([k, v]) => `${k}=${v}`).join('&')}`);
  }, 120);
}

list();
wardrobe();
perform(state.clip, q.has('f') ? within(q.get('f'), 0, -999, 9999) : undefined);
requestAnimationFrame(tick);
// For checks that look at every clip.
Object.assign(window, { viewer: { CLIPS, state, perform, go, again, describe, dancer, scene, cam, renderer, get show() { return show; } } });
