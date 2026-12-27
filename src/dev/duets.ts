// Development page: the moves of the boss battle in pairs, frame by frame around the moment they meet.
// Open /dev-duets.html while running `npm run dev`.
//   ?only=her.jab,his.cross,dodge.up  pick pairs    ?judge=perfect|good|miss    ?at=-0.2,0,0.1  seconds from the contact
//   ?cam=screen|side|top|front    ?early=0.1  tap this much before the beat (or after, if negative)
//   ?wear=tee:navy,pants,none     other clothes (wear.ts)
import * as THREE from 'three';
import type { Chart, ChartNote } from '../charts/types.ts';
import { Dancer } from '../dancer/dancer.ts';
import { loadClothes, loadDancer, loadHair } from '../dancer/model.ts';
import { hairOf } from '../dancer/wardrobe.ts';
import { Duel } from '../fight/duel.ts';
import { DODGES, HERS, HIS } from '../fight/exchanges.ts';
import { toPx, makeLayout } from '../game/layout.ts';
import { GameLogic } from '../game/logic.ts';
import { Spar } from '../stage/spar.ts';
import { wearFrom } from './wear.ts';

const q = new URLSearchParams(location.search);
const judge = q.get('judge') ?? 'perfect';
const early = Number(q.get('early') ?? (judge === 'good' ? 0.12 : 0));
const moments = (q.get('at') ?? '-0.25,-0.05,0,0.05,0.14,0.3').split(',').map(Number);
const view = q.get('cam') ?? 'screen';
const ways = Object.entries(DODGES).flatMap(([k, d]) => d.against.map((b) => `dodge.${k}.${b}`));
const all = [...Object.keys(HERS).map((k) => `her.${k}`), ...Object.keys(HIS).map((k) => `his.${k}`), ...ways];
const only = q.get('only')?.split(',');
const pairs = only ? all.filter((k) => only.some((o) => k === o || k.startsWith(`${o}.`))) : all;

const W = innerWidth;
const cw = W / moments.length;
const ch = cw * 0.95;
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, ch * pairs.length);
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2550');
const outfit = wearFrom(q), { style } = hairOf(outfit);
const dancer = new Dancer(await loadDancer(), await loadHair(style.id), style);
dancer.wear(outfit, await loadClothes(outfit));
dancer.stance = 'guard';
const spar = new Spar(dancer);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6, 1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2c2766', transparent: true, opacity: 0.75 }));
floor.position.y = -0.002;
scene.add(dancer.group, dancer.reflection, ...dancer.shadowMeshes, spar.giant.group, floor);
const cam = new THREE.PerspectiveCamera(46, cw / ch, 0.1, 60);

const layout = makeLayout(390, 844, false, 0, 1, 'boss');
const rows: string[] = [];
pairs.forEach((key, row) => {
  const [who, name, against] = key.split('.');
  const note = { type: who === 'dodge' ? 'flick' : 'tap', t: 1, end: 1, x: 0.5, y: 0.5, dir: 0, num: 1, color: 0, move: '' } as ChartNote;
  const rest = { ...note, type: 'tap', t: 4, end: 4 } as ChartNote;
  let duel: Duel;
  const logic = new GameLogic({ song: '', difficulty: 'normal', bpm: 120, approach: 1, notes: [note, rest] } as Chart, layout, (e) => duel.on(e, { t: logic.time, spb: 0.5, tier: 1 }));
  duel = new Duel(logic, 120);
  Object.assign(duel.beats[0], { hers: who === 'her', blow: against ?? name, dodge: who === 'dodge' ? name : null, counter: null, before: 1, after: 0.9, push: who === 'her' ? HERS[name].lands.push : HIS[against ?? name].blocked.push });
  spar.start();
  dancer.relax(-1);
  let contact = Infinity;
  let gap = 0;
  let next = 0;
  // Once to find out when it lands, then again to draw it.
  let t = -0.5;
  const dt = 1 / 120;
  const [nx, ny] = toPx(layout, 0.5, 0.5);
  let pressed = false;
  const guess = 1 - early + (judge === 'miss' ? 0.2 : who === 'her' ? HERS[name].time : who === 'dodge' ? 0.09 : HIS[name].time) + (judge === 'miss' && who === 'her' ? 0.05 : 0) + (judge === 'miss' ? early : 0);
  while (next < moments.length && t < 4) {
    t += dt;
    if (!pressed && judge !== 'miss' && t >= 1 - early) {
      pressed = true;
      logic.down(1, t, nx, ny);
      if (who === 'dodge') logic.move(1, t, nx + 60, ny);
      logic.up(1, t);
    }
    logic.update(t);
    duel.update(t, dt);
    spar.draw(duel, { x: 0, y: 0, z: 0 }, t * 2, dt, 0.3, (hit) => {
      contact = hit.t;
    });
    if (t < guess + moments[next]) continue;
    gap = spar.touches[0]?.gap ?? NaN;
    const s = { x: (duel.her.x + duel.him.x) / 2, z: (duel.her.z + duel.him.z) / 2 };
    if (view === 'screen') {
      cam.position.set(s.x, 1.15, s.z + 4.2);
      cam.rotation.set(-0.02, 0, 0);
    } else if (view === 'top') {
      cam.position.set(s.x, 5, s.z + 0.01);
      cam.lookAt(s.x, 0, s.z);
    } else {
      const a = Math.atan2(duel.him.x - duel.her.x, duel.him.z - duel.her.z) + (view === 'side' ? -Math.PI / 2 : Math.PI * 0.86);
      cam.position.set(s.x + Math.sin(a) * 4, 1.2, s.z + Math.cos(a) * 4);
      cam.lookAt(s.x, 1.05, s.z);
    }
    const x = next * cw;
    const y = (pairs.length - 1 - row) * ch;
    renderer.setViewport(x, y, cw, ch);
    renderer.setScissor(x, y, cw - 2, ch - 2);
    renderer.render(scene, cam);
    const label = document.createElement('span');
    label.textContent = `${key} ${moments[next] >= 0 ? '+' : ''}${moments[next]} | ${(gap * 100).toFixed(1)} cm`;
    label.style.cssText = `left:${x}px;top:${row * ch + 4}px;width:${cw}px`;
    document.querySelector('#labels')!.append(label);
    next++;
  }
  while (t < 1.6) {
    t += dt;
    logic.update(t);
    duel.update(t, dt);
    spar.draw(duel, { x: 0, y: 0, z: 0 }, t * 2, dt, 0.3, () => {});
  }
  gap = spar.touches[0]?.gap ?? NaN;
  rows.push(`${key.padEnd(26)} ${judge} contact ${contact.toFixed(3)} (guess ${guess.toFixed(3)}) gap ${(gap * 100).toFixed(1)} cm, then ${Math.hypot(duel.him.x - duel.her.x, duel.him.z - duel.her.z).toFixed(2)} m apart`);
});
Object.assign(window, { rows });
document.title = 'ready';
