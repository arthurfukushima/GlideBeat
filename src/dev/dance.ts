// Hair in motion. Open while running `npm run dev`:
//   /dev-poses.html?dance               all hairstyles dancing side by side; drag to turn them, buttons pick a move
//   /dev-poses.html?dance=spinR,kickL   moves as rows of pictures, one row for each move and hairstyle
//     &hair=bob or &hairs=bob,braid     &wear=...          as in poses.ts
//     &frames=12   &step=0.07           pictures in a row and seconds between them     &fps=30  simulated at another frame rate
//     &yaw=90      &zoom=1.6  &y=0.8    camera: angle, closer to the head, height it looks at
import * as THREE from 'three';
import { Dancer } from '../dancer/dancer.ts';
import { loadClothes, loadDancer, loadHair } from '../dancer/model.ts';
import { MOVES } from '../dancer/moves.ts';
import { hairOf, HAIRSTYLES } from '../dancer/wardrobe.ts';
import { wearFrom } from './wear.ts';

const q = new URLSearchParams(location.search);
const num = (name: string, or: number) => Number(q.get(name) ?? or);
const outfit = wearFrom(q);
const SPB = 0.5, wanted = q.get('dance');
const ids = q.get('hairs')?.split(',') ?? (q.has('hair') ? [hairOf(outfit).style.id] : HAIRSTYLES.map((h) => h.id));
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setScissorTest(true);
const file = await loadDancer(), clothes = await loadClothes(outfit);
const floor = () => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2c2766', transparent: true, opacity: 0.75 }));
  m.position.y = -0.002;
  return m;
};
const dancers = await Promise.all(ids.map(async (id) => {
  const style = HAIRSTYLES.find((h) => h.id === id)!;
  const d = new Dancer(file, await loadHair(id), style);
  d.wear(outfit, clothes);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1840');
  scene.add(d.group, d.reflection, ...d.shadowMeshes, floor());
  return { d, scene, style };
}));
const cam = new THREE.PerspectiveCamera(26, 0.8, 0.1, 30);
function aim(yaw: number, aspect: number, zoom = num('zoom', 1)) {
  const a = (yaw * Math.PI) / 180, y = num('y', zoom > 1 ? 1.3 : 0.92);
  cam.aspect = aspect;
  cam.zoom = zoom;
  cam.position.set(Math.sin(a) * 4.9, y + 0.3, Math.cos(a) * 4.9);
  cam.lookAt(0, y, 0);
  cam.updateProjectionMatrix();
  for (const { d } of dancers) d.viewer.copy(cam.position);
}
function label(text: string, x: number, y: number, w: number) {
  const s = document.createElement('span');
  s.textContent = text;
  s.style.cssText = `left:${x}px;top:${y}px;width:${w}px`;
  document.querySelector('#labels')!.append(s);
}

if (wanted) {
  const moves = wanted.split(','), frames = num('frames', 12), gap = num('step', 0.07), dt = 1 / num('fps', 60);
  const W = innerWidth, w = W / frames, h = w * 1.35, rows = moves.length * dancers.length;
  renderer.setSize(W, h * rows);
  aim(num('yaw', 0), w / h);
  let row = 0;
  for (const move of moves) for (const { d, scene, style } of dancers) {
    let t = 1;
    d.relax(t);
    // Two beats of groove first.
    for (; t < 2; t += dt) d.update(t, t / SPB, dt, 0.5);
    if (move !== 'groove') d.trigger(move, { t, spb: SPB, tier: 2, hold: frames * gap });
    const start = t;
    for (let i = 0; i < frames; i++) {
      for (; t < start + (i + 1) * gap; t += dt) d.update(t, t / SPB, dt, 0.5);
      const y = (rows - 1 - row) * h;
      renderer.setViewport(i * w, y, w, h);
      renderer.setScissor(i * w, y, w - 1, h - 1);
      renderer.render(scene, cam);
    }
    label(`${style.name}: ${move}`, 0, row * h + 3, w * 2);
    row++;
  }
  document.title = 'ready';
} else {
  const W = innerWidth, cols = W > 1100 ? 6 : 3, w = W / cols, rows = Math.ceil(dancers.length / cols), h = Math.min(w * 1.7, (innerHeight - 60) / rows);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(W, h * rows);
  dancers.forEach(({ style }, i) => label(style.name, (i % cols) * w, Math.floor(i / cols) * h + 8, w));
  const names = Object.keys(MOVES);
  let yaw = num('yaw', 0), pick = 'All moves', slow = 1, t = 1, beat = -1, turning = false, zoom = num('zoom', 1);
  const bar = document.createElement('div');
  bar.style.cssText = `position:absolute;top:${h * rows + 10}px;width:100%;display:flex;flex-wrap:wrap;gap:6px;justify-content:center`;
  const choices = { 'All moves': '', Groove: '', Spin: 'spinR', 'Star jump': 'starJump', 'Tuck jump': 'tuckJump', Kick: 'kickR', Windmill: 'windmill', 'Body wave': 'bodyWave', 'Floor slap': 'floorSlap', 'Drop low': 'dropLow', 'Slow motion': '', 'Turn around': '', Closer: '' };
  for (const [text, move] of Object.entries(choices)) {
    const b = Object.assign(document.createElement('button'), { textContent: text });
    b.style.cssText = 'padding:8px 14px;border-radius:99px;border:1px solid #6b62c9;background:#262052;color:#fff;font:14px sans-serif;cursor:pointer';
    b.onclick = () => {
      if (text === 'Slow motion') slow = slow === 1 ? 0.25 : 1;
      else if (text === 'Turn around') turning = !turning;
      else if (text === 'Closer') zoom = zoom === 1 ? 1.8 : 1;
      else pick = move || text;
    };
    bar.append(b);
  }
  document.body.append(bar);
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointermove', (e) => { if (e.buttons) yaw -= e.movementX * 0.6; });
  let last = performance.now(), n = 0;
  const frame = (ms: number) => {
    const dt = Math.min(0.05, (ms - last) / 1000) * slow;
    last = ms;
    t += dt;
    if (turning) yaw += dt * 40;
    aim(yaw, w / h, zoom);
    if (Math.floor(t / SPB) !== beat) {
      beat = Math.floor(t / SPB);
      // A move every second beat; all of them do the same, so the hair can be compared.
      const move = pick === 'All moves' ? names[n % names.length] : pick;
      if (beat % 2 === 0 && move !== 'Groove') {
        n++;
        for (const { d } of dancers) d.trigger(move, { t, spb: SPB, tier: 2, hold: SPB * 1.8 });
      }
    }
    dancers.forEach(({ d, scene }, i) => {
      d.update(t, t / SPB, dt, 0.6);
      const x = (i % cols) * w, y = (rows - 1 - Math.floor(i / cols)) * h;
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w - 1, h);
      renderer.render(scene, cam);
    });
    document.title = 'ready';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
