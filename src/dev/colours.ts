// Every colour at once. Open while running `npm run dev`:
//   /dev-poses.html?colours              all hair colours (rows) on all hairstyles (columns)
//   /dev-poses.html?colours=tee          all colours of a piece of clothing, from the front, the side and the back
//     &yaw=180   &zoom=1.6  &y=0.8       camera: angle, closer, height it looks at
//     &fever                             in the rainbow light of Fever          &pose=joy    another pose
//     &only=pink,mint                    some of the colours                    &hair=bob    hairstyle (clothes only)
import * as THREE from 'three';
import { Dancer } from '../dancer/dancer.ts';
import { loadClothes, loadDancer, loadHair } from '../dancer/model.ts';
import { HAIR_COLOURS, hairOf, HAIRSTYLES, type Outfit, pieces, SLOTS } from '../dancer/wardrobe.ts';
import { wearFrom } from './wear.ts';

const q = new URLSearchParams(location.search);
const num = (name: string, or: number) => Number(q.get(name) ?? or);
const outfit = wearFrom(q), id = q.get('colours');
const slot = SLOTS.find((s) => pieces(s).some((p) => p.id === id));
if (id && !slot) throw new Error(`no piece "${id}"`);
const only = q.get('only')?.split(',');
const colours = (slot ? pieces(slot).find((p) => p.id === id)!.colours : HAIR_COLOURS).filter((c) => !only || only.includes(c.id));
const styles = slot ? [hairOf(outfit).style] : HAIRSTYLES;
if (slot) outfit.worn[slot] = id!;
if (slot === 'top') outfit.worn.dress = 'none';
if (slot === 'bottom') outfit.under = id!;

const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setScissorTest(true);
const file = await loadDancer(), clothes = await loadClothes(outfit);
const dancers = await Promise.all(styles.map(async (style) => {
  const d = new Dancer(file, await loadHair(style.id), style), scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1840');
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2c2766', transparent: true, opacity: 0.6 }));
  floor.position.y = -0.002;
  scene.add(d.group, d.reflection, ...d.shadowMeshes, floor);
  d.wear(outfit, clothes);
  return { d, scene };
}));
/** What a cell shows: which dancer, from where, wearing what. */
const cells = colours.flatMap((c) => (slot ? [0, 90, 180] : dancers.map(() => 0)).map((turn, i) => ({
  ...dancers[slot ? 0 : i], turn, name: slot ? c.name : `${c.name}, ${HAIRSTYLES[i].name}`,
  worn: (slot ? { ...outfit, colours: { ...outfit.colours, [id!]: c.id } } : { ...outfit, hairColour: c.id }) satisfies Outfit,
})));
// Whole colours stay together in a row when several fit next to each other.
const cols = slot ? 6 : dancers.length, rows = Math.ceil(cells.length / cols), w = innerWidth / cols, h = w * num('tall', slot ? 1.3 : 1);
renderer.setSize(innerWidth, h * rows);
const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 30);
cam.zoom = num('zoom', slot ? 1 : 1.9);
const y = num('y', slot ? 0.92 : 1.24);
cells.forEach(({ d, scene, turn, name, worn }, i) => {
  const a = ((num('yaw', 0) + turn) * Math.PI) / 180;
  cam.position.set(Math.sin(a) * 4.9, Math.max(0.15, y + 0.3), Math.cos(a) * 4.9);
  cam.lookAt(0, y, 0);
  cam.updateProjectionMatrix();
  d.viewer.copy(cam.position);
  d.wear(worn);
  d.setLook(new THREE.Color('#58e6ff'), new THREE.Color('#ff7ccd'), q.has('fever') ? 1 : 0);
  d.freeze(q.get('pose') ?? 'neutral', 1 + i, 0.1);
  for (let k = 1; k <= 60; k++) {
    // A hit on the last frame, when the hair has settled.
    if (k === 60 && q.has('fever')) d.pulse(1);
    d.update(1 + i + k / 60, 0.5, 1 / 60, 0.3);
  }
  const at = { x: (i % cols) * w, y: Math.floor(i / cols) * h };
  renderer.setViewport(at.x, (rows - 1) * h - at.y, w, h);
  renderer.setScissor(at.x, (rows - 1) * h - at.y, w - 1, h - 1);
  renderer.render(scene, cam);
  const s = document.createElement('span');
  s.textContent = name;
  s.style.cssText = `left:${at.x}px;top:${at.y + 4}px;width:${w}px`;
  document.querySelector('#labels')!.append(s);
});
document.title = 'ready';
