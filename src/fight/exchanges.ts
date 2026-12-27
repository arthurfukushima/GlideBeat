// The moves of a boss battle, in pairs: every blow with what the other one does about it. Poses are named
// without the "R": src/fight/contact.ts says who uses which side, and works out the distances.

import { Vector3 } from 'three';
import type { V3 } from '../dancer/poses.ts';
import { type Build, HER, HIM, type Limb, type Meeting, meeting, type Part } from './contact.ts';

/** What the struck one does: where the blow meets the body, and the pose that follows. */
export interface Answer {
  /** Pose at the moment of contact. */
  pose: string;
  parts: Part[];
  /** Pose the blow knocks the body into. Several take turns. */
  then: string[];
  /** Metres it drives the body back. */
  push: number;
}

/** What crosses the space between them. A quake runs low, a scythe is a level blade, and a lance flies straight. */
export type Spell = 'bolt' | 'orb' | 'beam' | 'quake' | 'scythe' | 'lance';

export interface Blow {
  pose: string;
  /** Pose that shows it coming. */
  load: string;
  limbs: Limb[];
  /** The side it comes from, as the striker sees it: +x right, +y up, -z from where they stand. Straight if left out. */
  from?: V3;
  lands: Answer;
  blocked: Answer;
  /** 0 to 1: how hard it hits. */
  power: number;
  /** Seconds from the tap to the contact, for hers. */
  time: number;
  /** How high the striker is off the floor when it lands. */
  lift?: number;
  /** Turns right round afterwards, carried by the swing. 1 or -1. */
  spin?: number;
  /** Thrown from a distance instead of struck. */
  spell?: Spell;
  /** Metres above the floor at which a blade passes. */
  high?: number;
}

const HAND0: Limb = { kind: 'hand', side: 0 };
const HAND1: Limb = { kind: 'hand', side: 1 };
const ELBOW: Limb = { kind: 'elbow', side: 1 };
const KNEE: Limb = { kind: 'knee', side: 1 };
const FOOT: Limb = { kind: 'foot', side: 1 };
const ARMS: Part[] = ['arm0', 'arm1'];

/** How each of them stands between blows, and hangs in the air. */
export const STANCE = { hers: ['guard', 'guardLow'], his: ['loom', 'loomLow'] };
export const HOVER = { hers: ['hover', 'hoverLow'], his: ['hoverLoom', 'hoverLoomLow'] };
/** Metres between them for spells: on the street, and in the air. Anywhere between NEAR and FAR will do. */
export const RANGE = [2.3, 3.1] as const;
export const NEAR = 1.75;
export const FAR = 4;

const face = (push: number, ...then: string[]) => ({ parts: ['head'] as Part[], then: then.length ? then : ['headSnap', 'headSnapB'], push });
const body = (push: number, ...then: string[]) => ({ parts: ['chest', 'belly'] as Part[], then: then.length ? then : ['gut', 'gutB'], push });
const block = (pose: string, push: number, parts = ARMS): Answer => ({ pose, parts, then: [pose], push });

const his = (a: Omit<Answer, 'pose'>): Answer => ({ pose: STANCE.his[0], ...a });
const hers = (a: Omit<Answer, 'pose'>): Answer => ({ pose: STANCE.hers[0], ...a });

/** What she throws at him. */
export const HERS: Record<string, Blow> = {
  jab: { pose: 'jab', load: 'guard', limbs: [HAND0], lands: his(body(0.06)), blocked: block('blockLead', 0.03), power: 0.4, time: 0.05 },
  cross: { pose: 'cross', load: 'guard', limbs: [HAND1], lands: his(body(0.1)), blocked: block('blockRear', 0.04), power: 0.5, time: 0.05 },
  hook: { pose: 'longHook', load: 'guard', limbs: [HAND0], from: [-0.6, 0.1, -0.8], lands: his(body(0.08)), blocked: block('wideLead', 0.04), power: 0.55, time: 0.055 },
  uppercut: { pose: 'uppercut', load: 'guardLow', limbs: [HAND1], from: [0, -0.7, -0.7], lands: his(face(0.16, 'headSnap')), blocked: block('blockRear', 0.06), power: 0.75, time: 0.06 },
  elbowStrike: { pose: 'elbowStrike', load: 'guard', limbs: [ELBOW], lands: his(body(0.1)), blocked: block('blockRear', 0.05), power: 0.6, time: 0.06 },
  knee: { pose: 'knee', load: 'guard', limbs: [KNEE], lands: his(body(0.14, 'gut')), blocked: block('blockLow', 0.06), power: 0.65, time: 0.06 },
  frontKick: { pose: 'pushKick', load: 'guard', limbs: [FOOT], lands: his(body(0.3, 'gut')), blocked: block('blockLow', 0.12), power: 0.8, time: 0.065 },
  roundhouse: { pose: 'roundhouse', load: 'guard', limbs: [FOOT], from: [0.7, 0.15, -0.75], lands: his(body(0.22, 'gutB')), blocked: block('wideRear', 0.1), power: 0.8, time: 0.065 },
  sweep: { pose: 'sweep', load: 'guardLow', limbs: [FOOT], from: [0.5, 0.1, -0.85], lands: his({ parts: ['shin0'], then: ['buckle'], push: 0.1 }), blocked: block('check', 0.05, ['shin0']), power: 0.7, time: 0.07 },
  // With time to spare, or in Fever.
  spinKick: { pose: 'roundhouse', load: 'guard', limbs: [FOOT], from: [0.7, 0.15, -0.75], lands: his(body(0.34, 'reel', 'gutB')), blocked: block('wideRear', 0.16), power: 1, time: 0.075, spin: 1 },
  risingBlow: { pose: 'uppercut', load: 'guardLow', limbs: [HAND1], from: [0, -0.7, -0.7], lands: his(face(0.26, 'reel', 'headSnapB')), blocked: block('blockRear', 0.1), power: 1, time: 0.075, lift: 0.1 },
  twin: { pose: 'twin', load: 'guard', limbs: [HAND0, HAND1], lands: his(body(0.34, 'reel', 'gutB')), blocked: block('cover', 0.14), power: 1, time: 0.065 },
  flyingPunch: { pose: 'flyingPunch', load: 'guard', limbs: [HAND1], lands: his(face(0.3, 'reel', 'headSnapB')), blocked: block('blockTop', 0.14), power: 1, time: 0.085, lift: 0.3 },
  flyingKnee: { pose: 'flyingKnee', load: 'guard', limbs: [KNEE], lands: his(body(0.32, 'reel', 'gutB')), blocked: block('cover', 0.14), power: 1, time: 0.085, lift: 0.3 },
  flyingKick: { pose: 'flyingKick', load: 'guard', limbs: [FOOT], lands: his(face(0.42, 'reel', 'headSnapB')), blocked: block('blockTop', 0.18), power: 1, time: 0.09, lift: 0.34 },
  whirlKick: { pose: 'flyingKick', load: 'guard', limbs: [FOOT], lands: his(face(0.42, 'reel', 'headSnapB')), blocked: block('blockTop', 0.18), power: 1, time: 0.09, lift: 0.34, spin: 1 },
  // Both fists from above, which drives him down.
  slam: { pose: 'smash', load: 'hammerUp', limbs: [HAND0, HAND1], from: [0, 0.9, -0.4], lands: his(face(0.4, 'buckle', 'reel')), blocked: block('blockTop', 0.14), power: 1, time: 0.09, lift: 0.5 },
  // Light, thrown.
  bolt: { pose: 'cast', load: 'guard', limbs: [HAND1], spell: 'bolt', lands: his(body(0.16)), blocked: block('blockRear', 0.08), power: 0.6, time: 0.08 },
  boltLead: { pose: 'castLead', load: 'guard', limbs: [HAND0], spell: 'bolt', lands: his(body(0.16)), blocked: block('blockLead', 0.08), power: 0.6, time: 0.08 },
  burst: { pose: 'beamFire', load: 'beamLoad', limbs: [HAND0, HAND1], spell: 'orb', lands: his(body(0.5, 'reel', 'gutB')), blocked: block('cover', 0.2), power: 1, time: 0.085 },
  // He digs his heels in behind both arms while it lasts.
  beam: { pose: 'beamFire', load: 'beamLoad', limbs: [HAND0, HAND1], spell: 'beam', lands: { pose: 'cover', parts: ARMS, then: ['cover'], push: 0.16 }, blocked: block('cover', 0.06), power: 0.7, time: 0.08 },
};

/** What he throws at her. */
export const HIS: Record<string, Blow> = {
  jab: { pose: 'jab', load: 'loadJab', limbs: [HAND0], lands: hers(face(0.16)), blocked: block('blockLead', 0.04), power: 0.4, time: 0.06 },
  cross: { pose: 'cross', load: 'windup', limbs: [HAND1], lands: hers(face(0.22, 'headSnapB')), blocked: block('blockRear', 0.07), power: 0.55, time: 0.06 },
  hook: { pose: 'longHook', load: 'loadHook', limbs: [HAND0], from: [-0.6, 0.1, -0.8], lands: hers(face(0.2, 'headSnap')), blocked: block('wideLead', 0.07), power: 0.6, time: 0.06 },
  elbowStrike: { pose: 'elbowStrike', load: 'windup', limbs: [ELBOW], lands: hers(face(0.2, 'headSnapB')), blocked: block('blockRear', 0.07), power: 0.6, time: 0.06 },
  knee: { pose: 'knee', load: 'loadKick', limbs: [KNEE], lands: hers(body(0.25, 'gut')), blocked: block('blockLow', 0.1), power: 0.65, time: 0.065 },
  frontKick: { pose: 'pushKick', load: 'loadKick', limbs: [FOOT], lands: hers(body(0.4, 'gut')), blocked: block('blockLow', 0.2), power: 0.85, time: 0.065 },
  roundhouse: { pose: 'roundhouse', load: 'loadRound', limbs: [FOOT], from: [0.7, 0.15, -0.75], lands: hers(body(0.35, 'reel', 'gutB')), blocked: block('wideRear', 0.16), power: 0.85, time: 0.065 },
  hammer: { pose: 'smash', load: 'hammerUp', limbs: [HAND0, HAND1], from: [0, 0.9, -0.4], lands: hers(face(0.25, 'buckle')), blocked: block('blockTop', 0.08), power: 1, time: 0.065 },
  twin: { pose: 'twin', load: 'loadTwin', limbs: [HAND0, HAND1], lands: hers(body(0.4, 'reel', 'gutB')), blocked: block('cover', 0.2), power: 1, time: 0.065 },
  // Too heavy to stop: she has to get out of the way. Blocked only by a hair, when the swipe goes wrong.
  lunge: { pose: 'cross', load: 'windup', limbs: [HAND1], lands: hers(face(0.4, 'reel', 'headSnapB')), blocked: block('blockRear', 0.16), power: 1, time: 0.07 },
  uppercut: { pose: 'scoop', load: 'loadUpper', limbs: [HAND1], from: [0, -0.7, -0.7], lands: hers(face(0.35, 'reel', 'headSnapB')), blocked: block('cover', 0.16), power: 1, time: 0.07 },
  haymaker: { pose: 'longHook', load: 'loadHook', limbs: [HAND0], from: [-0.6, 0.1, -0.8], lands: hers(face(0.35, 'reel', 'headSnapB')), blocked: block('wideLead', 0.16), power: 1, time: 0.07 },
  highKick: { pose: 'highKick', load: 'loadRound', limbs: [FOOT], from: [0.7, 0.15, -0.75], lands: hers(face(0.4, 'reel', 'headSnapB')), blocked: block('wideRear', 0.18), power: 1, time: 0.07 },
  sweep: { pose: 'sweep', load: 'loadSweep', limbs: [FOOT], from: [0.5, 0.1, -0.85], lands: hers({ parts: ['shin0'], then: ['buckle'], push: 0.2 }), blocked: block('check', 0.12, ['shin0']), power: 1, time: 0.07 },
  // Shadow, thrown.
  orb: { pose: 'cast', load: 'castLoad', limbs: [HAND1], spell: 'orb', lands: hers(body(0.3, 'gut', 'gutB')), blocked: block('wideRear', 0.07), power: 0.6, time: 0.06 },
  orbLead: { pose: 'castLead', load: 'castLeadLoad', limbs: [HAND0], spell: 'orb', lands: hers(face(0.3)), blocked: block('wideLead', 0.07), power: 0.6, time: 0.06 },
  meteor: { pose: 'smash', load: 'overhead', limbs: [HAND0, HAND1], spell: 'orb', lands: hers(body(0.7, 'reel', 'gutB')), blocked: block('barrier', 0.3), power: 1, time: 0.065 },
  beam: { pose: 'beamFire', load: 'beamLoad', limbs: [HAND0, HAND1], spell: 'beam', lands: hers(body(0.6, 'reel', 'gutB')), blocked: block('barrier', 0.1), power: 0.7, time: 0.065 },
  // Too fast to stop, all three.
  quake: { pose: 'hammer', load: 'hammerUp', limbs: [HAND0, HAND1], spell: 'quake', high: 0.1, lands: hers({ parts: ['shin0', 'shin1'], then: ['buckle'], push: 0.4 }), blocked: block('check', 0.16, ['shin0']), power: 1, time: 0.07 },
  scythe: { pose: 'longHook', load: 'loadHook', limbs: [HAND0], spell: 'scythe', high: 1.36, lands: hers(face(0.45, 'reel', 'headSnapB')), blocked: block('wideLead', 0.18), power: 1, time: 0.07 },
  razor: { pose: 'longHook', load: 'loadHook', limbs: [HAND0], spell: 'scythe', high: 1.47, lands: hers(face(0.45, 'reel', 'headSnapB')), blocked: block('wideLead', 0.18), power: 1, time: 0.07 },
  lance: { pose: 'cast', load: 'windup', limbs: [HAND1], spell: 'lance', high: 1.24, lands: hers(body(0.45, 'reel', 'gutB')), blocked: block('cover', 0.18), power: 1, time: 0.07 },
};

/** A way out from under a heavy blow. */
export interface Dodge {
  pose: string;
  /** Blows it gets her away from. */
  against: string[];
  /** Metres she moves: away from him, and towards the camera. */
  back: number;
  aside: number;
  lift: number;
  /** Somersault, -1 over backwards. */
  flip?: number;
  /** The spell it gets her away from. */
  spell: string;
  /** Blows to answer with, from where she ends up. */
  counter: string[];
}

/** By the way the player swipes, as seen on the screen: he is on the right. */
export const DODGES: Record<string, Dodge> = {
  up: { pose: 'hop', against: ['sweep'], back: 0, aside: 0, lift: 0.3, spell: 'quake', counter: ['flyingKnee', 'hook'] },
  down: { pose: 'duck', against: ['highKick', 'haymaker'], back: 0, aside: 0, lift: 0, spell: 'scythe', counter: ['uppercut', 'sweep'] },
  left: { pose: 'leanBack', against: ['uppercut', 'haymaker', 'lunge'], back: 0.14, aside: 0, lift: 0, spell: 'razor', counter: ['frontKick', 'cross'] },
  right: { pose: 'slipRear', against: ['lunge'], back: 0, aside: 0.12, lift: 0, spell: 'lance', counter: ['hook', 'knee'] },
  upLeft: { pose: 'tuck', against: ['sweep', 'highKick', 'lunge'], back: 0.5, aside: 0, lift: 0.5, flip: -1, spell: 'quake', counter: ['flyingPunch', 'flyingKick'] },
  upRight: { pose: 'hop', against: ['sweep'], back: -0.06, aside: 0.08, lift: 0.34, spell: 'quake', counter: ['flyingKick', 'uppercut'] },
  downLeft: { pose: 'duck', against: ['highKick', 'haymaker'], back: 0.14, aside: 0, lift: 0, spell: 'scythe', counter: ['roundhouse', 'sweep'] },
  downRight: { pose: 'duck', against: ['haymaker', 'highKick'], back: -0.06, aside: 0.1, lift: 0, spell: 'scythe', counter: ['uppercut', 'knee'] },
};
const WAYS = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'];
/** The dodge for a swipe, given as an angle on the screen: 0 is right, a quarter turn is down. */
export const dodgeFor = (dir: number) => WAYS[((Math.round((dir / Math.PI) * 4) % 8) + 8) % 8];

export type Outcome = 'lands' | 'blocked' | 'dodged';

/** Behind both arms, against a hail of blows. */
export const COVER: Answer = block('cover', 0.03);

const NOWHERE = new Vector3();
const cache = new Map<string, Meeting>();
/** Where the two stand when a blow meets the body, or would have if she hadn't moved. */
export function meetingOf(hersIt: boolean, name: string, outcome: Outcome, cover = false): Meeting {
  const stopped = outcome === 'blocked';
  const key = `${hersIt}${name}${stopped}${stopped && cover}`;
  let m = cache.get(key);
  if (!m) {
    const blow = (hersIt ? HERS : HIS)[name];
    const answer = stopped ? (cover ? COVER : blow.blocked) : blow.lands;
    if (blow.spell) return { gap: RANGE[0], at: NOWHERE, off: 0 };
    const [a, d]: [Build, Build] = hersIt ? [HER, HIM] : [HIM, HER];
    cache.set(key, (m = meeting(a, blow.pose, blow.limbs[0], blow.from, d, answer.pose, answer.parts, blow.lift)));
  }
  return m;
}
