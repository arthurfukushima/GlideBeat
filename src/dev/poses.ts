// Development page: every pose in one grid. Open /dev-poses.html while running `npm run dev`.
//   ?only=point,kick  show some poses larger    ?yaw=40  turn the camera    ?zoom=2  closer to the head
//   ?style=hair:bob,top:hoodie  dress the dancer    ?each=hair  every item of a slot, in the first pose of ?only
import * as THREE from 'three';
import { Dancer } from '../dancer/dancer.ts';
import { POSES } from '../dancer/poses.ts';
import { cleanStyle, type Slot, WARDROBE } from '../dancer/wardrobe.ts';

const q = new URLSearchParams(location.search);
const only = q.get('only')?.split(',');
const style = cleanStyle(Object.fromEntries((q.get('style') ?? '').split(',').map((x) => x.split(':'))));
const each = q.get('each') as Slot | null;
const cells = each
  ? WARDROBE[each].map((x) => ({ label: x.name, pose: only?.[0] ?? 'hipPop', style: { ...style, [each]: x.id } }))
  : (only ?? Object.keys(POSES).filter((n) => !n.endsWith('R'))).map((pose) => ({ label: pose, pose, style }));
const cols = Number(q.get('cols') ?? (only || each ? Math.min(4, cells.length) : 9));
const rows = Math.ceil(cells.length / cols);
const W = innerWidth;
const cw = W / cols;
const ch = cw * 1.25;
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, ch * rows);
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1d1840');
const d = new Dancer();
scene.add(d.group, d.reflection, ...d.shadowMeshes);
const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2c2766', transparent: true, opacity: 0.75 }));
floor.position.y = -0.002;
scene.add(floor);
const cam = new THREE.PerspectiveCamera(26, cw / ch, 0.1, 30);
const yaw = (Number(q.get('yaw') ?? 0) * Math.PI) / 180;
cam.position.set(Math.sin(yaw) * 4.6, 1.25, Math.cos(yaw) * 4.6);
cam.lookAt(0, 0.86, 0);
const zoom = Number(q.get('zoom') ?? 1);
if (zoom > 1) {
  cam.zoom = zoom;
  cam.position.y = 1.45;
  cam.lookAt(0, 1.4, 0);
  cam.updateProjectionMatrix();
}
let t = 1;
cells.forEach(({ label, pose, style: look }, i) => {
  d.wear(look);
  d.relax(t);
  d.freeze(pose, t, 0.1);
  for (let k = 0; k < 60; k++) d.update((t += 1 / 60), 0.5, 1 / 60, 0.3);
  const x = (i % cols) * cw;
  const y = (rows - 1 - Math.floor(i / cols)) * ch;
  renderer.setViewport(x, y, cw, ch);
  renderer.setScissor(x, y, cw - 2, ch - 2);
  renderer.render(scene, cam);
  const s = document.createElement('span');
  s.textContent = label;
  s.style.cssText = `left:${x}px;top:${Math.floor(i / cols) * ch + 6}px;width:${cw}px`;
  document.querySelector('#labels')!.append(s);
});
document.title = 'ready';
