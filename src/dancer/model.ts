import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from './dancer.glb?url';
import { Face } from './face.ts';
import { type Dye, faceMaterial, newDye, outline, toon, type ToonOptions } from './materials.ts';
import { defaultOutfit, type Outfit, pieces, SLOTS, worn } from './wardrobe.ts';

type Look = ToonOptions & { /** Has an outline, and this is its inner side (materials.ts). */ inside?: Parameters<typeof outline> };
const SKIN: Look = { shade: '#e5cec9', edge: 0.24, inside: ['#ddb2a1', 0.7] };
const CREAM: Look = { shade: '#e5dcd2', edge: 0.3, inside: ['#cfbfab', 0.7] };
const LINES: Look = { flat: true };

/** How each mesh of dancer.glb is shaded. Colours are in the file; shadow tones were measured on the sheet. */
const LOOKS: Record<string, Look> = {
  skin: SKIN, skin_top: SKIN, skin_bottom: SKIN, skin_shoes: SKIN,
  /** Flat, as on the sheet; its shadows are painted. */
  headskin: { edge: -2, inside: ['#ddb2a1', 0.7] },
  cami: CREAM, shorts: CREAM,
  soles: { shade: '#d9d3ca', edge: 0.2, inside: ['#bdb3a5', 0.7, false, true] },
  /** The large sheet of hair, and the separate locks on it. */
  mane: { shade: '#eaddd5', edge: 0.14, inside: ['#cdb190', 0.45, true] },
  locks: { shade: '#eaddd5', edge: 0.14, inside: ['#cdb190', 0.7, true] },
  lines: LINES, lines_top: LINES, lines_bottom: LINES, lines_shoes: LINES,
};
/** The same for meshes that take the colour the player chose. */
const DYED: Record<string, { edge?: number; flat?: boolean }> = {
  tee: { edge: 0.54 }, tee_lines: { flat: true }, pants: { edge: 0.46 }, pants_lines: { flat: true }, sneakers: { edge: 0.4 }, sneakers_lines: { flat: true },
};

export interface DancerFile { meshes: Map<string, THREE.BufferGeometry>; bones: Map<string, THREE.Vector3> }

let file: Promise<DancerFile> | null = null;

/** Downloads the dancer once. After a failure the next call tries again. */
export function loadDancer(): Promise<DancerFile> {
  file ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    const out: DancerFile = { meshes: new Map(), bones: new Map() };
    scene.updateMatrixWorld(true);
    let skeleton: THREE.Skeleton | null = null;
    scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      skeleton = o.skeleton;
      out.meshes.set(o.name, o.geometry);
    });
    for (const b of skeleton!.bones) out.bones.set(b.name, b.getWorldPosition(new THREE.Vector3()));
    return out;
  });
  file.catch(() => { file = null; });
  return file;
}

/** The part of a mesh that gets an outline. Without ink a triangle would still show from behind, through an open end. */
function inked(geo: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) out.setAttribute(name, a);
  const ink = geo.attributes.color, index = geo.index!, keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.some((v) => ink.getW(v) > 0.01)) keep.push(...t);
  }
  out.setIndex(keep);
  return out;
}

const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);

/** The dancer's meshes on a flat set of bones. A bone's position and rotation are absolute within `group`;
 *  at its rest position without rotation it leaves the model as it was built. */
export class DancerModel {
  readonly group = new THREE.Group();
  /** Mirror image below the floor. */
  readonly reflection = new THREE.Group();
  readonly face = new Face();
  readonly bones = new Map<string, THREE.Bone>();
  readonly rest: ReadonlyMap<string, THREE.Vector3>;
  /** Everything drawn for a mesh of the file: itself, its outline and its mirror image. */
  private readonly parts = new Map<string, THREE.Object3D[]>();
  private readonly dyes = new Map<string, Dye>();

  constructor({ meshes, bones }: DancerFile) {
    this.rest = bones;
    const list: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    for (const [name, at] of bones) {
      const b = new THREE.Bone();
      b.name = name;
      b.position.copy(at);
      list.push(b);
      inverses.push(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
      this.bones.set(name, b);
      this.group.add(b);
    }
    const skeleton = new THREE.Skeleton(list, inverses);
    const add = (geo: THREE.BufferGeometry, material: THREE.Material, mirrored = false) => {
      const m = new THREE.SkinnedMesh(geo, material);
      m.frustumCulled = false;
      if (mirrored) {
        // Detached skinning ends in world space, so the mirror matrix alone places the twin.
        m.bindMode = THREE.DetachedBindMode;
        m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
        m.matrixWorld.copy(MIRROR);
      }
      m.bind(skeleton, new THREE.Matrix4());
      (mirrored ? this.reflection : this.group).add(m);
      return m;
    };
    const looks = { ...LOOKS };
    for (const slot of SLOTS) for (const { id, meshes: names, colours } of pieces(slot)) {
      if (!colours.length) continue;
      const dye = newDye();
      this.dyes.set(id, dye);
      for (const name of names) if (name in DYED) looks[name] = { ...DYED[name], dye, inside: DYED[name].flat ? undefined : [dye, 0.7] };
    }
    for (const [name, o] of Object.entries(looks)) {
      const geo = meshes.get(name)!;
      const all = [add(geo, toon(o)), add(geo, toon(o, true), true)];
      if (o.inside) all.push(add(inked(geo), outline(...o.inside)));
      this.parts.set(name, all);
    }
    add(meshes.get('face')!, faceMaterial(this.face.texture)).renderOrder = 3;
    this.wear(defaultOutfit());
  }

  wear(outfit: Outfit) {
    for (const slot of SLOTS) {
      const { piece, colour } = worn(outfit, slot);
      for (const p of pieces(slot)) for (const name of p.meshes) for (const o of this.parts.get(name)!) o.visible = p === piece;
      const dye = this.dyes.get(piece.id);
      if (!colour || !dye) continue;
      dye.uMain.value.set(colour.main);
      dye.uDark.value.set(colour.dark);
      dye.uLine.value.set(colour.line);
    }
  }

  bone(name: string) {
    const b = this.bones.get(name);
    if (!b) throw new Error(`dancer.glb has no bone "${name}"`);
    return b;
  }
}
