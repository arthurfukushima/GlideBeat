import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from './dancer.glb?url';
import { Face } from './face.ts';
import { type Dye, faceMaterial, HAIR_TONES, type HairTone, newDye, newHairDye, outline, toon, type ToonOptions } from './materials.ts';
import { defaultOutfit, type HairColour, hairOf, type Outfit, pieces, SLOTS, worn } from './wardrobe.ts';

type Look = ToonOptions & { /** Has an outline, and this is its inner side (materials.ts). */ inside?: Parameters<typeof outline> };
const SKIN: Look = { shade: '#e5cec9', edge: 0.24, inside: ['#ddb2a1', 0.7] };
const CREAM: Look = { shade: '#e5dcd2', edge: 0.3, inside: ['#cfbfab', 0.7] };
const LINES: Look = { flat: true };

/** The colour of her hair right now. */
const HAIR = newHairDye();
const hairLook = (from: number, as: 'soft' | 'crisp' = 'soft'): Look => ({ shade: '#eaddd5', edge: 0.14, inside: [HAIR, from, true], hair: { dye: HAIR, as } });
const HAIR_LINES: Look = { flat: true, hair: { dye: HAIR, as: 'lines' } };

/** How each mesh of dancer.glb is shaded. Colours are in the file; shadow tones were measured on the sheet. */
const LOOKS: Record<string, Look> = {
  skin: SKIN, skin_top: SKIN, skin_bottom: SKIN, skin_shoes: SKIN,
  /** Flat, as on the sheet; its shadows are painted. */
  headskin: { edge: -2, inside: ['#ddb2a1', 0.7], scalp: HAIR },
  fringe: hairLook(0.7), fringe_lines: HAIR_LINES,
  cami: CREAM, shorts: CREAM,
  soles: { shade: '#d9d3ca', edge: 0.2, inside: ['#bdb3a5', 0.7, false, true] },
  lines: LINES, lines_top: LINES, lines_bottom: LINES, lines_shoes: LINES,
};
/** And each mesh of a hairstyle's file: the hair on the head, separate locks and tails, the drawn lines, hair ties. */
const hairLooks = (as: 'soft' | 'crisp'): Record<string, Look> => ({
  mane: hairLook(0.45, as), locks: hairLook(0.7, as), lines: HAIR_LINES, ties: { shade: '#b9aaa4', edge: 0.1, inside: ['#5a4035', 0.7] },
});
/** The same for meshes that take the colour the player chose. */
const DYED: Record<string, { edge?: number; flat?: boolean }> = {
  tee: { edge: 0.54 }, tee_lines: { flat: true }, pants: { edge: 0.46 }, pants_lines: { flat: true }, sneakers: { edge: 0.4 }, sneakers_lines: { flat: true },
};

export interface DancerFile { meshes: Map<string, THREE.BufferGeometry>; bones: Map<string, THREE.Vector3> }

const HAIR_FILES = import.meta.glob<string>('./hair/*.glb', { query: '?url', import: 'default', eager: true });
const files = new Map<string, Promise<DancerFile>>();

/** The dancer without the part of her hair that can change. */
export const loadDancer = () => load(url);
/** A hairstyle by its id in wardrobe.ts. */
export const loadHair = (id: string) => load(HAIR_FILES[`./hair/${id}.glb`]);

/** Downloads a file once. After a failure the next call tries again. */
function load(from: string): Promise<DancerFile> {
  const known = files.get(from);
  if (known) return known;
  const file = new GLTFLoader().loadAsync(from).then(({ scene }) => {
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
  files.set(from, file);
  file.catch(() => files.delete(from));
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
  readonly rest: Map<string, THREE.Vector3>;
  /** Everything drawn for a mesh of the file: itself, its outline and its mirror image. */
  private readonly parts = new Map<string, THREE.Object3D[]>();
  private readonly dyes = new Map<string, Dye>();
  /** What belongs to the hairstyle she has now, and goes with it. */
  private hair: { bones: string[]; parts: THREE.SkinnedMesh[] } = { bones: [], parts: [] };

  constructor({ meshes, bones }: DancerFile, hair: DancerFile, shadows: 'soft' | 'crisp') {
    this.rest = new Map(bones);
    const skeleton = this.skeleton(bones);
    const draw = (geo: THREE.BufferGeometry, o: Look) => this.draw(geo, o, skeleton);
    const looks = { ...LOOKS };
    for (const slot of SLOTS) for (const { id, meshes: names, colours } of pieces(slot)) {
      if (!colours.length) continue;
      const dye = newDye();
      this.dyes.set(id, dye);
      for (const name of names) if (name in DYED) looks[name] = { ...DYED[name], dye, inside: DYED[name].flat ? undefined : [dye, 0.7] };
    }
    for (const [name, o] of Object.entries(looks)) {
      this.parts.set(name, draw(meshes.get(name)!, o));
    }
    this.add(meshes.get('face')!, faceMaterial(this.face.texture), skeleton).renderOrder = 3;
    this.setHair(hair, shadows);
    this.wear(defaultOutfit());
  }

  /** Bones at rest for those of a file. One she already has is shared. */
  private skeleton(bones: Map<string, THREE.Vector3>) {
    const list = [...bones].map(([name, at]) => {
      const known = this.bones.get(name);
      if (known) return known;
      const b = new THREE.Bone();
      b.name = name;
      b.position.copy(at);
      this.bones.set(name, b);
      this.group.add(b);
      return b;
    });
    return new THREE.Skeleton(list, [...bones.values()].map((at) => new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)));
  }

  private add(geo: THREE.BufferGeometry, material: THREE.Material, skeleton: THREE.Skeleton, mirrored = false) {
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
  }

  /** A mesh with its mirror image and outline. */
  private draw(geo: THREE.BufferGeometry, o: Look, skeleton: THREE.Skeleton) {
    const all = [this.add(geo, toon(o), skeleton), this.add(geo, toon(o, true), skeleton, true)];
    if (o.inside) all.push(this.add(inked(geo), outline(...o.inside), skeleton));
    return all;
  }

  /** Swaps the hairstyle. `shadows`: how they are stored (wardrobe.ts). */
  setHair({ meshes, bones }: DancerFile, shadows: 'soft' | 'crisp') {
    for (const m of this.hair.parts) {
      m.removeFromParent();
      (m.material as THREE.Material).dispose();
    }
    for (const name of this.hair.bones) {
      this.bones.get(name)!.removeFromParent();
      this.bones.delete(name);
      this.rest.delete(name);
    }
    const own = [...bones.keys()].filter((name) => !this.bones.has(name));
    for (const name of own) this.rest.set(name, bones.get(name)!);
    const skeleton = this.skeleton(bones), looks = hairLooks(shadows);
    this.hair = { bones: own, parts: [...meshes].flatMap(([name, geo]) => this.draw(geo, looks[name], skeleton)) };
  }

  isHair(bone: string) {
    return /^(head|lock|ahoge)/.test(bone) || this.hair.bones.includes(bone);
  }

  private dyeHair(colour: HairColour) {
    for (const [tone, uniform] of Object.entries(HAIR_TONES)) HAIR[uniform].value.set(colour[tone as HairTone]);
  }

  wear(outfit: Outfit) {
    this.dyeHair(hairOf(outfit).colour);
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
