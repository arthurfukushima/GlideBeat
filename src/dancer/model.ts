import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from './dancer.glb?url';
import { Face } from './face.ts';
import { type Dye, faceMaterial, HAIR_TONES, type HairTone, look, newDye, newHairDye, outline, toon, type ToonOptions } from './materials.ts';
import { type Print, printTexture } from './print.ts';
import { SKIRTS } from './skirt.ts';
import { defaultOutfit, type HairColour, hairOf, meshesOf, type Outfit, type Piece, pieces, shown, SLOTS, visible } from './wardrobe.ts';

type Look = ToonOptions & { /** Has an outline, and this is its inner side (materials.ts). */ inside?: Parameters<typeof outline> };
const SKIN: Look = { shade: '#e5cec9', edge: 0.24, inside: ['#ddb2a1', 0.7] };
const CREAM: Look = { shade: '#e5dcd2', edge: 0.3, inside: ['#cfbfab', 0.7] };
const LINES: Look = { flat: true };
const METAL: Look = { shade: '#a89f99', edge: 0.35, inside: ['#5b5550', 0.7, false, true] };

/** The colour of her hair right now. */
const HAIR = newHairDye();
const hairLook = (from: number, as: 'soft' | 'crisp' = 'soft'): Look => ({ shade: '#eaddd5', edge: 0.14, inside: [HAIR, from, true], hair: { dye: HAIR, as } });
const HAIR_LINES: Look = { flat: true, hair: { dye: HAIR, as: 'lines' } };

/** How each mesh of dancer.glb and of the clothes with their own file is shaded. Colours are in the file; shadow tones were measured on the sheet. */
const LOOKS: Record<string, Look> = {
  skin_ankles: SKIN, skin_shoes: SKIN, sandals_foot: SKIN, waist_skin: SKIN, short_pants_skin: SKIN,
  /** Flat, as on the sheet; its shadows are painted. */
  headskin: { edge: -2, inside: ['#ddb2a1', 0.7], scalp: HAIR },
  fringe: hairLook(0.7), fringe_lines: HAIR_LINES,
  cami: CREAM, cami_hem: CREAM, cream_waist: CREAM,
  short_pants_shade: LINES, short_pants_metal: METAL, gloves_metal: METAL, suspenders_metal: { ...METAL, over: true }, suspenders_tee_metal: { ...METAL, over: true },
  soles: { shade: '#d9d3ca', edge: 0.2, inside: ['#bdb3a5', 0.7, false, true] },
  boots_soles: { shade: '#c4b9b2', edge: 0.2, inside: ['#2a211d', 0.7, false, true] },
  lines: LINES, lines_top: LINES, lines_shoulders: LINES, lines_bottom: LINES, lines_ankles: LINES, lines_shoes: LINES, sandals_lines: LINES, lines_hem: LINES, waist_lines: LINES,
};
/** And each mesh of a hairstyle's file: the hair on the head, separate locks and tails, the drawn lines, hair ties. */
const hairLooks = (as: 'soft' | 'crisp'): Record<string, Look> => ({
  mane: hairLook(0.45, as), locks: hairLook(0.7, as), lines: HAIR_LINES, ties: { shade: '#b9aaa4', edge: 0.1, inside: ['#5a4035', 0.7] },
});
/** The same for meshes that take the colour the player chose. A piece with a print in its file has it on all of them. */
const DYED: Record<string, Pick<ToonOptions, 'edge' | 'flat' | 'over' | 'accent' | 'brown'>> = {
  tee: { edge: 0.54 }, tee_lines: { flat: true }, tee_hem: { edge: 0.54 }, tee_hem_lines: { flat: true }, tee_tucked: { edge: 0.54 }, tee_tucked_lines: { flat: true },
  sports: { edge: 0.5, brown: true }, sports_edge: { edge: 0.46, brown: true, accent: 'own' }, sports_lines: { flat: true },
  pants: { edge: 0.46 }, pants_top: { edge: 0.46 }, pants_waist: { edge: 0.46 }, pants_lines: { flat: true }, pants_top_lines: { flat: true }, pants_waist_lines: { flat: true }, sneakers: { edge: 0.4 }, sneakers_lines: { flat: true },
  short_pants: { edge: 0.42, brown: true }, short_pants_lines: { flat: true, brown: true }, short_pants_leather: { edge: 0.42, brown: true, accent: 'own' },
  suspenders: { edge: 0.42, over: true, brown: true, accent: 'own' }, suspenders_tee: { edge: 0.42, over: true, brown: true, accent: 'own' },
  sundress: { edge: 0.5, brown: true }, sandals: { edge: 0.4, brown: true }, sandals_soles: { edge: 0.3, brown: true, accent: 'like' },
  boots: { edge: 0.36, brown: true }, boots_shaft: { edge: 0.36, brown: true }, boots_slim: { edge: 0.36, brown: true }, boots_lines: { flat: true, brown: true }, boots_shaft_lines: { flat: true, brown: true }, boots_slim_lines: { flat: true, brown: true },
  boots_shine: { flat: true, accent: 'shine' },
  boots_laces: { edge: 0.6, brown: true, accent: 'own' }, boots_shaft_laces: { edge: 0.6, brown: true, accent: 'own' }, boots_slim_laces: { edge: 0.6, brown: true, accent: 'own' }, boots_socks: { edge: 0.36, brown: true, accent: 'own' },
  gloves: { edge: 0.42, brown: true }, gloves_lines: { flat: true, brown: true }, gloves_bands: { edge: 0.42, brown: true, accent: 'own' },
};

export interface DancerFile { meshes: Map<string, THREE.BufferGeometry>; bones: Map<string, THREE.Vector3>; print?: Print }
/** Files of clothes, by the id of the piece. */
export type Clothes = Map<string, DancerFile>;

const HAIR_FILES = import.meta.glob<string>('./hair/*.glb', { query: '?url', import: 'default', eager: true });
const CLOTHES_FILES = import.meta.glob<string>('./clothes/*.glb', { query: '?url', import: 'default', eager: true });
const files = new Map<string, Promise<DancerFile>>();

/** The dancer without the part of her hair that can change. */
export const loadDancer = () => load(url);
/** A hairstyle by its id in wardrobe.ts. */
export const loadHair = (id: string) => load(HAIR_FILES[`./hair/${id}.glb`]);
/** A piece that is not in dancer.glb. */
export const loadPiece = ({ id }: Piece) => load(CLOTHES_FILES[`./clothes/${id}.glb`]);
/** All such pieces she shows in an outfit, as far as they could be downloaded. Always in the same order, which decides what is drawn first where two of them touch. */
export async function loadClothes(outfit: Outfit): Promise<Clothes> {
  const files = await Promise.all(shown(outfit).filter(({ piece }) => piece.file).map(async ({ piece }) => [piece.id, await loadPiece(piece).catch(() => null)] as const));
  return new Map(files.filter((f): f is [string, DancerFile] => !!f[1]));
}

/** Downloads a file once. After a failure the next call tries again. */
function load(from: string): Promise<DancerFile> {
  const known = files.get(from);
  if (known) return known;
  const file = new GLTFLoader().loadAsync(from).then(unpack);
  files.set(from, file);
  file.catch(() => files.delete(from));
  return file;
}

/** The meshes and bones of a file that has been read. */
export function unpack({ scene }: { scene: THREE.Group }): DancerFile {
  const out: DancerFile = { meshes: new Map(), bones: new Map(), print: scene.userData.print };
  scene.updateMatrixWorld(true);
  let skeleton: THREE.Skeleton | null = null;
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    skeleton = o.skeleton;
    out.meshes.set(o.name, o.geometry);
  });
  for (const b of skeleton!.bones) out.bones.set(b.name, b.getWorldPosition(new THREE.Vector3()));
  return out;
}

const outlines = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The part of a mesh that gets an outline. Without ink a triangle would still show from behind, through an open end. */
function inked(geo: THREE.BufferGeometry) {
  const known = outlines.get(geo);
  if (known) return known;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) out.setAttribute(name, a);
  const ink = geo.attributes.color, index = geo.index!, keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.some((v) => ink.getW(v) > 0.01)) keep.push(...t);
  }
  out.setIndex(keep);
  outlines.set(geo, out);
  return out;
}

/** What a mesh is drawn with. */
interface Paint { body: THREE.Material; mirrored: THREE.Material; contour?: THREE.Material }
const paint = (o: Look): Paint => ({ body: toon(o), mirrored: toon(o, true), contour: o.inside && outline(o.inside[0], o.inside[1], o.inside[2], o.inside[3], o.inside[4]) });

const v = new THREE.Vector3(), w = new THREE.Vector3();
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
  /** 1 while she wears a skirt (materials.ts). */
  private readonly skirt = { value: 0 };
  /** The same for whatever leaves her armpits bare. */
  private readonly armpits = { value: 0 };
  private readonly arms = { value: new THREE.Vector2() };
  /** What belongs to the hairstyle she has now, and goes with it. */
  private hair?: ReturnType<DancerModel['attach']>;
  /** Hairstyles share these, so a new one shows without compiling shaders again. */
  private readonly hairPaint = new Map<string, Paint>();

  constructor({ meshes, bones }: DancerFile, hair: DancerFile, shadows: 'soft' | 'crisp') {
    this.rest = new Map(bones);
    const skeleton = this.skeleton(bones);
    for (const slot of SLOTS) for (const { id, colours } of pieces(slot)) if (colours.length) this.dyes.set(id, newDye());
    for (const [name, o] of Object.entries(this.looks())) {
      const geo = meshes.get(name);
      if (geo) this.parts.set(name, this.draw(geo, paint(o), skeleton));
    }
    this.add(meshes.get('face')!, faceMaterial(this.face.texture), skeleton).renderOrder = 3;
    this.setHair(hair, shadows);
    this.wear(defaultOutfit());
  }

  /** The look of every mesh, with the colours of the clothes she has. */
  private looks(print?: THREE.Texture) {
    const looks: Record<string, Look> = { ...LOOKS, skin: { ...SKIN, armpits: this.armpits }, skin_hands: { ...SKIN, armpits: this.armpits }, skin_top: { ...SKIN, armpits: this.armpits }, skin_fold: { ...SKIN, armpits: this.armpits }, skin_vest: { ...SKIN, armpits: this.armpits }, skin_sports: { ...SKIN, armpits: this.armpits }, skin_bottom: { ...SKIN, skirt: this.skirt }, skin_seat: { ...SKIN, skirt: this.skirt }, shorts: { ...CREAM, skirt: this.skirt }, shorts_top: { ...CREAM, skirt: this.skirt }, lines_bottom: { ...LINES, skirt: this.skirt }, lines_legs: { ...LINES, skirt: this.skirt } };
    for (const slot of SLOTS) for (const piece of pieces(slot)) {
      const dye = this.dyes.get(piece.id);
      if (dye) for (const name of meshesOf(piece)) if (name in DYED) looks[name] = { ...DYED[name], dye, print, arms: name in SKIRTS ? this.arms : undefined, inside: DYED[name].flat ? undefined : [dye, 0.7, false, !DYED[name].brown, name in SKIRTS] };
    }
    return looks;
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
  private draw(geo: THREE.BufferGeometry, { body, mirrored, contour }: Paint, skeleton: THREE.Skeleton) {
    const all = [this.add(geo, body, skeleton), this.add(geo, mirrored, skeleton, true)];
    if (contour) all.push(this.add(inked(geo), contour, skeleton));
    return all;
  }

  /** Adds the meshes of another file, and the bones it brings along. */
  private attach({ meshes, bones }: DancerFile, painted: (name: string) => Paint) {
    const own = [...bones.keys()].filter((name) => !this.bones.has(name));
    for (const name of own) this.rest.set(name, bones.get(name)!);
    const skeleton = this.skeleton(bones);
    return { bones: own, skeleton, parts: new Map([...meshes].map(([name, geo]) => [name, this.draw(geo, painted(name), skeleton)])) };
  }

  /** Swaps the hairstyle. `shadows`: how they are stored (wardrobe.ts). */
  setHair(file: DancerFile, shadows: 'soft' | 'crisp') {
    for (const m of [...(this.hair?.parts.values() ?? [])].flat()) m.removeFromParent();
    this.hair?.skeleton.dispose();
    for (const name of this.hair?.bones ?? []) {
      this.bones.get(name)!.removeFromParent();
      this.bones.delete(name);
      this.rest.delete(name);
    }
    const looks = hairLooks(shadows);
    this.hair = this.attach(file, (name) => {
      const key = `${shadows} ${name}`, known = this.hairPaint.get(key) ?? paint(looks[name]);
      this.hairPaint.set(key, known);
      return known;
    });
  }

  isHair(bone: string) {
    return /^(head|lock|ahoge)/.test(bone) || !!this.hair?.bones.includes(bone);
  }

  private dyeHair(colour: HairColour) {
    for (const [tone, uniform] of Object.entries(HAIR_TONES)) HAIR[uniform].value.set(colour[tone as HairTone]);
    this.face.brows = colour.brow;
  }

  /** `clothes`: the files of pieces she hasn't worn before (loadClothes). She keeps them. */
  wear(outfit: Outfit, clothes: Clothes = new Map()) {
    this.dyeHair(hairOf(outfit).colour);
    for (const file of clothes.values()) {
      if ([...file.meshes.keys()].every((name) => this.parts.has(name))) continue;
      const looks = this.looks(file.print && printTexture(file.print));
      for (const [name, all] of this.attach(file, (name) => paint(looks[name])).parts) this.parts.set(name, all);
    }
    const now = shown(outfit), meshes = new Set(visible(outfit));
    for (const name of meshes) if (!this.parts.has(name)) throw new Error(`mesh "${name}" has not been loaded`);
    for (const slot of SLOTS) for (const p of pieces(slot)) for (const name of meshesOf(p)) for (const o of this.parts.get(name) ?? []) o.visible = meshes.has(name);
    this.skirt.value = now.some(({ piece }) => piece.skirt) ? 1 : 0;
    this.armpits.value = now.some(({ piece }) => piece.skirt || piece.is?.includes('short')) ? 1 : 0;
    for (const { piece, colour } of now) {
      const dye = this.dyes.get(piece.id);
      if (!colour || !dye) continue;
      dye.uMain.value.set(colour.main);
      dye.uDark.value.set(colour.dark);
      dye.uLine.value.set(colour.line);
      dye.uAccent.value.set(colour.accent ?? colour.main);
      dye.uInk.value.set(colour.ink ?? look.uInk.value);
    }
  }

  /** What a dress has to know once she is in her pose: how far her arms are from hanging. */
  dressed() {
    this.arms.value.set(...(['L', 'R'].map((side) => {
      const [arm, fore] = [`arm${side}`, `fore${side}`], hangs = v.subVectors(this.rest.get(fore)!, this.rest.get(arm)!).normalize().applyQuaternion(this.bone('chest').quaternion);
      return THREE.MathUtils.smoothstep(1 - hangs.dot(w.subVectors(this.bone(fore).position, this.bone(arm).position).normalize()), 0.005, 0.02);
    }) as [number, number]));
  }

  bone(name: string) {
    const b = this.bones.get(name);
    if (!b) throw new Error(`dancer.glb has no bone "${name}"`);
    return b;
  }
}
