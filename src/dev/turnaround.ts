// The model sheets' views of the dancer at their own scale, to compare with art/dancer/sheet-clothes.jpg, with sheet-dress.jpg when she wears the
// dress, sheet-athletic.jpg when she wears the sports top or the shorts, or with sheet.jpg when she wears nothing over her own clothes. Open /dev-poses.html?turnaround while running `npm run dev`.
//   &wear=... &hair=...   clothes and hair, as in poses.ts
//   &over        lays the sheet over it, half see-through      &mood=joy  another expression, &blink closes the eyes
//   &turn=28     another camera angle for the 3/4 view, &head=13 how far her head turns back towards us in it
//   &at=33,0,440,4  one view: camera turn in degrees, middle column from her axis, middle row, zoom
//   &up=12.5     with &at: looks down at her that steeply, as the game does and as sheet-dress.jpg draws her feet and hem
import * as THREE from 'three';
import type { Mood } from '../dancer/face.ts';
import { look } from '../dancer/materials.ts';
import { DancerModel, loadClothes, loadDancer, loadHair } from '../dancer/model.ts';
import { hairOf } from '../dancer/wardrobe.ts';
import athleticSheet from '../../art/dancer/sheet-athletic.jpg?url';
import bareSheet from '../../art/dancer/sheet.jpg?url';
import clothesSheet from '../../art/dancer/sheet-clothes.jpg?url';
import dressSheet from '../../art/dancer/sheet-dress.jpg?url';
import { wearFrom } from './wear.ts';

const q = new URLSearchParams(location.search);
const W = 2576, H = 1449;
const M = 1.6 / 1112;
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor('#f2f0e4');
renderer.autoClear = false;
renderer.clear();
renderer.setScissorTest(true);
const outfit = wearFrom(q);
const { style } = hairOf(outfit);
const model = new DancerModel(await loadDancer(), await loadHair(style.id), style.shadows);
model.wear(outfit, await loadClothes(outfit));
const { top, dress, bottom } = outfit.worn;
const sheet = dress !== 'none' ? dressSheet : top === 'sports' || bottom === 'shorts' ? athleticSheet : Object.values(outfit.worn).every((p) => p === 'none') ? bareSheet : clothesSheet;
look.uStage.value = 0;
const scene = new THREE.Scene();
scene.add(model.group);
scene.updateMatrixWorld(true);

/** Column where x = z = 0 falls, row of the floor, turn of the camera, area, zoom. */
const VIEWS: [number, number, number, [number, number, number, number], number][] = [
  [350, 1338, 0, [60, 160, 580, 1190], 1], [870, 1338, Number(q.get('turn') ?? 33), [645, 160, 470, 1190], 1], [1290, 1338, 90, [1120, 160, 370, 1190], 1], [1731, 1338, 180, [1455, 160, 560, 1190], 1],
  [2272, 2127, 0, [2042, 160, 462, 548], 1.71], [2216, 2707, 90, [2042, 740, 462, 598], 1.71],
];
const at = q.get('at')?.split(',').map(Number);
if (at) VIEWS.splice(0, VIEWS.length, [W / 2 - at[1] * at[3], H / 2 + (1338 - at[2]) * at[3], at[0], [0, 0, W, H], at[3]]);
/** In the 3/4 drawing her head is turned further towards us than her body. */
function turnHead(degrees: number) {
  const pivot = model.rest.get('head')!;
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (degrees * Math.PI) / 180);
  for (const [name, bone] of model.bones) {
    if (!model.isHair(name)) continue;
    bone.quaternion.copy(spin);
    bone.position.copy(model.rest.get(name)!).sub(pivot).applyQuaternion(spin).add(pivot);
  }
  scene.updateMatrixWorld(true);
}
for (const [cx, floor, turn, [x, y, w, h], zoom] of VIEWS) {
  turnHead(at ? Number(q.get('head') ?? 0) : turn === VIEWS[1][2] ? Number(q.get('head') ?? 13) : 0);
  model.face.draw((q.get('mood') ?? 'smile') as Mood, q.has('blink'), 0, Math.max(0, Math.sin(((turn - (at ? 0 : turn === VIEWS[1][2] ? 13 : 0)) * Math.PI) / 180) * 2 - 1));
  const m = M / zoom;
  const a = (turn * Math.PI) / 180;
  const cam = new THREE.OrthographicCamera((x - cx) * m, (x + w - cx) * m, (floor - y) * m, (floor - y - h) * m, 0.1, 20);
  const up = at ? (Number(q.get('up') ?? 0) * Math.PI) / 180 : 0, pivot = at ? (1338 - at[2]) * M : 0;
  if (up) cam.top = H * m / 2, cam.bottom = -cam.top, cam.updateProjectionMatrix();
  cam.position.set(Math.sin(a) * Math.cos(up) * 6, up ? pivot + Math.sin(up) * 6 : 0, Math.cos(a) * Math.cos(up) * 6);
  cam.lookAt(0, up ? pivot : 0, 0);
  renderer.setViewport(x, H - y - h, w, h);
  renderer.setScissor(x, H - y - h, w, h);
  renderer.clearDepth();
  renderer.render(scene, cam);
}
canvas.style.width = q.has('fit') ? '100vw' : `${W}px`;
if (q.has('over')) {
  const img = Object.assign(new Image(), { src: sheet });
  img.style.cssText = `position:absolute;left:0;top:0;width:${W}px;opacity:.5`;
  document.body.append(img);
  await img.decode();
}
document.title = 'ready';
