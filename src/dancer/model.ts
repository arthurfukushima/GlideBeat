import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from './dancer.glb?url';
import { Face } from './face.ts';
import { Joined, rimOf } from './joined.ts';
import { CLOTH_INK, type Contour, type Dye, type Dyeing, dyeMesh, faceMaterial, HAIR_TONES, type HairTone, look, newDye, newHairDye, newTones, outline, outlines, type Tones, toon, type ToonOptions, toons, type Worn } from './materials.ts';
import { type Print, printTexture } from './print.ts';
import { SKIRTS } from './skirt.ts';
import { defaultOutfit, type HairColour, hairOf, meshesOf, type Outfit, type Piece, pieces, shown, SLOTS, visible } from './wardrobe.ts';

/** Lines and what else is flat have no outline. */
type Look = ToonOptions & { contour?: Contour };
const rim = (inside: string, cloth = false): Contour => ({ inside: { value: new THREE.Color(inside) }, ...(cloth && { ink: { value: CLOTH_INK } }) });
const SKIN: Look = { shade: '#e5cec9', edge: 0.24, contour: rim('#ddb2a1') };
const CREAM: Look = { shade: '#e5dcd2', edge: 0.3, contour: rim('#cfbfab') };
const LINES: Look = { flat: true };
const METAL: Look = { shade: '#a89f99', edge: 0.35, contour: rim('#5b5550', true) };

/** The colour of her hair right now. */
const HAIR = newHairDye();
const hairLook = (from: number, as: 'soft' | 'crisp' = 'soft'): Look => ({ shade: '#eaddd5', edge: 0.14, contour: { inside: HAIR.uUnder, ink: HAIR.uInk, from, hair: true }, hair: { dye: HAIR, as } });
const HAIR_LINES: Look = { flat: true, hair: { dye: HAIR, as: 'lines' } };

/** How each mesh of dancer.glb and of the clothes with their own file is shaded. Colours are in the file; shadow tones were measured on the sheet. */
const LOOKS: Record<string, Look> = {
  skin_ankles: SKIN, skin_shoes: SKIN, sandals_foot: SKIN, waist_skin: SKIN, short_pants_skin: SKIN,
  /** Flat, as on the sheet; its shadows are painted. */
  headskin: { edge: -2, contour: rim('#ddb2a1'), scalp: HAIR },
  fringe: hairLook(0.7), fringe_lines: HAIR_LINES,
  cami: CREAM, cami_hem: CREAM, cream_waist: CREAM,
  short_pants_shade: LINES, short_pants_metal: METAL, gloves_metal: METAL, suspenders_metal: { ...METAL, over: true }, suspenders_tee_metal: { ...METAL, over: true },
  soles: { shade: '#d9d3ca', edge: 0.2, contour: rim('#bdb3a5', true) },
  boots_soles: { shade: '#c4b9b2', edge: 0.2, contour: rim('#2a211d', true) },
  lines: LINES, lines_top: LINES, lines_shoulders: LINES, lines_ankles: LINES, lines_shoes: LINES, sandals_lines: LINES, lines_hem: LINES, waist_lines: LINES,
  skin: SKIN, skin_hands: SKIN, skin_top: SKIN, skin_fold: SKIN, skin_vest: SKIN, skin_sports: SKIN,
  skin_bottom: { ...SKIN, legs: true }, skin_seat: { ...SKIN, legs: true }, shorts: { ...CREAM, legs: true }, shorts_top: { ...CREAM, legs: true }, lines_bottom: { ...LINES, legs: true }, lines_legs: { ...LINES, legs: true },
};
/** And each mesh of a hairstyle's file: the hair on the head, separate locks and tails, the drawn lines, hair ties. */
const hairLooks = (as: 'soft' | 'crisp'): Record<string, Look> => ({
  mane: hairLook(0.45, as), locks: hairLook(0.7, as), lines: HAIR_LINES, ties: { shade: '#b9aaa4', edge: 0.1, contour: rim('#5a4035') },
});
/** The same for meshes that take the colour the player chose. A piece with a print in its file has it on all of them. */
const DYED: Record<string, Pick<ToonOptions, 'edge' | 'flat' | 'over'> & Dyeing> = {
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

/** Every mesh that comes and goes with a piece, her skin under it too. The rest is always there. */
const CLOTHING = new Set(SLOTS.flatMap((slot) => pieces(slot).flatMap(meshesOf)));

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

/** A mesh with other triangles, or with other numbers for its bones. */
function changed(geo: THREE.BufferGeometry, index: THREE.BufferAttribute, skinIndex = geo.attributes.skinIndex) {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries({ ...geo.attributes, skinIndex })) out.setAttribute(name, a);
  return out.setIndex(index);
}

/** What a mesh is drawn with. */
interface Paint { body: THREE.Material; mirrored: THREE.Material; contour?: THREE.Material }
const paint = (o: Look): Paint => ({ body: toon(o), mirrored: toon(o, true), contour: o.contour && outline(o.contour) });
/** Whether a mesh is drawn together with others (joined.ts). Hair, prints and what lies on top of folds have shaders of their own. */
const joins = (name: string, o: Look) => !o.hair && !o.scalp && !o.over && !(name in SKIRTS);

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
  /** Every mesh she has, whether it shows or not: its shape, and the bones its points hang on, by the numbers they have there. */
  readonly meshes = new Map<string, { geometry: THREE.BufferGeometry; bones: string[] }>();
  /** The names of those that show. */
  shows: ReadonlySet<string> = new Set();
  /** Meshes drawn as one: skin and other fixed colours, lines on them, what players can dye, and lines on that. */
  private readonly joined: { all: Joined; drawn: THREE.Object3D[] }[];
  /** Everything drawn for each of the others: itself, its outline and its mirror image. */
  private readonly alone = new Map<string, THREE.Object3D[]>();
  private readonly dyes = new Map<string, Dye>();
  /** What the meshes of a piece are drawn in, by their names. */
  private readonly tones = new Map<string, { of: Dye; to: Tones }>();
  private readonly worn: Worn = { uSkirt: { value: 0 }, uArmpits: { value: 0 } };
  /** All bones but those of her hair. New ones are added when a piece brings them along. */
  private readonly body = new THREE.Skeleton([], []);
  private readonly arms = { value: new THREE.Vector2() };
  /** What belongs to the hairstyle she has now, and goes with it. */
  private hair?: { bones: string[]; skeleton: THREE.Skeleton; drawn: THREE.Object3D[] };
  /** Hairstyles share these, so a new one shows without compiling shaders again. */
  private readonly hairPaint = new Map<string, Paint>();

  constructor(file: DancerFile, hair: DancerFile, shadows: 'soft' | 'crisp') {
    this.rest = new Map(file.bones);
    for (const slot of SLOTS) for (const { id, colours } of pieces(slot)) if (colours.length) this.dyes.set(id, newDye());
    const looks = Object.entries(this.looks()).filter(([name, o]) => joins(name, o));
    this.joined = [[false, false], [false, true], [true, false], [true, true]].map(([dyed, flat]) => {
      const mine = looks.filter(([, o]) => !!o.dye === dyed && !!o.flat === flat), all = new Joined(mine.map(([name]) => name)), parts = mine.map(([, o]) => o);
      return { all, drawn: this.draw(all.shape, all.rim, { body: toons(parts, this.worn), mirrored: toons(parts, this.worn, true), contour: flat ? undefined : outlines(parts.map((o) => o.contour!)) }, this.body) };
    });
    this.attach(file);
    this.add(file.meshes.get('face')!, faceMaterial(this.face.texture), this.body).renderOrder = 3;
    this.setHair(hair, shadows);
    this.wear(defaultOutfit());
  }

  /** The look of every mesh, with the colours of the clothes she has. */
  private looks(print?: THREE.Texture) {
    const looks: Record<string, Look> = { ...LOOKS };
    for (const slot of SLOTS) for (const piece of pieces(slot)) {
      const of = this.dyes.get(piece.id);
      if (of) for (const name of meshesOf(piece)) if (name in DYED) {
        const { to } = this.tones.get(name) ?? { to: newTones() }, { edge, flat, over } = DYED[name], skirt = name in SKIRTS;
        this.tones.set(name, { of, to });
        looks[name] = { edge, flat, over, dye: to, ...(skirt && { print, arms: this.arms }), contour: flat ? undefined : { inside: to.uInside, ink: to.uInk, skirt } };
      }
    }
    return looks;
  }

  /** Bones at rest for those of a file, added to a skeleton. One she already has is shared. Returns the number each of them has there. */
  private hang(bones: Map<string, THREE.Vector3>, skeleton: THREE.Skeleton) {
    const known = skeleton.bones.length, numbers = [...bones].map(([name, at]) => {
      const bone = this.bones.get(name) ?? new THREE.Bone(), number = skeleton.bones.indexOf(bone);
      if (number >= 0) return number;
      if (!this.bones.has(name)) {
        bone.name = name;
        bone.position.copy(at);
        this.bones.set(name, bone);
        this.group.add(bone);
      }
      skeleton.boneInverses.push(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
      return skeleton.bones.push(bone) - 1;
    });
    if (skeleton.bones.length > known) {
      // It has to make room for them.
      skeleton.dispose();
      skeleton.init();
    }
    return numbers;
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
  private draw(geo: THREE.BufferGeometry, rim: THREE.BufferGeometry, { body, mirrored, contour }: Paint, skeleton: THREE.Skeleton) {
    const all = [this.add(geo, body, skeleton), this.add(geo, mirrored, skeleton, true)];
    if (contour) all.push(this.add(rim, contour, skeleton));
    return all;
  }

  /** Adds the meshes of a file that are drawn by themselves, and all its bones. */
  private own({ meshes, bones }: DancerFile, painted: (name: string) => Paint | undefined, skeleton: THREE.Skeleton) {
    const added = [...bones.keys()].filter((name) => !this.bones.has(name));
    for (const name of added) this.rest.set(name, bones.get(name)!);
    const numbers = this.hang(bones, skeleton), same = numbers.every((n, i) => n === i);
    const drawn = [...meshes].flatMap(([name, geo]) => {
      const p = painted(name), { skinIndex } = geo.attributes;
      if (!p) return [];
      const shape = same ? geo : changed(geo, geo.index!, new THREE.BufferAttribute(Uint16Array.from(skinIndex.array, (n) => numbers[n]), 4));
      return [[name, this.draw(shape, changed(shape, new THREE.BufferAttribute(rimOf(geo), 1)), p, skeleton)] as const];
    });
    return { bones: added, numbers, drawn };
  }

  /** Adds a file with parts of her or clothes. */
  private attach(file: DancerFile) {
    const looks = this.looks(file.print && printTexture(file.print));
    const { numbers, drawn } = this.own(file, (name) => (name === 'face' || joins(name, looks[name]) ? undefined : paint(looks[name])), this.body);
    for (const [name, all] of drawn) this.alone.set(name, all);
    for (const { all } of this.joined) all.add(file.meshes, numbers);
    for (const [name, geometry] of file.meshes) this.meshes.set(name, { geometry, bones: [...file.bones.keys()] });
  }

  /** Swaps the hairstyle. `shadows`: how they are stored (wardrobe.ts). */
  setHair(file: DancerFile, shadows: 'soft' | 'crisp') {
    for (const m of this.hair?.drawn ?? []) m.removeFromParent();
    this.hair?.skeleton.dispose();
    for (const name of this.hair?.bones ?? []) {
      this.bones.get(name)!.removeFromParent();
      this.bones.delete(name);
      this.rest.delete(name);
    }
    const looks = hairLooks(shadows), skeleton = new THREE.Skeleton([], []);
    const { bones, drawn } = this.own(file, (name) => {
      const key = `${shadows} ${name}`, known = this.hairPaint.get(key) ?? paint(looks[name]);
      this.hairPaint.set(key, known);
      return known;
    }, skeleton);
    this.hair = { bones, skeleton, drawn: drawn.flatMap(([, all]) => all) };
  }

  isHair(bone: string) {
    return /^(head|lock|ahoge)/.test(bone) || !!this.hair?.bones.includes(bone);
  }

  private dyeHair(colour: HairColour) {
    for (const [tone, uniform] of Object.entries(HAIR_TONES)) HAIR[uniform].value.set(colour[tone as HairTone]);
    this.face.brows = colour.brow;
  }

  /** Takes in clothes from a file. They stay out of sight until she wears them. */
  take(file: DancerFile) {
    if ([...file.meshes.keys()].every((name) => this.meshes.has(name))) return;
    this.attach(file);
    this.show(this.shows);
  }

  private show(names: ReadonlySet<string>) {
    this.shows = names;
    for (const { all, drawn } of this.joined) {
      all.show((name) => names.has(name));
      for (const o of drawn) o.visible = all.shape.drawRange.count > 0;
    }
    for (const [name, all] of this.alone) for (const o of all) o.visible = names.has(name);
  }

  /** `clothes`: the files of pieces she hasn't worn before (loadClothes). She keeps them. */
  wear(outfit: Outfit, clothes: Clothes = new Map()) {
    this.dyeHair(hairOf(outfit).colour);
    for (const file of clothes.values()) this.take(file);
    const now = shown(outfit), on = new Set(visible(outfit));
    for (const name of on) if (!this.meshes.has(name)) throw new Error(`mesh "${name}" has not been loaded`);
    this.show(new Set([...this.meshes.keys()].filter((name) => on.has(name) || !CLOTHING.has(name))));
    this.worn.uSkirt.value = now.some(({ piece }) => piece.skirt) ? 1 : 0;
    this.worn.uArmpits.value = now.some(({ piece }) => piece.skirt || piece.is?.includes('short')) ? 1 : 0;
    for (const { piece, colour } of now) {
      const dye = this.dyes.get(piece.id);
      if (!colour || !dye) continue;
      dye.uMain.value.set(colour.main);
      dye.uDark.value.set(colour.dark);
      dye.uLine.value.set(colour.line);
      dye.uAccent.value.set(colour.accent ?? colour.main);
      dye.uInk.value.set(colour.ink ?? look.uInk.value);
    }
    for (const [name, { of, to }] of this.tones) dyeMesh(to, of, DYED[name]);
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
